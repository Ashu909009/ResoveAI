import type { Conversation } from "./types";

/**
 * A customer may only access their own conversation. Extracted as a pure
 * function so it can be unit tested without a real Supabase connection —
 * see tests/authorization.test.ts. Used by both
 * app/api/support/message/route.ts and app/api/support/conversation/route.ts.
 */
export function canAccessConversation(
  conversation: Pick<Conversation, "customer_id">,
  requestingCustomerId: string
): boolean {
  return conversation.customer_id === requestingCustomerId;
}
