import { db } from "@/lib/db";
import { montarNotificacoes } from "@/lib/sino";

const JANELA_MS = 7 * 24 * 60 * 60 * 1000;

/** Busca o que chegou nos últimos 7 dias e monta as notificações do sininho. `desde` é a última vez que a pessoa olhou. */
export async function listarNotificacoes(desde: Date | null) {
  const inicio = new Date(Date.now() - JANELA_MS);
  const [passagens, lotes, logs, pagamentos] = await Promise.all([
    db.passagemPedagio.findMany({ where: { criadoEm: { gte: inicio } }, orderBy: { criadoEm: "desc" }, take: 500, select: { id: true, numeroContrato: true, valorCentavos: true, criadoEm: true } }),
    db.loteCobranca.findMany({ where: { dataCriacao: { gte: inicio } }, orderBy: { dataCriacao: "desc" }, take: 100, select: { id: true, numeroContrato: true, quantidadePassagens: true, valorFinalCentavos: true, dataCriacao: true } }),
    db.logRegua.findMany({ where: { dataHora: { gte: inicio } }, orderBy: { dataHora: "desc" }, take: 300, select: { id: true, loteId: true, etapa: true, acao: true, resultado: true, detalhesResposta: true, dataHora: true, lote: { select: { numeroContrato: true } } } }),
    db.loteCobranca.findMany({ where: { dataPagamento: { gte: inicio } }, orderBy: { dataPagamento: "desc" }, take: 100, select: { id: true, numeroContrato: true, valorRecebidoCentavos: true, valorFinalCentavos: true, formaPagamento: true, dataPagamento: true } }),
  ]);
  return montarNotificacoes(
    {
      passagens,
      lotes,
      logs: logs.map((l) => ({ ...l, numeroContrato: l.lote.numeroContrato })),
      pagamentos: pagamentos.flatMap((p) => (p.dataPagamento ? [{ id: p.id, numeroContrato: p.numeroContrato, valorCentavos: p.valorRecebidoCentavos ?? p.valorFinalCentavos, formaPagamento: p.formaPagamento, dataPagamento: p.dataPagamento }] : [])),
    },
    desde
  );
}
