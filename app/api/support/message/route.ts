import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { IncomingMessageSchema } from "@/lib/validation";
import { classifyMessage } from "@/lib/ai";
import {
  decide,
  decideOnApiFailure,
  decideOnInvalidOutput,
} from "@/lib/decision-engine";
import { notifyEscalation } from "@/lib/escalation-notifier";
import { canAccessConversation } from "@/lib/authorization";
import type { Message } from "@/lib/types";

/**
 * POST /api/support/message
 *
 * Flow (see README "How the System Works" for the full diagram):
 *   1. Validate input.
 *   2. Ensure a conversation exists and belongs to this customer.
 *   3. Persist the customer's message FIRST — before any AI call — so a
 *      later AI/network failure can never lose what the customer said.
 *   4. If a human already owns this conversation, do not call the AI at all.
 *   5. Otherwise call the AI, validate its output, run it through the
 *      deterministic decision engine, persist the classification + AI/system
 *      message, and notify n8n if escalated.
 */
export async function POST(req: NextRequest) {
  const supabase = getSupabaseAdmin();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = IncomingMessageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 }
    );
  }
  const { conversationId, customerId, content } = parsed.data;

  // --- 2. Resolve or create the conversation, enforcing ownership ---------
  let conversation;
  if (conversationId) {
    const { data, error } = await supabase
      .from("conversations")
      .select("*")
      .eq("id", conversationId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: "Database error" }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }
    // Authorization: a customer may only post into their own conversation.
    if (!canAccessConversation(data, customerId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    conversation = data;
  } else {
    const { data, error } = await supabase
      .from("conversations")
      .insert({ customer_id: customerId, status: "open" })
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: "Failed to create conversation" },
        { status: 500 }
      );
    }
    conversation = data;
  }

  // --- 3. Persist the customer message before doing anything else --------
  const { data: customerMessage, error: insertError } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversation.id,
      sender_type: "customer",
      content,
    })
    .select("*")
    .single();

  if (insertError || !customerMessage) {
    return NextResponse.json(
      { error: "Failed to store message" },
      { status: 500 }
    );
  }

  // --- 4. If a human already owns this conversation, AI stays silent -----
  if (conversation.status === "human_handling") {
    return NextResponse.json({
      conversationId: conversation.id,
      status: conversation.status,
      aiReplied: false,
      message: null,
    });
  }

  // --- 5. Load full history (context matters — Requirement 7) ------------
  const { data: historyRows, error: historyError } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversation.id)
    .order("created_at", { ascending: true });

  if (historyError || !historyRows) {
    return NextResponse.json({ error: "Failed to load history" }, { status: 500 });
  }
  const history = historyRows as Message[];

  const classification = await classifyMessage(history);

  const decision = classification.ok
    ? decide(classification.data, history)
    : classification.errorType === "api_failure"
      ? decideOnApiFailure()
      : decideOnInvalidOutput();

  // Persist the classification record when we actually have one (skipped
  // for API failures, since there is no model output to record).
  if (classification.ok) {
    await supabase.from("ai_classifications").insert({
      message_id: customerMessage.id,
      classification: classification.data.classification,
      confidence: classification.data.confidence,
      needs_human: classification.data.needs_human,
      reason: classification.data.reason,
    });
  }

  // Persist the AI/system reply as its own message in the conversation.
  const replySenderType = decision.outcome === "ESCALATE" ? "system" : "ai";
  await supabase.from("messages").insert({
    conversation_id: conversation.id,
    sender_type: replySenderType,
    content: decision.customerMessage,
  });

  // Update conversation state.
  if (decision.outcome === "ESCALATE") {
    await supabase
      .from("conversations")
      .update({
        status: "escalated",
        escalation_reason: decision.escalationReason,
      })
      .eq("id", conversation.id);

    // Fire-and-forget from the client's perspective, but awaited here so we
    // can log failures server-side; failures never affect the HTTP response
    // (Requirement 12D) because notifyEscalation never throws.
    await notifyEscalation({
      conversationId: conversation.id,
      customerMessage: content,
      classification: classification.ok ? classification.data.classification : "unknown",
      reason: decision.escalationReason ?? "Unspecified",
    });
  } else if (conversation.status === "escalated") {
    // A previously-escalated conversation can only leave that state via
    // explicit agent action (see /api/agent/takeover and resolve actions),
    // never automatically because one message happened to score well.
    // No status change here.
  }

  return NextResponse.json({
    conversationId: conversation.id,
    status: decision.outcome === "ESCALATE" ? "escalated" : conversation.status,
    aiReplied: true,
    outcome: decision.outcome,
    message: decision.customerMessage,
  });
}
