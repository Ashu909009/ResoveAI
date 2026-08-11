import type { ConversationStatus } from "@/lib/types";

const CONFIG: Record<ConversationStatus, { label: string; fg: string; bg: string }> = {
  open: { label: "Open", fg: "var(--status-open)", bg: "var(--status-open-bg)" },
  escalated: {
    label: "Escalated",
    fg: "var(--status-escalated)",
    bg: "var(--status-escalated-bg)",
  },
  human_handling: {
    label: "Human handling",
    fg: "var(--status-human)",
    bg: "var(--status-human-bg)",
  },
  resolved: {
    label: "Resolved",
    fg: "var(--status-resolved)",
    bg: "var(--status-resolved-bg)",
  },
};

export default function StatusBadge({ status }: { status: ConversationStatus }) {
  const cfg = CONFIG[status];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 12,
        fontWeight: 600,
        color: cfg.fg,
        background: cfg.bg,
        padding: "3px 10px",
        borderRadius: 999,
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: cfg.fg,
        }}
      />
      {cfg.label}
    </span>
  );
}
