import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase";
import { canAccessConversation } from "@/lib/authorization";

const QuerySchema = z.object({
  conversationId: z.string().uuid(),
  customerId: z.string().uuid(),
});

/**
 * GET /api/support/conversation?conversationId=...&customerId=...
 *
 * Returns a conversation and its messages, enforcing that the requesting
 * customerId matches the conversation's owner (a customer cannot read
 * another customer's conversation — Requirement 13).
 */
export async function GET(req: NextRequest) {
  const supabase = getSupabaseAdmin();
  const parsed = QuerySchema.safeParse({
    conversationId: req.nextUrl.searchParams.get("conversationId"),
    customerId: req.nextUrl.searchParams.get("customerId"),
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { conversationId, customerId } = parsed.data;

  const { data: conversation, error: convError } = await supabase
    .from("conversations")
    .select("*")
    .eq("id", conversationId)
    .maybeSingle();

  if (convError) {
    return NextResponse.json({ error: "Database error" }, { status: 500 });
  }
  if (!conversation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (conversation.customer_id !== customerId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: messages, error: msgError } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  if (msgError) {
    return NextResponse.json({ error: "Database error" }, { status: 500 });
  }

  return NextResponse.json({ conversation, messages: messages ?? [] });
}
