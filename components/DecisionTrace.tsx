interface Props {
  steps: string[];
}

/**
 * Renders the decision engine's trace as a simple vertical log. Only
 * safe, operational labels ever reach this component — see
 * lib/decision-engine.ts, which never emits raw model reasoning.
 */
export default function DecisionTrace({ steps }: Props) {
  return (
    <div style={{ fontFamily: "var(--font-mono)", fontSize: 12.5 }}>
      {steps.map((step, i) => (
        <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
          <div style={{ color: "var(--text-muted)", width: 14 }}>{i + 1}.</div>
          <div style={{ color: "var(--text)", paddingBottom: 6 }}>{step}</div>
        </div>
      ))}
    </div>
  );
}
