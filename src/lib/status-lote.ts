/** Texto de tela para a situação do lote (mesmo estilo dos selos do FocoJur: sem caixa alta). */
const ROTULOS: Record<string, string> = {
  PENDENTE: "Pendente",
  EM_REGUA: "Em régua",
  INADIMPLENTE: "Inadimplente",
  PAGO: "Pago",
  CANCELADO: "Cancelado",
};

export function rotuloStatusLote(status: string): string {
  return ROTULOS[status] ?? status.replaceAll("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
}
