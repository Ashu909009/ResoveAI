import "server-only";
import { getSupabaseAdmin } from "./supabase";
import { shouldSendNotification } from "./escalation-idempotency";

export { shouldSendNotification };

/**
 * Notifies n8n that a conversation was escalated, with idempotency so the
 * same conversation never triggers two notifications even if this function
 * is called twice (e.g. the customer's request retries after a timeout).
 *
 * event_id = "<conversation_id>:escalation" — see supabase migration for the
 * escalation_notifications table this relies on. A unique constraint on
 * event_id is the real idempotency guarantee; the pre-check below is just an
 * optimization to avoid an unnecessary webhook call.
 *
 * A failure to notify n8n is logged but never thrown — losing a
 * notification must never lose or corrupt the underlying support request,
 * which is already safely stored in `conversations`/`messages` by the time
 * this runs (Requirement 12D).
 */
export async function notifyEscalation(params: {
  conversationId: string;
  customerMessage: string;
  classification: string;
  reason: string;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const eventId = `${params.conversationId}:escalation`;

  const { data: existing } = await supabase
    .from("escalation_notifications")
    .select("event_id, status, attempts")
    .eq("event_id", eventId)
    .maybeSingle();

  if (existing && !shouldSendNotification(existing.status)) {
    return; // already notified — do nothing (Requirement 11)
  }

  const attempts = (existing?.attempts ?? 0) + 1;

  if (!existing) {
    await supabase.from("escalation_notifications").insert({
      event_id: eventId,
      conversation_id: params.conversationId,
      status: "pending",
      attempts,
    });
  } else {
    await supabase
      .from("escalation_notifications")
      .update({ attempts })
      .eq("event_id", eventId);
  }

  const webhookUrl = process.env.N8N_ESCALATION_WEBHOOK_URL;
  if (!webhookUrl) {
    // No webhook configured (e.g. local dev without n8n running). Record why
    // and move on — the conversation itself is already safely escalated.
    await supabase
      .from("escalation_notifications")
      .update({
        status: "failed",
        last_error: "N8N_ESCALATION_WEBHOOK_URL is not configured",
      })
      .eq("event_id", eventId);
    return;
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.N8N_WEBHOOK_SECRET
          ? { "x-webhook-secret": process.env.N8N_WEBHOOK_SECRET }
          : {}),
      },
      body: JSON.stringify({
        event: "conversation_escalated",
        event_id: eventId,
        conversation_id: params.conversationId,
        customer_message: params.customerMessage,
        classification: params.classification,
        reason: params.reason,
      }),
    });

    if (!response.ok) {
      throw new Error(`n8n webhook responded with status ${response.status}`);
    }

    await supabase
      .from("escalation_notifications")
      .update({ status: "sent", sent_at: new Date().toISOString() })
      .eq("event_id", eventId);

    await supabase
      .from("conversations")
      .update({ escalation_notified: true })
      .eq("id", params.conversationId);
  } catch (err) {
    await supabase
      .from("escalation_notifications")
      .update({
        status: "failed",
        last_error: err instanceof Error ? err.message : "Unknown error",
      })
      .eq("event_id", eventId);
    // Swallow the error deliberately — see function doc comment.
  }
}
