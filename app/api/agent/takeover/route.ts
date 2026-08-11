import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { TakeoverSchema } from "@/lib/validation";

/**
 * POST /api/agent/takeover
 *
 * Marks a conversation as human_handling. Once in this state, the AI never
 * auto-responds again for this conversation (enforced in
 * app/api/support/message/route.ts, step 4) — the system does not allow AI
 * and a human agent to respond simultaneously (Requirement 9).
 */
export async function POST(req: NextRequest) {
  const supabase = getSupabaseAdmin();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = TakeoverSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { conversationId, agentName } = parsed.data;

  const { data: conversation, error: fetchError } = await supabase
    .from("conversations")
    .select("*")
    .eq("id", conversationId)
    .maybeSingle();

  if (fetchError) {
    return NextResponse.json({ error: "Database error" }, { status: 500 });
  }
  if (!conversation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { error: updateError } = await supabase
    .from("conversations")
    .update({ status: "human_handling" })
    .eq("id", conversationId);

  if (updateError) {
    return NextResponse.json({ error: "Failed to take over conversation" }, { status: 500 });
  }

  await supabase.from("messages").insert({
    conversation_id: conversationId,
    sender_type: "system",
    content: `${agentName} has joined the conversation.`,
  });

  return NextResponse.json({ ok: true, status: "human_handling" });
}
