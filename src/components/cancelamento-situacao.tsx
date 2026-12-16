import { STATUS_CANCELAMENTO } from "@/lib/cancelamento-conectcar";

const COR: Record<string, { fundo: string; texto: string; borda: string }> = {
  PENDENTE: { fundo: "var(--foco-red-subtle)", texto: "var(--danger)", borda: "var(--foco-red-light)" },
  EM_TRATAMENTO: { fundo: "var(--foco-amber-light)", texto: "var(--foco-amber)", borda: "var(--foco-amber-border)" },
  RESOLVIDO: { fundo: "var(--foco-green-light)", texto: "var(--foco-green)", borda: "var(--foco-green-border)" },
  DESCARTADO: { fundo: "var(--line-subtle)", texto: "var(--muted)", borda: "var(--line)" },
};

/** Selo colorido da situação de um cancelamento da ConectCar. */
export function SituacaoBadge({ status }: { status: string }) {
  const cor = COR[status] ?? COR.DESCARTADO;
  return (
    <span className="nav-badge" style={{ fontSize: 11, padding: "3px 10px", background: cor.fundo, color: cor.texto, border: `1px solid ${cor.borda}`, whiteSpace: "normal", maxWidth: 150, textAlign: "center", lineHeight: 1.25 }}>
      {STATUS_CANCELAMENTO[status] ?? status}
    </span>
  );
}
