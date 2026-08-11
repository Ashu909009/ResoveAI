import type { DecisionResult, DecisionTraceStep, Message } from "./types";
import type { ValidatedAiOutput } from "./validation";

/**
 * WHY THIS FILE EXISTS
 * ---------------------------------------------------------------------------
 * The LLM is good at understanding language but is not a reliable place to
 * put business rules: it can be inconsistent between calls, it can be
 * prompt-injected by the customer, and "trust the model's own JSON field"
 * is exactly the kind of implicit coupling that causes silent behavior
 * changes when a prompt is tweaked six months from now.
 *
 * So the LLM's job is narrow: read the message, propose a classification,
 * confidence, and an optional grounded response. This module is the ONLY
 * place that decides what actually happens (respond vs. escalate). It is
 * pure, synchronous, and fully unit-testable without ever calling OpenAI —
 * see tests/decision-engine.test.ts.
 *
 * The confidence threshold (0.70) and every rule below are intentionally
 * conservative: the product principle is "AI should know when not to
 * answer", so ties go to escalation, not to a guessed answer.
 */

const CONFIDENCE_THRESHOLD = 0.7;

const FALLBACK_ESCALATION_MESSAGE =
  "I've forwarded this to our support team so a person can help you directly. " +
  "A support agent will review your conversation shortly.";

const API_FAILURE_MESSAGE =
  "I'm unable to safely process this request right now, so I've sent it to our support team for review.";

const INVALID_OUTPUT_MESSAGE =
  "I want to make sure you get an accurate answer, so I've sent this to our support team for review.";

function containsExplicitHumanRequest(text: string): boolean {
  const needle = text.toLowerCase();
  return [
    "talk to a human",
    "talk to a person",
    "speak to a human",
    "speak to a person",
    "real person",
    "human agent",
    "human support",
    "customer service rep",
    "representative",
    "escalate",
  ].some((phrase) => needle.includes(phrase));
}

/**
 * Heuristic for "customer already tried the documented fix and it didn't
 * work". This looks only at the customer's own messages (not AI output) so
 * it can't be gamed by prompt injection in an AI-authored message, and it
 * runs independently of what the LLM claims about needs_human — it's a
 * second, deterministic signal.
 */
function customerReportsRepeatedFailedAttempt(history: Message[]): boolean {
  const customerMessages = history.filter((m) => m.sender_type === "customer");
  if (customerMessages.length < 2) return false;

  const latest = customerMessages[customerMessages.length - 1]?.content.toLowerCase() ?? "";
  const triedPhrases = ["already tried", "tried that", "tried twice", "tried again", "still haven't", "still have not", "still didn't", "still did not", "doesn't work", "does not work", "didn't work", "did not work"];
  return triedPhrases.some((phrase) => latest.includes(phrase));
}

export function decide(
  aiOutput: ValidatedAiOutput,
  history: Message[]
): DecisionResult {
  const trace: DecisionTraceStep[] = [{ label: "Message received" }];
  const latestCustomerMessage =
    history.filter((m) => m.sender_type === "customer").slice(-1)[0]?.content ?? "";

  trace.push({ label: `AI classified: ${aiOutput.classification}` });
  trace.push({ label: "AI output validated" });

  // Rule 3: urgent classification always escalates, regardless of confidence.
  if (aiOutput.classification === "urgent") {
    trace.push({ label: "Classification is urgent" });
    trace.push({ label: "Human handoff" });
    return {
      outcome: "ESCALATE",
      escalationReason: "Message classified as urgent and requires immediate human review.",
      trace,
      customerMessage: FALLBACK_ESCALATION_MESSAGE,
    };
  }

  // Rule 4: explicit human request in the customer's own words.
  if (containsExplicitHumanRequest(latestCustomerMessage)) {
    trace.push({ label: "Customer explicitly requested a human" });
    trace.push({ label: "Human handoff" });
    return {
      outcome: "ESCALATE",
      escalationReason: "Customer explicitly asked to speak with a human.",
      trace,
      customerMessage: FALLBACK_ESCALATION_MESSAGE,
    };
  }

  // Rule 7: customer reports the documented fix already failed.
  if (customerReportsRepeatedFailedAttempt(history)) {
    trace.push({ label: "Customer had already tried the documented solution" });
    trace.push({ label: "Human handoff" });
    return {
      outcome: "ESCALATE",
      escalationReason:
        "Customer indicated the documented solution was already attempted without success.",
      trace,
      customerMessage:
        "I've forwarded this to our support team because it looks like the usual steps haven't " +
        "resolved this for you. A support agent will review your request.",
    };
  }

  // Rule 2: model explicitly signaled it needs a human.
  if (aiOutput.needs_human) {
    trace.push({ label: "AI indicated it cannot safely answer (needs_human)" });
    trace.push({ label: "Human handoff" });
    return {
      outcome: "ESCALATE",
      escalationReason: aiOutput.reason,
      trace,
      customerMessage: FALLBACK_ESCALATION_MESSAGE,
    };
  }

  // Rule 1: confidence below threshold.
  if (aiOutput.confidence < CONFIDENCE_THRESHOLD) {
    trace.push({ label: `AI confidence ${aiOutput.confidence.toFixed(2)} below threshold` });
    trace.push({ label: "Human handoff" });
    return {
      outcome: "ESCALATE",
      escalationReason: `Low AI confidence (${aiOutput.confidence.toFixed(2)}) for this request.`,
      trace,
      customerMessage: FALLBACK_ESCALATION_MESSAGE,
    };
  }

  // Rule 5: knowledge base couldn't answer (model returned no response
  // despite needs_human=false — treat this as invalid/insufficient rather
  // than silently doing nothing).
  if (!aiOutput.response || aiOutput.response.trim().length === 0) {
    trace.push({ label: "No grounded response available from knowledge base" });
    trace.push({ label: "Human handoff" });
    return {
      outcome: "ESCALATE",
      escalationReason: "Knowledge base did not contain enough information to answer safely.",
      trace,
      customerMessage: FALLBACK_ESCALATION_MESSAGE,
    };
  }

  trace.push({ label: "Confidence and safety checks passed" });
  trace.push({ label: "AI response sent" });
  return {
    outcome: "AI_RESPONSE",
    escalationReason: null,
    trace,
    customerMessage: aiOutput.response,
  };
}

/** Rule 8: LLM/API call itself failed. Always escalates; the customer
 * message must already be persisted by the caller before this is used. */
export function decideOnApiFailure(): DecisionResult {
  return {
    outcome: "ESCALATE",
    escalationReason: "AI service call failed (API error, timeout, or network failure).",
    trace: [
      { label: "Message received" },
      { label: "AI service call failed" },
      { label: "Human handoff (fail-safe)" },
    ],
    customerMessage: API_FAILURE_MESSAGE,
  };
}

/** Rule 9: LLM returned output that failed schema validation. Always
 * escalates rather than risk acting on malformed/untrusted data. */
export function decideOnInvalidOutput(): DecisionResult {
  return {
    outcome: "ESCALATE",
    escalationReason: "AI returned output that failed validation and could not be trusted.",
    trace: [
      { label: "Message received" },
      { label: "AI output failed validation" },
      { label: "Human handoff (fail-safe)" },
    ],
    customerMessage: INVALID_OUTPUT_MESSAGE,
  };
}
