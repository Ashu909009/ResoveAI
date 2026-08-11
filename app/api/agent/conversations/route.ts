import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { AiClassificationRecord, Conversation } from "@/lib/types";

/**
 * Reconstructs a safe, operational decision trace for the agent console
 * from already-persisted, already-validated data (never from raw model
 * output). This mirrors the reasoning in lib/decision-engine.ts but is
 * display-only — the actual decision was made once, at message time, by
 * the decision engine itself.
 */
function buildDisplayTrace(
  conversation: Conversation,
  classification: AiClassificationRecord | null
): string[] {
  const trace: string[] = ["Message received"];
  if (!classification) {
    if (conversation.status === "escalated") {
      trace.push("AI service call failed or returned invalid output");
      trace.push("Human handoff (fail-safe)");
    }
    return trace;
  }

  trace.push(`AI classified: ${classification.classification}`);
  trace.push("AI output validated");

  if (conversation.status === "escalated" || conversation.status === "human_handling") {
    trace.push(conversation.escalation_reason || "Escalation criteria met");
    trace.push("Human handoff");
  } else {
    trace.push("Confidence and safety checks passed");
    trace.push("AI response sent");
  }
  return trace;
}

/**
 * GET /api/agent/conversations
 *
 * Returns all conversations with their latest customer message and latest
 * classification, ordered so escalated/human_handling conversations that
 * need attention surface first.
 *
 * NOTE on auth: this demo does not implement agent authentication (see
 * README "Assumptions" / "Known Limitations"). In production this route
 * would require a verified agent session (e.g. Supabase Auth with a "role =
 * agent" check) before returning any data.
 */
export async function GET() {
  const supabase = getSupabaseAdmin();

  const { data: conversations, error } = await supabase
    .from("conversations")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(100);

  if (error || !conversations) {
    return NextResponse.json({ error: "Database error" }, { status: 500 });
  }

  const results = await Promise.all(
    conversations.map(async (conversation) => {
      const { data: messages } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", conversation.id)
        .order("created_at", { ascending: true });

      const lastCustomerMessage = [...(messages ?? [])]
        .reverse()
        .find((m) => m.sender_type === "customer");

      let classification = null;
      if (lastCustomerMessage) {
        const { data: classificationRow } = await supabase
          .from("ai_classifications")
          .select("*")
          .eq("message_id", lastCustomerMessage.id)
          .maybeSingle();
        classification = classificationRow ?? null;
      }

      return {
        conversation,
        messages: messages ?? [],
        lastCustomerMessage: lastCustomerMessage ?? null,
        classification,
        decisionTrace: buildDisplayTrace(conversation, classification),
      };
    })
  );

  // Sort so escalated conversations needing a human come first.
  const priority: Record<string, number> = {
    escalated: 0,
    human_handling: 1,
    open: 2,
    resolved: 3,
  };
  results.sort(
    (a, b) =>
      (priority[a.conversation.status] ?? 9) -
      (priority[b.conversation.status] ?? 9)
  );

  return NextResponse.json({ conversations: results });
}
