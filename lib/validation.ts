import { z } from "zod";

/**
 * Schema for the structured JSON we require from the LLM. We never trust raw
 * model output — every field is checked for type, range, and enum
 * membership before it can influence any business decision.
 */
export const AiOutputSchema = z.object({
  classification: z.enum([
    "general_question",
    "technical_issue",
    "billing",
    "urgent",
  ]),
  confidence: z.number().min(0).max(1),
  needs_human: z.boolean(),
  reason: z.string().min(1).max(500),
  response: z.string().max(2000).nullable(),
});

export type ValidatedAiOutput = z.infer<typeof AiOutputSchema>;

/** Incoming customer message body for POST /api/support/message */
export const IncomingMessageSchema = z.object({
  conversationId: z.string().uuid().nullable(),
  customerId: z.string().uuid(),
  content: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(2000, "Message is too long (max 2000 characters)"),
});

export type IncomingMessage = z.infer<typeof IncomingMessageSchema>;

/** Body for POST /api/agent/takeover */
export const TakeoverSchema = z.object({
  conversationId: z.string().uuid(),
  agentName: z.string().trim().min(1).max(100),
});

/** Safely parse and validate raw LLM JSON output. Returns null on any
 * validation failure instead of throwing, so callers can treat "invalid
 * output" as a normal, expected outcome that triggers escalation. */
export function parseAiOutput(raw: unknown): ValidatedAiOutput | null {
  const result = AiOutputSchema.safeParse(raw);
  if (!result.success) return null;
  return result.data;
}
