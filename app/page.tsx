import Link from "next/link";

export default function HomePage() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 24,
        padding: 24,
        textAlign: "center",
      }}
    >
      <div>
        <div
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 13,
            color: "var(--accent)",
            letterSpacing: 1,
            marginBottom: 8,
          }}
        >
          RESOLVEAI
        </div>
        <h1 style={{ fontSize: 32, margin: "0 0 8px" }}>
          AI should know when not to answer.
        </h1>
        <p style={{ color: "var(--text-muted)", maxWidth: 460, margin: "0 auto" }}>
          A small support system that answers what it can from a controlled
          knowledge base, and hands off to a human the moment it isn&apos;t sure.
        </p>
      </div>
      <div style={{ display: "flex", gap: 12 }}>
        <Link
          href="/chat"
          style={{
            background: "var(--accent)",
            color: "white",
            padding: "10px 20px",
            borderRadius: "var(--radius)",
            textDecoration: "none",
            fontWeight: 600,
          }}
        >
          Open customer chat
        </Link>
        <Link
          href="/agent"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            color: "var(--text)",
            padding: "10px 20px",
            borderRadius: "var(--radius)",
            textDecoration: "none",
            fontWeight: 600,
          }}
        >
          Open agent console
        </Link>
      </div>
    </main>
  );
}
