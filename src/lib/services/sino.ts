import { db } from "@/lib/db";
import { montarNotificacoes, podeVerCancelamentos, STATUS_CANCELAMENTO_ABERTO, unicosPorLoteEAcao } from "@/lib/sino";

const JANELA_MS = 7 * 24 * 60 * 60 * 1000;

/** Busca o que chegou nos últimos 7 dias e monta as notificações do sininho. `desde` é a última vez que a pessoa olhou. */
export async function listarNotificacoes(desde: Date | null, role?: string | null) {
  const verCancelamentos = podeVerCancelamentos(role);
  const inicio = new Date(Date.now() - JANELA_MS);
  const [passagens, lotes, logs, pagamentos, inadimplentes, comCancelamento] = await Promise.all([
    db.passagemPedagio.findMany({ where: { criadoEm: { gte: inicio } }, orderBy: { criadoEm: "desc" }, take: 500, select: { id: true, numeroContrato: true, valorCentavos: true, criadoEm: true } }),
    db.loteCobranca.findMany({ where: { dataCriacao: { gte: inicio } }, orderBy: { dataCriacao: "desc" }, take: 100, select: { id: true, numeroContrato: true, quantidadePassagens: true, valorFinalCentavos: true, dataCriacao: true } }),
    db.logRegua.findMany({ where: { dataHora: { gte: inicio } }, orderBy: { dataHora: "desc" }, take: 300, select: { id: true, loteId: true, etapa: true, acao: true, resultado: true, detalhesResposta: true, dataHora: true, lote: { select: { numeroContrato: true } } } }),
    db.loteCobranca.findMany({ where: { dataPagamento: { gte: inicio } }, orderBy: { dataPagamento: "desc" }, take: 100, select: { id: true, numeroContrato: true, valorRecebidoCentavos: true, valorFinalCentavos: true, formaPagamento: true, dataPagamento: true } }),
    db.loteCobranca.findMany({ where: { status: "INADIMPLENTE" }, select: { id: true }, take: 500 }),
    verCancelamentos ? db.cancelamentoConectCar.findMany({ where: { status: { in: STATUS_CANCELAMENTO_ABERTO } }, select: { loteId: true }, take: 500 }) : Promise.resolve([] as { loteId: number }[]),
  ]);
  const lotesComPendencia = [...new Set([...inadimplentes.map((l) => l.id), ...comCancelamento.map((c) => c.loteId)])];
  // O que exige ação não some em 7 dias: traz também o aviso mais antigo dos lotes que seguem pendentes.
  const antigos = lotesComPendencia.length
    ? await db.logRegua.findMany({
        where: { loteId: { in: lotesComPendencia }, dataHora: { lt: inicio }, OR: [{ acao: "ENCERRAR_REGUA", resultado: "INADIMPLENTE" }, { acao: "CANCELAMENTO_CONECTCAR", resultado: "REGISTRADO" }] },
        orderBy: { dataHora: "desc" },
        take: 500,
        select: { id: true, loteId: true, etapa: true, acao: true, resultado: true, detalhesResposta: true, dataHora: true, lote: { select: { numeroContrato: true } } },
      })
    : [];
  const antigosUnicos = unicosPorLoteEAcao(antigos).filter((l) => verCancelamentos || l.acao !== "CANCELAMENTO_CONECTCAR");
  return montarNotificacoes(
    {
      passagens,
      lotes,
      logs: [...logs, ...antigosUnicos].map((l) => ({ ...l, numeroContrato: l.lote.numeroContrato })),
      lotesComPendencia,
      pagamentos: pagamentos.flatMap((p) => (p.dataPagamento ? [{ id: p.id, numeroContrato: p.numeroContrato, valorCentavos: p.valorRecebidoCentavos ?? p.valorFinalCentavos, formaPagamento: p.formaPagamento, dataPagamento: p.dataPagamento }] : [])),
    },
    desde,
    20,
    verCancelamentos
  );
}

/** Até quando esta pessoa já viu o sino. Na primeira vez, grava "agora" como ponto de partida (o histórico não conta como novidade). */
export async function lerMarcador(userId: string): Promise<Date> {
  const atual = await db.sinoLeitura.findUnique({ where: { userId } });
  if (atual) return atual.vistoEm;
  const agora = new Date();
  await db.sinoLeitura.upsert({ where: { userId }, create: { userId, vistoEm: agora }, update: {} });
  return agora;
}

/** Marca como visto até `ate` (nunca no futuro, nunca para trás). */
export async function marcarVisto(userId: string, ate: Date) {
  const limite = new Date(Math.min(ate.getTime(), Date.now()));
  await db.sinoLeitura.upsert({ where: { userId }, create: { userId, vistoEm: limite }, update: {} });
  await db.sinoLeitura.updateMany({ where: { userId, vistoEm: { lt: limite } }, data: { vistoEm: limite } });
}
