import "server-only";
import OpenAI from "openai";
import { KNOWLEDGE_BASE } from "./knowledge-base";
import { parseAiOutput, ValidatedAiOutput } from "./validation";
import type { Message } from "./types";

let cachedClient: OpenAI | null = null;

function getOpenAiClient(): OpenAI {
  if (cachedClient) return cachedClient;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "OPENAI_API_KEY is not set. Add it to your environment (see .env.example)."
    );
  }
  cachedClient = new OpenAI({ apiKey });
  return cachedClient;
}

const SYSTEM_PROMPT = `You are the first-line triage assistant for ResolveAI, a customer support system for a SaaS product.

Your job is ONLY to:
1. Classify the customer's latest message into exactly one of: general_question, technical_issue, billing, urgent.
2. Decide, using the knowledge base below and the conversation history, whether you can safely and fully answer using ONLY that knowledge base.
3. Return structured JSON. Nothing else.

Hard rules:
- NEVER invent information that is not in the knowledge base below. If the knowledge base does not cover the question, or only partially covers it, set needs_human=true and response=null.
- If the customer has already tried the documented solution (visible from earlier messages) and it did not work, set needs_human=true — do not repeat the same instructions.
- If the customer explicitly asks for a human/agent, set needs_human=true.
- If the message describes a security concern (unauthorized access, account compromise), classify as urgent and set needs_human=true.
- If the message describes a billing dispute, duplicate charge, or refund request, classify as billing and set needs_human=true.
- confidence reflects how certain you are about the classification AND that your response (if any) is fully correct and sufficient. Use a low value (below 0.7) whenever you are unsure.
- reason must be a short, factual, internal explanation (used by support agents, never shown verbatim to the customer as "AI reasoning"). Do not include chain-of-thought, just the operational reason.
- response must be null whenever needs_human is true. When needs_human is false, response should be a short, direct, friendly answer grounded strictly in the knowledge base.

Knowledge base (the ONLY source of truth you may answer from):
"""
${KNOWLEDGE_BASE}
"""

Respond with ONLY a JSON object matching this exact shape, no markdown fences, no extra text:
{
  "classification": "general_question" | "technical_issue" | "billing" | "urgent",
  "confidence": number between 0 and 1,
  "needs_human": boolean,
  "reason": string,
  "response": string or null
}`;

export interface ClassifyResult {
  ok: true;
  data: ValidatedAiOutput;
}

export interface ClassifyFailure {
  ok: false;
  errorType: "api_failure" | "invalid_output";
}

/**
 * Classifies the latest customer message using the full conversation history
 * for context, validates the structured output, and returns either a
 * validated result or a typed failure. Never throws for expected failure
 * modes (API errors, malformed JSON, schema violations) — those are handled
 * as first-class outcomes by the decision engine, which escalates on any of
 * them.
 */
export async function classifyMessage(
  history: Message[]
): Promise<ClassifyResult | ClassifyFailure> {
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  const conversationForPrompt = history.map((m) => ({
    role:
      m.sender_type === "customer"
        ? ("user" as const)
        : ("assistant" as const),
    content: m.content,
  }));

  try {
    const client = getOpenAiClient();
    const completion = await client.chat.completions.create({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        ...conversationForPrompt,
      ],
    });

    const raw = completion.choices[0]?.message?.content;
    if (!raw) {
      return { ok: false, errorType: "invalid_output" };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      return { ok: false, errorType: "invalid_output" };
    }

    const validated = parseAiOutput(parsedJson);
    if (!validated) {
      return { ok: false, errorType: "invalid_output" };
    }

    return { ok: true, data: validated };
  } catch {
    // Network error, timeout, rate limit, auth failure, etc. — all treated
    // uniformly as an API failure so the caller can escalate safely.
    return { ok: false, errorType: "api_failure" };
  }
}
