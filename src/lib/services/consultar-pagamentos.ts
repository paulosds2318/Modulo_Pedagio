import type { LinkPagamento } from "@prisma/client";
import { db } from "@/lib/db";
import { ROTAS_CORAL, chamarCoral, coralConfigurado } from "@/lib/services/coral-api";
import { resolverBaseCoral } from "@/lib/services/coral-pay-by-link";
import { gravarCursor, lerCursor } from "@/lib/services/cursor-coral";
import { aplicarPagamentoLink } from "@/lib/services/links-pagamento";
import { lerCobrancas, lerPagamentos, type CobrancaCoral, type PagamentoCoral } from "@/lib/coral-rotas";
import { STATUS_LOTE_COBRAVEL } from "@/lib/links-pagamento";
import { reguaExecutadaPeloCoral, type ReguaCoral } from "@/lib/status-coral";

const PAGE_SIZE = 500;
const MAX_PAGES = 50;
/** Ids por chamada nos filtros em lista (linkIds, passageIds): mantém a URL curta. */
const POR_CHAMADA = 100;
const MAX_VENCIDOS = 500;
const DIA = 24 * 60 * 60_000;

/** URL da rota de pagamentos do Coral, ou null (consulta desligada) quando faltam login e senha do Coral. */
export function urlStatusCoral(): string | null {
  if (!coralConfigurado()) return null;
  try {
    return `${resolverBaseCoral()}${ROTAS_CORAL.pagamentos}`;
  } catch {
    return null;
  }
}

/** Primeira consulta incremental: quantos dias para trás (CORAL_CONSULTA_INICIAL_DIAS, padrão 30). */
function inicioPadrao(now: Date) {
  const dias = Math.min(Math.max(Number(process.env.CORAL_CONSULTA_INICIAL_DIAS) || 30, 1), 365);
  return new Date(now.getTime() - dias * DIA);
}

async function buscarPaginas<T>(rota: string, filtro: Record<string, string | number>, ler: (corpo: unknown) => { itens: T[]; total: number | null } | null): Promise<T[]> {
  const todos: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { corpo } = await chamarCoral("GET", rota, { query: { ...filtro, page, pageSize: PAGE_SIZE } });
    const pagina = ler(corpo);
    if (!pagina) throw new Error("Resposta do Coral em formato inesperado.");
    todos.push(...pagina.itens);
    if (pagina.itens.length < PAGE_SIZE || (pagina.total !== null && todos.length >= pagina.total)) return todos;
  }
  throw new Error(`Consulta ao Coral excedeu ${MAX_PAGES} páginas.`);
}

const emBlocos = <T,>(itens: T[], tamanho = POR_CHAMADA) => Array.from({ length: Math.ceil(itens.length / tamanho) }, (_, i) => itens.slice(i * tamanho, (i + 1) * tamanho));

const FORMA: Record<string, string> = { PIX: "PIX", CREDIT: "CARTAO", DEBIT: "CARTAO" };
const formaDoModulo = (metodo: string | null) => (metodo ? FORMA[metodo.toUpperCase()] ?? "ADYEN_LINK" : null);

const CAMPO_ETAPA = { D5: "d5TentativaAt", D7: "d7LembreteAt", D10: "d10TentativaAt" } as const;

/**
 * Guarda a situação da régua informada pelo Coral (para exibir ao usuário). Quando o Coral é quem executa a régua
 * (padrão), a etapa e o encerramento sem pagamento (tratamento manual) também passam a valer no lote.
 */
