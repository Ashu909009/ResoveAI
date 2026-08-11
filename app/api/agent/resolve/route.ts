import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase";

const ResolveSchema = z.object({
  conversationId: z.string().uuid(),
});

/** POST /api/agent/resolve — marks a conversation resolved. */
export async function POST(req: NextRequest) {
  const supabase = getSupabaseAdmin();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = ResolveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { error } = await supabase
    .from("conversations")
    .update({ status: "resolved" })
    .eq("id", parsed.data.conversationId);

  if (error) {
    return NextResponse.json({ error: "Failed to resolve" }, { status: 500 });
  }

  await supabase.from("messages").insert({
    conversation_id: parsed.data.conversationId,
    sender_type: "system",
    content: "This conversation has been marked resolved.",
  });

  return NextResponse.json({ ok: true });
}
