/**
 * Pure idempotency rule, kept dependency-free so it can be unit tested
 * without a real Supabase connection or Next.js server context (see
 * tests/escalation-idempotency.test.ts): given the status of any existing
 * notification record for this event_id, should we actually call the
 * webhook again?
 */
export function shouldSendNotification(existingStatus: string | undefined): boolean {
  return existingStatus !== "sent";
}