async function aplicarReguaCoral(loteId: number, regua: ReguaCoral): Promise<boolean> {
  const lote = await db.loteCobranca.findUnique({ where: { id: loteId } });
  if (!lote) return false;
  const dados = JSON.stringify(regua);
  const data: Record<string, unknown> = { coralStatusEm: new Date() };
  const mudou = lote.coralReguaDados !== dados;
  if (mudou) data.coralReguaDados = dados;
  const agora = new Date();
  let log: { acao: string; resultado: string; detalhe: string } | null = null;

  if (reguaExecutadaPeloCoral() && lote.status === "EM_REGUA") {
    if (regua.etapa && regua.etapa !== lote.etapaRegua) {
      data.etapaRegua = regua.etapa;
      if (regua.etapa !== "D0" && !lote[CAMPO_ETAPA[regua.etapa]]) data[CAMPO_ETAPA[regua.etapa]] = agora;
      log = { acao: "REGUA_CORAL", resultado: "ATUALIZADO", detalhe: `Régua no Coral: etapa ${regua.etapaTexto ?? regua.etapa}.` };
    }
    if (regua.encerradaMotivo === "EXTRAJUDICIAL") {
      data.status = "INADIMPLENTE";
      if (!lote.d10TentativaAt) data.d10TentativaAt = agora;
      log = { acao: "ENCERRAR_REGUA", resultado: "INADIMPLENTE", detalhe: "Régua encerrada no Coral sem pagamento. Lote encaminhado para tratamento manual do Financeiro." };
    }
  }
  await db.loteCobranca.update({ where: { id: loteId }, data });
  if (log) await db.logRegua.create({ data: { loteId, etapa: (data.etapaRegua as string | undefined) ?? lote.etapaRegua, acao: log.acao, canal: "Coral", resultado: log.resultado, detalhesResposta: log.detalhe } });
  return mudou || Boolean(log);
}

export type ResumoConsulta = {
  configurado: boolean;
  consultados: number;
  pagos: number;
  parciais: number;
  expirados: number;
  alertas: number;
  reguaAtualizada: number;
  /** Links criados pela régua do Coral que passaram a constar no lote. */
  linksDaRegua: number;
  /** Parcelas de acordo: o módulo ainda não trata acordos, então só são contadas. */
  acordos: number;
  /** Régua (GET /toll/collections) é consulta à parte: se falhar ou estiver desligada, pagamentos seguem e o motivo vem aqui. */
  reguaErro?: string;
};

/** CORAL_REGUA_CONSULTA=false desliga a consulta da régua (rota /toll/collections), deixando só pagamentos. */
const consultaReguaLigada = () => process.env.CORAL_REGUA_CONSULTA?.trim().toLowerCase() !== "false";

