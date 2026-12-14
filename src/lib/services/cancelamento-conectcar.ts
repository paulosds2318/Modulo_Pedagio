import { db } from "@/lib/db";
import { reaisParaCentavos } from "@/lib/baixa-manual";
import {
  MOTIVOS_CANCELAMENTO_CONECTCAR,
  STATUS_ATIVOS,
  TRATATIVAS_CANCELAMENTO,
  podeAssumir,
  podeDescartar,
  podeResolver,
  validarDescarte,
  validarRegistro,
  validarResolucao,
} from "@/lib/cancelamento-conectcar";

export class ErroCancelamento extends Error {
  status: number;
  constructor(mensagem: string, status = 400) {
    super(mensagem);
    this.status = status;
  }
}

const money = (c: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);

/**
 * Registra que a ConectCar cancelou uma cobrança já paga. O lote continua como está (pago): o caso entra na fila do
 * financeiro, que decide o que fazer com o valor recebido. Pode vir de um usuário (MANUAL) ou da integração (CORAL).
 */
export async function registrarCancelamento(input: { loteId: number; corpo: unknown; usuario: string | null; origem?: "MANUAL" | "CORAL" }) {
  const lote = await db.loteCobranca.findUnique({
    where: { id: input.loteId },
    include: { passagens: { select: { id: true, valorCentavos: true, statusPagamento: true, cancelamentos: { select: { cancelamento: { select: { status: true } } } } } } },
  });
  if (!lote) throw new ErroCancelamento("Lote não encontrado.", 404);
  if (lote.status === "CANCELADO") throw new ErroCancelamento("Este lote foi cancelado e não tem cobrança paga.", 409);

  const passagens = lote.passagens.map((p) => ({
    id: p.id,
    valorCentavos: p.valorCentavos,
    statusPagamento: p.statusPagamento,
    emCancelamento: p.cancelamentos.some((c) => STATUS_ATIVOS.includes(c.cancelamento.status)),
  }));
  const validado = validarRegistro(input.corpo, { status: lote.status, dataCriacao: lote.dataCriacao }, passagens);
  if (!validado.ok) throw new ErroCancelamento(validado.erro, 400);
  const d = validado.dados;

  return db.$transaction(async (tx) => {
    // Confere de novo dentro da transação: dois registros ao mesmo tempo não podem pegar a mesma passagem.
    const ja = await tx.cancelamentoPassagem.count({ where: { passagemId: { in: d.passagemIds }, cancelamento: { status: { in: STATUS_ATIVOS } } } });
    if (ja > 0) throw new ErroCancelamento("Alguma passagem acabou de receber um cancelamento. Atualize a página.", 409);

    const criado = await tx.cancelamentoConectCar.create({
      data: {
        loteId: lote.id,
        numeroContrato: lote.numeroContrato,
        valorCentavos: d.valorCentavos,
        motivo: d.motivo,
        detalhe: d.detalhe,
        canceladoEm: d.canceladoEm,
        origem: input.origem ?? "MANUAL",
        registradoPor: input.usuario,
        passagens: { create: d.passagemIds.map((passagemId) => ({ passagemId })) },
        eventos: { create: { usuario: input.usuario, acao: "REGISTRADO", detalhe: `${MOTIVOS_CANCELAMENTO_CONECTCAR[d.motivo]}: ${d.detalhe}` } },
      },
    });
    await tx.logRegua.create({
      data: {
        loteId: lote.id,
        etapa: lote.etapaRegua,
        acao: "CANCELAMENTO_CONECTCAR",
        canal: "ConectCar",
        resultado: "REGISTRADO",
        detalhesResposta: `A ConectCar cancelou ${money(d.valorCentavos)} de cobrança paga (${d.passagemIds.length} passagem(ns): ${d.passagemIds.map((i) => `#${i}`).join(", ")}). Motivo: ${MOTIVOS_CANCELAMENTO_CONECTCAR[d.motivo]}. Encaminhado ao financeiro (cancelamento #${criado.id}).`.slice(0, 1000),
      },
    });
    return criado;
  });
}

async function carregar(id: number) {
  const c = await db.cancelamentoConectCar.findUnique({ where: { id }, include: { lote: { select: { id: true, etapaRegua: true } } } });
  if (!c) throw new ErroCancelamento("Cancelamento não encontrado.", 404);
  return c;
}

