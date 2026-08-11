import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase";

const ReplySchema = z.object({
  conversationId: z.string().uuid(),
  content: z.string().trim().min(1).max(4000),
});

/**
 * POST /api/agent/reply
 *
 * Lets an agent send a message once they own the conversation
 * (status = human_handling). Rejects replies on conversations the agent
 * hasn't taken over yet, keeping "who owns this conversation" unambiguous.
 */
export async function POST(req: NextRequest) {
  const supabase = getSupabaseAdmin();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = ReplySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { conversationId, content } = parsed.data;

  const { data: conversation } = await supabase
    .from("conversations")
    .select("*")
    .eq("id", conversationId)
    .maybeSingle();

  if (!conversation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (conversation.status !== "human_handling") {
    return NextResponse.json(
      { error: "Conversation must be taken over before an agent can reply" },
      { status: 409 }
    );
  }

  await supabase.from("messages").insert({
    conversation_id: conversationId,
    sender_type: "agent",
    content,
  });

  return NextResponse.json({ ok: true });
}
