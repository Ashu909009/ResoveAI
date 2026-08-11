"use client";

import { useEffect, useRef, useState } from "react";
import MessageBubble from "./MessageBubble";
import StatusBadge from "./StatusBadge";
import type { Conversation, Message } from "@/lib/types";

const CUSTOMER_ID_KEY = "resolveai_customer_id";
const CONVERSATION_ID_KEY = "resolveai_conversation_id";

function getOrCreateCustomerId(): string {
  let id = window.localStorage.getItem(CUSTOMER_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    window.localStorage.setItem(CUSTOMER_ID_KEY, id);
  }
  return id;
}

export default function ChatWindow() {
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = getOrCreateCustomerId();
    setCustomerId(id);
    const existingConversationId = window.localStorage.getItem(CONVERSATION_ID_KEY);
    if (existingConversationId) {
      setConversationId(existingConversationId);
    }
  }, []);

  useEffect(() => {
    if (!customerId || !conversationId) return;
    let cancelled = false;

    async function load() {
      const res = await fetch(
        `/api/support/conversation?conversationId=${conversationId}&customerId=${customerId}`
      );
      if (!res.ok) return;
      const data = await res.json();
      if (cancelled) return;
      setConversation(data.conversation);
      setMessages(data.messages);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [customerId, conversationId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function sendMessage() {
    if (!customerId || !draft.trim() || sending) return;
    const content = draft.trim();
    setDraft("");
    setSending(true);
    setError(null);

    // Optimistic UI: show the customer's own message immediately.
    const optimisticMessage: Message = {
      id: `optimistic-${Date.now()}`,
      conversation_id: conversationId ?? "pending",
      sender_type: "customer",
      content,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMessage]);

    try {
      const res = await fetch("/api/support/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, customerId, content }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Something went wrong sending your message.");
      }

      const data = await res.json();
      if (!conversationId) {
        setConversationId(data.conversationId);
        window.localStorage.setItem(CONVERSATION_ID_KEY, data.conversationId);
      }

      // Refetch the full, authoritative conversation state.
      const refreshed = await fetch(
        `/api/support/conversation?conversationId=${data.conversationId}&customerId=${customerId}`
      );
      if (refreshed.ok) {
        const refreshedData = await refreshed.json();
        setConversation(refreshedData.conversation);
        setMessages(refreshedData.messages);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSending(false);
    }
  }

  const isHumanHandling = conversation?.status === "human_handling";
  const isEscalated = conversation?.status === "escalated";

  return (
    <div
      style={{
        maxWidth: 640,
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        height: "100vh",
      }}
    >
      <header
        style={{
          padding: "16px 20px",
          borderBottom: "1px solid var(--border)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          background: "var(--surface)",
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: 15 }}>ResolveAI Support</div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            Usually replies in a few seconds
          </div>
        </div>
        {conversation && <StatusBadge status={conversation.status} />}
      </header>

      <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", padding: "16px 20px" }}>
        {messages.length === 0 && (
          <div
            style={{
              color: "var(--text-muted)",
              fontSize: 14,
              textAlign: "center",
              marginTop: 60,
            }}
          >
            Send a message to get started — password resets, billing questions,
            report exports, and more.
          </div>
        )}
        {messages.map((m) => (
          <MessageBubble
            key={m.id}
            senderType={m.sender_type}
            content={m.content}
            createdAt={m.created_at}
          />
        ))}
        {sending && (
          <div style={{ fontSize: 12.5, color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
            ResolveAI is thinking…
          </div>
        )}
      </div>

      {isHumanHandling && (
        <div
          style={{
            margin: "0 20px 8px",
            fontSize: 12.5,
            color: "var(--status-human)",
            background: "var(--status-human-bg)",
            padding: "8px 12px",
            borderRadius: 8,
          }}
        >
          A support agent is handling this conversation.
        </div>
      )}
      {isEscalated && (
        <div
          style={{
            margin: "0 20px 8px",
            fontSize: 12.5,
            color: "var(--status-escalated)",
            background: "var(--status-escalated-bg)",
            padding: "8px 12px",
            borderRadius: 8,
          }}
        >
          This conversation has been sent to our support team. You can keep
          messaging and an agent will pick it up.
        </div>
      )}
      {error && (
        <div style={{ margin: "0 20px 8px", fontSize: 12.5, color: "#b91c1c" }}>{error}</div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        style={{
          display: "flex",
          gap: 8,
          padding: 16,
          borderTop: "1px solid var(--border)",
          background: "var(--surface)",
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Describe your issue…"
          maxLength={2000}
          disabled={!customerId}
          style={{
            flex: 1,
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: "10px 12px",
            fontSize: 14.5,
            fontFamily: "inherit",
          }}
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending || !customerId}
          style={{
            background: "var(--accent)",
            color: "white",
            border: "none",
            borderRadius: 8,
            padding: "0 18px",
            fontWeight: 600,
            fontSize: 14,
            cursor: draft.trim() ? "pointer" : "default",
            opacity: draft.trim() ? 1 : 0.6,
          }}
        >
          Send
        </button>
      </form>
    </div>
  );
}