/** O financeiro assume o caso: sai de "aguardando" e passa a ter um responsável. */
export async function assumirCancelamento(id: number, usuario: string) {
  const c = await carregar(id);
  if (!podeAssumir(c.status)) throw new ErroCancelamento("Este cancelamento não está mais aguardando o financeiro.", 409);
  return db.$transaction(async (tx) => {
    const r = await tx.cancelamentoConectCar.updateMany({ where: { id, status: "PENDENTE" }, data: { status: "EM_TRATAMENTO", responsavel: usuario, assumidoEm: new Date() } });
    if (!r.count) throw new ErroCancelamento("Outra pessoa assumiu este cancelamento agora. Atualize a página.", 409);
    await tx.cancelamentoEvento.create({ data: { cancelamentoId: id, usuario, acao: "ASSUMIDO", detalhe: `Tratamento assumido por ${usuario}.` } });
    return tx.cancelamentoConectCar.findUniqueOrThrow({ where: { id } });
  });
}

/** Encerra o tratamento informando o que foi feito com o valor recebido (estorno, crédito, nova cobrança ou nada). */
export async function resolverCancelamento(id: number, corpo: unknown, usuario: string) {
  const c = await carregar(id);
  if (!podeResolver(c.status)) throw new ErroCancelamento("Este cancelamento já foi resolvido ou descartado.", 409);
  const validado = validarResolucao(corpo, c, reaisParaCentavos);
  if (!validado.ok) throw new ErroCancelamento(validado.erro, 400);
  const d = validado.dados;

  return db.$transaction(async (tx) => {
    const r = await tx.cancelamentoConectCar.updateMany({
      where: { id, status: { in: ["PENDENTE", "EM_TRATAMENTO"] } },
      data: {
        status: "RESOLVIDO",
        responsavel: c.responsavel ?? usuario,
        assumidoEm: c.assumidoEm ?? new Date(),
        tratativa: d.tratativa,
        tratativaObservacao: d.observacao,
        protocolo: d.protocolo,
        valorDevolvidoCentavos: d.valorDevolvidoCentavos,
        resolvidoEm: new Date(),
        resolvidoPor: usuario,
      },
    });
    if (!r.count) throw new ErroCancelamento("O cancelamento mudou de situação. Atualize a página.", 409);
    const resumo = `${TRATATIVAS_CANCELAMENTO[d.tratativa]}${d.valorDevolvidoCentavos ? ` de ${money(d.valorDevolvidoCentavos)}` : ""}${d.protocolo ? ` (protocolo ${d.protocolo})` : ""}. ${d.observacao}`;
    await tx.cancelamentoEvento.create({ data: { cancelamentoId: id, usuario, acao: "RESOLVIDO", detalhe: resumo.slice(0, 1000) } });
    await tx.logRegua.create({
      data: { loteId: c.lote.id, etapa: c.lote.etapaRegua, acao: "CANCELAMENTO_CONECTCAR", canal: "Financeiro", resultado: "RESOLVIDO", detalhesResposta: `Cancelamento #${id} resolvido por ${usuario}: ${resumo}`.slice(0, 1000) },
    });
    return tx.cancelamentoConectCar.findUniqueOrThrow({ where: { id } });
  });
}

/** Registro feito por engano: sai da fila, com motivo, e libera as passagens para um registro correto. */
export async function descartarCancelamento(id: number, corpo: unknown, usuario: string) {
  const c = await carregar(id);
  if (!podeDescartar(c.status)) throw new ErroCancelamento("Só é possível descartar um cancelamento ainda não resolvido.", 409);
  const validado = validarDescarte(corpo);
  if (!validado.ok) throw new ErroCancelamento(validado.erro, 400);

  return db.$transaction(async (tx) => {
    const r = await tx.cancelamentoConectCar.updateMany({ where: { id, status: { in: ["PENDENTE", "EM_TRATAMENTO"] } }, data: { status: "DESCARTADO" } });
    if (!r.count) throw new ErroCancelamento("O cancelamento mudou de situação. Atualize a página.", 409);
    await tx.cancelamentoEvento.create({ data: { cancelamentoId: id, usuario, acao: "DESCARTADO", detalhe: validado.motivo } });
    await tx.logRegua.create({
      data: { loteId: c.lote.id, etapa: c.lote.etapaRegua, acao: "CANCELAMENTO_CONECTCAR", canal: "Financeiro", resultado: "DESCARTADO", detalhesResposta: `Cancelamento #${id} descartado por ${usuario}: ${validado.motivo}`.slice(0, 1000) },
    });
    return tx.cancelamentoConectCar.findUniqueOrThrow({ where: { id } });
  });
}
