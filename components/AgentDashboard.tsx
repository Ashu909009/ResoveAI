"use client";

import { useEffect, useState } from "react";
import StatusBadge from "./StatusBadge";
import DecisionTrace from "./DecisionTrace";
import MessageBubble from "./MessageBubble";
import type {
  AiClassificationRecord,
  Conversation,
  Message,
} from "@/lib/types";

interface ConversationEntry {
  conversation: Conversation;
  messages: Message[];
  lastCustomerMessage: Message | null;
  classification: AiClassificationRecord | null;
  decisionTrace: string[];
}

const AGENT_NAME_KEY = "resolveai_agent_name";

export default function AgentDashboard() {
  const [entries, setEntries] = useState<ConversationEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const res = await fetch("/api/agent/conversations");
    if (!res.ok) return;
    const data = await res.json();
    setEntries(data.conversations);
    setLoading(false);
  }

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 5000);
    return () => clearInterval(interval);
  }, []);

  const selected = entries.find((e) => e.conversation.id === selectedId) ?? null;

  function getAgentName(): string {
    let name = window.localStorage.getItem(AGENT_NAME_KEY);
    if (!name) {
      name = window.prompt("Your name (shown to the customer):") || "Agent";
      window.localStorage.setItem(AGENT_NAME_KEY, name);
    }
    return name;
  }

  async function takeover(conversationId: string) {
    setBusy(true);
    const agentName = getAgentName();
    await fetch("/api/agent/takeover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, agentName }),
    });
    await refresh();
    setBusy(false);
  }

  async function resolve(conversationId: string) {
    setBusy(true);
    await fetch("/api/agent/resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId }),
    });
    await refresh();
    setBusy(false);
  }

  async function sendReply() {
    if (!selected || !reply.trim()) return;
    setBusy(true);
    await fetch("/api/agent/reply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: selected.conversation.id, content: reply.trim() }),
    });
    setReply("");
    await refresh();
    setBusy(false);
  }

  return (
    <div style={{ display: "flex", height: "100vh" }}>
      <aside
        style={{
          width: 340,
          borderRight: "1px solid var(--border)",
          overflowY: "auto",
          background: "var(--surface)",
        }}
      >
        <div style={{ padding: "16px 18px", borderBottom: "1px solid var(--border)" }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>Agent console</div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {entries.filter((e) => e.conversation.status === "escalated").length} awaiting
            review
          </div>
        </div>
        {loading && <div style={{ padding: 18, color: "var(--text-muted)" }}>Loading…</div>}
        {!loading && entries.length === 0 && (
          <div style={{ padding: 18, color: "var(--text-muted)", fontSize: 13.5 }}>
            No conversations yet.
          </div>
        )}
        {entries.map((entry) => (
          <button
            key={entry.conversation.id}
            onClick={() => setSelectedId(entry.conversation.id)}
            style={{
              display: "block",
              width: "100%",
              textAlign: "left",
              padding: "14px 18px",
              border: "none",
              borderBottom: "1px solid var(--border)",
              background:
                selectedId === entry.conversation.id ? "var(--accent-soft)" : "transparent",
              cursor: "pointer",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <span style={{ fontSize: 12.5, fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                #{entry.conversation.id.slice(0, 8)}
              </span>
              <StatusBadge status={entry.conversation.status} />
            </div>
            <div
              style={{
                fontSize: 13.5,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {entry.lastCustomerMessage?.content ?? "(no customer message)"}
            </div>
            {entry.classification && (
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4 }}>
                {entry.classification.classification} · {Math.round(entry.classification.confidence * 100)}%
              </div>
            )}
          </button>
        ))}
      </aside>

      <main style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {!selected && (
          <div style={{ margin: "auto", color: "var(--text-muted)" }}>
            Select a conversation to review it.
          </div>
        )}
        {selected && (
          <>
            <header
              style={{
                padding: "16px 24px",
                borderBottom: "1px solid var(--border)",
                background: "var(--surface)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 16,
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  Conversation #{selected.conversation.id.slice(0, 8)}
                </div>
                <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 6 }}>
                  <StatusBadge status={selected.conversation.status} />
                  {selected.classification && (
                    <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                      {selected.classification.classification} · confidence{" "}
                      {Math.round(selected.classification.confidence * 100)}%
                    </span>
                  )}
                </div>
                {selected.conversation.escalation_reason && (
                  <div style={{ fontSize: 12.5, color: "var(--status-escalated)", marginTop: 6, maxWidth: 480 }}>
                    Reason: {selected.conversation.escalation_reason}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                {selected.conversation.status !== "human_handling" &&
                  selected.conversation.status !== "resolved" && (
                    <button
                      disabled={busy}
                      onClick={() => takeover(selected.conversation.id)}
                      style={actionButtonStyle("var(--accent)", "white")}
                    >
                      Take over
                    </button>
                  )}
                {selected.conversation.status !== "resolved" && (
                  <button
                    disabled={busy}
                    onClick={() => resolve(selected.conversation.id)}
                    style={actionButtonStyle("var(--surface)", "var(--text)", true)}
                  >
                    Mark resolved
                  </button>
                )}
              </div>
            </header>

            <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
              <div style={{ flex: 1, overflowY: "auto", padding: "16px 24px" }}>
                {selected.messages.map((m) => (
                  <MessageBubble
                    key={m.id}
                    senderType={m.sender_type}
                    content={m.content}
                    createdAt={m.created_at}
                  />
                ))}
              </div>
              <div
                style={{
                  width: 300,
                  borderLeft: "1px solid var(--border)",
                  padding: "16px 20px",
                  overflowY: "auto",
                  background: "var(--surface)",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10 }}>
                  Decision trace
                </div>
                <DecisionTrace steps={selected.decisionTrace} />
              </div>
            </div>

            {selected.conversation.status === "human_handling" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendReply();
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
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Reply to the customer…"
                  style={{
                    flex: 1,
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    padding: "10px 12px",
                    fontSize: 14,
                    fontFamily: "inherit",
                  }}
                />
                <button
                  type="submit"
                  disabled={!reply.trim() || busy}
                  style={actionButtonStyle("var(--accent)", "white")}
                >
                  Send
                </button>
              </form>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function actionButtonStyle(bg: string, color: string, bordered = false): React.CSSProperties {
  return {
    background: bg,
    color,
    border: bordered ? "1px solid var(--border)" : "none",
    borderRadius: 8,
    padding: "8px 14px",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  };
}
