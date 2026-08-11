import { describe, it, expect } from "vitest";
import { parseAiOutput, IncomingMessageSchema } from "@/lib/validation";

describe("parseAiOutput", () => {
  it("accepts well-formed AI output", () => {
    const result = parseAiOutput({
      classification: "general_question",
      confidence: 0.8,
      needs_human: false,
      reason: "Answered from KB.",
      response: "Here's how...",
    });
    expect(result).not.toBeNull();
  });

  it("8. rejects output with an invalid classification value", () => {
    const result = parseAiOutput({
      classification: "not_a_real_category",
      confidence: 0.8,
      needs_human: false,
      reason: "x",
      response: "y",
    });
    expect(result).toBeNull();
  });

  it("rejects output with confidence out of range", () => {
    const result = parseAiOutput({
      classification: "billing",
      confidence: 1.5,
      needs_human: false,
      reason: "x",
      response: "y",
    });
    expect(result).toBeNull();
  });

  it("rejects output missing required fields", () => {
    const result = parseAiOutput({
      classification: "billing",
      confidence: 0.8,
    });
    expect(result).toBeNull();
  });

  it("rejects non-object / malformed JSON shapes", () => {
    expect(parseAiOutput("just a string")).toBeNull();
    expect(parseAiOutput(null)).toBeNull();
    expect(parseAiOutput([1, 2, 3])).toBeNull();
  });
});

describe("IncomingMessageSchema", () => {
  it("rejects empty message content", () => {
    const result = IncomingMessageSchema.safeParse({
      conversationId: null,
      customerId: "11111111-1111-1111-1111-111111111111",
      content: "   ",
    });
    expect(result.success).toBe(false);
  });

  it("rejects overly long message content", () => {
    const result = IncomingMessageSchema.safeParse({
      conversationId: null,
      customerId: "11111111-1111-1111-1111-111111111111",
      content: "a".repeat(2001),
    });
    expect(result.success).toBe(false);
  });

  it("accepts a valid new-conversation message", () => {
    const result = IncomingMessageSchema.safeParse({
      conversationId: null,
      customerId: "11111111-1111-1111-1111-111111111111",
      content: "How do I export a report?",
    });
    expect(result.success).toBe(true);
  });
});