/** Acha o link do módulo para um item do Coral; se for um link da régua do Coral que o módulo não conhece, registra no lote. */
async function localizarOuRegistrarLink(p: PagamentoCoral, resumo: ResumoConsulta): Promise<LinkPagamento | null> {
  const porId = await db.linkPagamento.findFirst({ where: { linkIdExterno: String(p.linkId) } });
  if (porId) return porId;

  const ref = p.externalReference ? /^LINK_(\d+)$/.exec(p.externalReference) : null;
  if (ref) {
    // A referência LINK_<id> só vale para o link do próprio módulo: confere o contrato (o mesmo link pode ter sido
    // criado por outro ambiente, com outra numeração).
    const nosso = await db.linkPagamento.findUnique({ where: { id: Number(ref[1]) } });
    if (nosso && (!p.contrato || nosso.numeroContrato === p.contrato) && (!nosso.linkIdExterno || nosso.linkIdExterno === String(p.linkId))) {
      return nosso.linkIdExterno ? nosso : db.linkPagamento.update({ where: { id: nosso.id }, data: { linkIdExterno: String(p.linkId) } });
    }
  }

  // Link criado pela régua do Coral: associa pelas passagens (idCoral) ao lote que as contém.
  const passagens = await db.passagemPedagio.findMany({ where: { idCoral: { in: p.passagens.map((x) => x.passageId) }, loteId: { not: null } }, select: { id: true, loteId: true } });
  if (!passagens.length || !p.url) return null;
  const loteId = passagens[0].loteId!;
  const doLote = passagens.filter((x) => x.loteId === loteId);
  const lote = await db.loteCobranca.findUnique({ where: { id: loteId } });
  if (!lote) return null;

  const link = await db.linkPagamento.create({
    data: {
      loteId,
      numeroContrato: p.contrato ?? lote.numeroContrato,
      valorCentavos: p.valorCentavos,
      url: p.url,
      linkIdExterno: String(p.linkId),
      status: p.status === "EXPIRED" ? "EXPIRADO" : "ATIVO",
      origem: "REGUA",
      criadoPor: p.origem === "SCHEDULE" ? "Régua do Coral" : null,
      ...(p.criadoEm ? { criadoEm: p.criadoEm } : {}),
      expiraEm: p.expiraEm ?? new Date(Date.now() + 2 * DIA),
      passagens: { create: doLote.map((x) => ({ passagemId: x.id })) },
    },
  });
  if (p.status !== "EXPIRED" && STATUS_LOTE_COBRAVEL.includes(lote.status)) {
    await db.loteCobranca.update({ where: { id: loteId }, data: { adyenLinkId: p.paymentLinkId, adyenPaymentUrl: p.url, linkExpiraEm: link.expiraEm } });
  }
  await db.logRegua.create({
    data: { loteId, etapa: lote.etapaRegua, acao: "LINK_CORAL", canal: "Coral", resultado: "SUCESSO", detalhesResposta: `Link ${link.id} criado pelo Coral (${p.referencia ?? `link ${p.linkId}`}): ${(p.valorCentavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} para ${doLote.length} passagem(ns).`.slice(0, 1000) },
  });
  resumo.linksDaRegua++;
  return link;
}

async function aplicarPagamentos(itens: PagamentoCoral[], resumo: ResumoConsulta) {
  for (const p of itens) {
    if (p.acordo) { resumo.acordos++; continue; }
    const link = await localizarOuRegistrarLink(p, resumo);
    if (!link || link.status === "GERANDO") continue;
    if (p.status === "PAID") {
      const r = await aplicarPagamentoLink(link.id, {
        valorCentavos: p.valorCentavos,
        pagoEm: p.pagamento?.pagoEm ?? new Date(),
        forma: formaDoModulo(p.pagamento?.forma ?? null),
        transacaoId: p.pagamento?.psp ?? null,
      });
      if (r === "BAIXADO") resumo.pagos++;
      else if (r === "PARCIAL") resumo.parciais++;
      else if (r === "DIVERGENTE" || r === "DUPLICADO") resumo.alertas++;
    } else if (p.status === "EXPIRED" && link.status === "ATIVO") {
      await db.linkPagamento.updateMany({ where: { id: link.id, status: "ATIVO" }, data: { status: "EXPIRADO" } });
      resumo.expirados++;
    }
  }
}

async function aplicarCobrancas(itens: CobrancaCoral[], resumo: ResumoConsulta) {
  for (const c of [...itens].sort((a, b) => (a.atualizadoEm?.getTime() ?? 0) - (b.atualizadoEm?.getTime() ?? 0))) {
    if (!c.passageIds.length) continue;
    const passagem = await db.passagemPedagio.findFirst({ where: { idCoral: { in: c.passageIds }, loteId: { not: null } }, select: { loteId: true } });
    if (passagem?.loteId && (await aplicarReguaCoral(passagem.loteId, c.regua))) resumo.reguaAtualizada++;
  }
}

const maiorData = (datas: Array<Date | null>) => datas.reduce<Date | null>((m, d) => (d && (!m || d > m) ? d : m), null);

/**
 * Consulta o Coral sobre pagamentos (GET /toll/payments) e régua (GET /toll/collections) e aplica o que mudou: pagamento
 * (baixa total ou parcial, inclusive de links criados pela régua do Coral), link expirado, situação e etapa da régua.
 * Incremental por updatedSince (a marca só avança quando tudo foi aplicado). Roda na rotina automática, antes de a
 * régua agir, e sob demanda no lote (então filtra pelas passagens do lote).
 */
