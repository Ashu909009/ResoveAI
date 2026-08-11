export type Classification =
  | "general_question"
  | "technical_issue"
  | "billing"
  | "urgent";

export type ConversationStatus =
  | "open"
  | "escalated"
  | "human_handling"
  | "resolved";

export type SenderType = "customer" | "ai" | "agent" | "system";

export interface Message {
  id: string;
  conversation_id: string;
  sender_type: SenderType;
  content: string;
  created_at: string;
}

export interface Conversation {
  id: string;
  customer_id: string;
  status: ConversationStatus;
  escalation_reason: string | null;
  escalation_notified: boolean;
  created_at: string;
  updated_at: string;
}

export interface AiClassificationRecord {
  id: string;
  message_id: string;
  classification: Classification;
  confidence: number;
  needs_human: boolean;
  reason: string;
  created_at: string;
}

/**
 * Raw structured output we ask the LLM to produce. This is untrusted until
 * it passes validation in lib/validation.ts.
 */
export interface RawAiOutput {
  classification: string;
  confidence: number;
  needs_human: boolean;
  reason: string;
  response: string | null;
}

/** A decision-trace step shown to agents. Safe, operational language only —
 * never chain-of-thought or raw model reasoning. */
export interface DecisionTraceStep {
  label: string;
}

export type DecisionOutcome = "AI_RESPONSE" | "ESCALATE";

export interface DecisionResult {
  outcome: DecisionOutcome;
  escalationReason: string | null;
  trace: DecisionTraceStep[];
  customerMessage: string;
}
