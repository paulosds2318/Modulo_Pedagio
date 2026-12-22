/**
 * Situação da régua de cobrança do Coral (GET /toll/collections), no formato que o módulo guarda e exibe no lote.
 * A leitura da resposta fica em coral-rotas.ts.
 */

/**
 * Quem executa a régua: o Coral (padrão, D0/D2/D5/D7 a cada 15 min com links, débito e mensagens) ou o módulo.
 * Com o Coral o módulo só acompanha e exibe; REGUA_EXECUTOR=modulo religa a régua própria do módulo.
 */
export function reguaExecutadaPeloCoral(valor = process.env.REGUA_EXECUTOR): boolean {
  return valor?.trim().toLowerCase() !== "modulo";
}

export type ComunicacaoCoral = {
  etapa: string | null;
  template: number | null;
  canal: string | null;
  enviadoEm: string | null;
  entrega: string | null;
};

export type ReguaCoral = {
  /** Etapa interna do módulo (D0, D5, D7, D10) ou null quando o Coral não informou uma etapa conhecida. */
  etapa: "D0" | "D5" | "D7" | "D10" | null;
  etapaTexto: string | null;
  proximaEtapa: string | null;
  proximaEm: string | null;
  encerradaMotivo: "PAGO" | "EXTRAJUDICIAL" | "CANCELADO" | null;
  comunicacoes: ComunicacaoCoral[];
  debito: { resultado: string | null; em: string | null } | null;
};


function texto(v: unknown): string | null {
  if (typeof v === "string" && v.trim()) return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
}

/** Etapa do Coral (D0, D2, D5, D7; ou D+N) para a chave interna do módulo: D0=D0, D2=D5, D5=D7, D7=D10. */
export function etapaInterna(valor: unknown): ReguaCoral["etapa"] {
  const t = texto(valor)?.toUpperCase().replace(/\s/g, "");
  if (!t) return null;
  const mapa: Record<string, ReguaCoral["etapa"]> = { "D+0": "D0", D0: "D0", "D+2": "D5", D2: "D5", "D+5": "D7", D5: "D7", "D+7": "D10", D7: "D10" };
  return mapa[t] ?? null;
}