export async function sincronizarPagamentosCoral(opcoes: { loteId?: number } = {}): Promise<ResumoConsulta> {
  const resumo: ResumoConsulta = { configurado: Boolean(urlStatusCoral()), consultados: 0, pagos: 0, parciais: 0, expirados: 0, alertas: 0, reguaAtualizada: 0, linksDaRegua: 0, acordos: 0 };
  if (!resumo.configurado) return resumo;
  const now = new Date();

  let pagamentos: PagamentoCoral[] = [];
  let cobrancas: CobrancaCoral[] = [];
  let desdePagamentos: Date | null = null;
  let desdeCobrancas: Date | null = null;

  if (opcoes.loteId) {
    const passagens = await db.passagemPedagio.findMany({ where: { loteId: opcoes.loteId }, select: { idCoral: true } });
    for (const bloco of emBlocos(passagens.map((p) => p.idCoral))) {
      pagamentos.push(...(await buscarPaginas(ROTAS_CORAL.pagamentos, { passageIds: bloco.join(",") }, lerPagamentos)));
    }
    if (consultaReguaLigada()) {
      try {
        for (const bloco of emBlocos(passagens.map((p) => p.idCoral))) cobrancas.push(...(await buscarPaginas(ROTAS_CORAL.cobrancas, { passageIds: bloco.join(",") }, lerCobrancas)));
      } catch (e) { resumo.reguaErro = e instanceof Error ? e.message : "Falha ao consultar a régua."; }
    }
  } else {
    desdePagamentos = (await lerCursor("pagamentos")) ?? inicioPadrao(now);
    pagamentos = await buscarPaginas(ROTAS_CORAL.pagamentos, { updatedSince: desdePagamentos.toISOString() }, lerPagamentos);
    if (consultaReguaLigada()) {
      try {
        const desde = (await lerCursor("cobrancas")) ?? inicioPadrao(now);
        cobrancas = await buscarPaginas(ROTAS_CORAL.cobrancas, { updatedSince: desde.toISOString() }, lerCobrancas);
        desdeCobrancas = desde;
      } catch (e) { resumo.reguaErro = e instanceof Error ? e.message : "Falha ao consultar a régua."; }
    }
  }

  // Link que venceu pelo tempo pode não ter "mudado" para o Coral: confere os ativos já vencidos pelo id.
  const vencidos = await db.linkPagamento.findMany({
    where: { status: "ATIVO", linkIdExterno: { not: null }, expiraEm: { lt: now }, ...(opcoes.loteId ? { loteId: opcoes.loteId } : {}) },
    select: { linkIdExterno: true },
    orderBy: { id: "asc" },
    take: MAX_VENCIDOS,
  });
  const conhecidos = new Set(pagamentos.map((p) => String(p.linkId)));
  const ids = vencidos.map((v) => v.linkIdExterno!).filter((id) => !conhecidos.has(id));
  for (const bloco of emBlocos(ids)) {
    pagamentos.push(...(await buscarPaginas(ROTAS_CORAL.pagamentos, { linkIds: bloco.join(",") }, lerPagamentos)));
  }

  resumo.consultados = pagamentos.length;
  await aplicarPagamentos(pagamentos, resumo);
  await aplicarCobrancas(cobrancas, resumo);

  // As marcas só avançam depois de tudo aplicado: se algo falhar, a próxima consulta repete o trecho.
  if (desdePagamentos) {
    const m = maiorData(pagamentos.map((p) => p.atualizadoEm));
    if (m) await gravarCursor("pagamentos", m);
  }
  if (desdeCobrancas) {
    const m = maiorData(cobrancas.map((c) => c.atualizadoEm));
    if (m) await gravarCursor("cobrancas", m);
  }
  return resumo;
}
