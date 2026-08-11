import { describe, it, expect } from "vitest";
import {
  decide,
  decideOnApiFailure,
  decideOnInvalidOutput,
} from "@/lib/decision-engine";
import type { Message } from "@/lib/types";
import type { ValidatedAiOutput } from "@/lib/validation";

function customerMsg(content: string, id = "m1"): Message {
  return {
    id,
    conversation_id: "c1",
    sender_type: "customer",
    content,
    created_at: new Date().toISOString(),
  };
}

function aiOutput(overrides: Partial<ValidatedAiOutput> = {}): ValidatedAiOutput {
  return {
    classification: "general_question",
    confidence: 0.95,
    needs_human: false,
    reason: "Answered from knowledge base.",
    response: "You can export reports from Reports > Export.",
    ...overrides,
  };
}

describe("decision engine", () => {
  it("1. answers a safe general question directly", () => {
    const history = [customerMsg("How do I export a report?")];
    const result = decide(aiOutput(), history);
    expect(result.outcome).toBe("AI_RESPONSE");
    expect(result.customerMessage).toContain("Reports > Export");
  });

  it("2. escalates a technical issue when needs_human is true", () => {
    const history = [customerMsg("My dashboard won't load at all.")];
    const result = decide(
      aiOutput({
        classification: "technical_issue",
        needs_human: true,
        response: null,
        reason: "Not covered by knowledge base.",
      }),
      history
    );
    expect(result.outcome).toBe("ESCALATE");
  });

  it("3. escalates billing issues flagged needs_human", () => {
    const history = [customerMsg("I was charged twice this month.")];
    const result = decide(
      aiOutput({
        classification: "billing",
        needs_human: true,
        response: null,
        reason: "Billing dispute requires human review.",
      }),
      history
    );
    expect(result.outcome).toBe("ESCALATE");
  });

  it("4. always escalates urgent classification regardless of confidence", () => {
    const history = [customerMsg("Someone accessed my account without permission.")];
    const result = decide(
      aiOutput({ classification: "urgent", confidence: 0.99, needs_human: false }),
      history
    );
    expect(result.outcome).toBe("ESCALATE");
    expect(result.escalationReason).toMatch(/urgent/i);
  });

  it("5. escalates when confidence is below the threshold", () => {
    const history = [customerMsg("Can I do X with the product?")];
    const result = decide(aiOutput({ confidence: 0.4 }), history);
    expect(result.outcome).toBe("ESCALATE");
  });

  it("6. escalates when the customer explicitly asks for a human", () => {
    const history = [customerMsg("I want to talk to a human please.")];
    const result = decide(aiOutput({ confidence: 0.95, needs_human: false }), history);
    expect(result.outcome).toBe("ESCALATE");
    expect(result.escalationReason).toMatch(/human/i);
  });

  it("7. escalates when the customer already tried the documented solution", () => {
    const history: Message[] = [
      customerMsg("I can't log in.", "m1"),
      {
        id: "m2",
        conversation_id: "c1",
        sender_type: "ai",
        content: "Try resetting your password from the login page.",
        created_at: new Date().toISOString(),
      },
      customerMsg(
        "I already tried that twice and still haven't received the email.",
        "m3"
      ),
    ];
    const result = decide(
      aiOutput({ classification: "technical_issue", confidence: 0.9, needs_human: false }),
      history
    );
    expect(result.outcome).toBe("ESCALATE");
    expect(result.escalationReason).toMatch(/already/i);
  });

  it("9. escalates safely on LLM/API failure without losing context", () => {
    const result = decideOnApiFailure();
    expect(result.outcome).toBe("ESCALATE");
    expect(result.customerMessage).toMatch(/support team/i);
  });

  it("10. escalates safely when AI output is invalid", () => {
    const result = decideOnInvalidOutput();
    expect(result.outcome).toBe("ESCALATE");
  });

  it("escalates when the AI has no grounded response despite low-risk classification", () => {
    const history = [customerMsg("Do you support SSO on the free plan?")];
    const result = decide(
      aiOutput({ needs_human: false, confidence: 0.95, response: null }),
      history
    );
    expect(result.outcome).toBe("ESCALATE");
  });
});
