import type { SenderType } from "@/lib/types";

interface Props {
  senderType: SenderType;
  content: string;
  createdAt: string;
}

const LABELS: Record<SenderType, string> = {
  customer: "You",
  ai: "ResolveAI",
  agent: "Support agent",
  system: "System",
};

export default function MessageBubble({ senderType, content, createdAt }: Props) {
  const isCustomer = senderType === "customer";
  const isSystem = senderType === "system";

  if (isSystem) {
    return (
      <div
        style={{
          textAlign: "center",
          color: "var(--text-muted)",
          fontSize: 12.5,
          fontFamily: "var(--font-mono)",
          margin: "12px 0",
        }}
      >
        {content}
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: isCustomer ? "flex-end" : "flex-start",
        margin: "10px 0",
      }}
    >
      <div
        style={{
          fontSize: 11.5,
          color: "var(--text-muted)",
          marginBottom: 4,
          fontWeight: 600,
        }}
      >
        {LABELS[senderType]}
      </div>
      <div
        style={{
          maxWidth: "78%",
          background: isCustomer ? "var(--accent)" : "var(--surface)",
          color: isCustomer ? "white" : "var(--text)",
          border: isCustomer ? "none" : "1px solid var(--border)",
          borderRadius: 12,
          borderBottomRightRadius: isCustomer ? 2 : 12,
          borderBottomLeftRadius: isCustomer ? 12 : 2,
          padding: "10px 14px",
          fontSize: 14.5,
          lineHeight: 1.5,
          whiteSpace: "pre-wrap",
        }}
      >
        {content}
      </div>
      <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 3 }}>
        {new Date(createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
      </div>
    </div>
  );
}
