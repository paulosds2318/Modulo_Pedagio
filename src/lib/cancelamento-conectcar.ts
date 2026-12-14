/**
 * Cancelamento pela ConectCar de uma cobrança que já estava paga: regras do registro e do tratamento do financeiro.
 * Sem dependências de servidor, para testar com `node --test`.
 */

/** Categorias do motivo. O texto exato informado pela ConectCar vai no campo de detalhe. */
export const MOTIVOS_CANCELAMENTO_CONECTCAR: Record<string, string> = {
  COBRANCA_INDEVIDA: "Cobrança indevida (passagem não é do cliente/contrato)",
  DUPLICIDADE: "Passagem cobrada em duplicidade",
  CONTESTACAO_ACEITA: "Contestação do cliente aceita",
  ERRO_LEITURA: "Erro de leitura da tag ou da placa",
  PASSAGEM_ANULADA: "Passagem anulada pela concessionária",
  OUTRO: "Outro motivo",
};

/** O que o financeiro fez com o dinheiro já recebido. */
export const TRATATIVAS_CANCELAMENTO: Record<string, string> = {
  ESTORNO_CLIENTE: "Estorno ao cliente",
  CREDITO_CLIENTE: "Crédito ao cliente",
  REEMITIR_COBRANCA: "Reemitir a cobrança",
  SEM_ACAO: "Sem devolução (cancelamento esclarecido)",
};

export const STATUS_CANCELAMENTO: Record<string, string> = {
  PENDENTE: "Aguardando o financeiro",
  EM_TRATAMENTO: "Em tratamento",
  RESOLVIDO: "Resolvido",
  DESCARTADO: "Descartado",
};

/** Situações que ainda ocupam as passagens: uma passagem só entra em um cancelamento em aberto ou resolvido. */
export const STATUS_ATIVOS = ["PENDENTE", "EM_TRATAMENTO", "RESOLVIDO"];

export const podeAssumir = (status: string) => status === "PENDENTE";
export const podeResolver = (status: string) => status === "PENDENTE" || status === "EM_TRATAMENTO";
export const podeDescartar = (status: string) => status === "PENDENTE" || status === "EM_TRATAMENTO";

export type PassagemCancelavel = {
  id: number;
  valorCentavos: number;
  statusPagamento: string;
  /** Já está em um cancelamento pendente, em tratamento ou resolvido. */
  emCancelamento: boolean;
};

export type RegistroValidado = {
  motivo: string;
  detalhe: string;
  canceladoEm: Date;
  passagemIds: number[];
  valorCentavos: number;
};

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const hojeBrasilia = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);

function texto(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Passagem paga: o lote todo está pago ou o link que a cobriu foi pago. */
export const passagemPaga = (loteStatus: string, passagem: { statusPagamento: string }) => loteStatus === "PAGO" || passagem.statusPagamento === "PAGA";

/**
 * Valida o registro do cancelamento. Só passagens pagas e que ainda não estão em outro cancelamento podem ser
 * escolhidas; sem lista, entram todas as que podem.
 */
export function validarRegistro(
  corpo: unknown,
  lote: { status: string; dataCriacao: Date },
  passagens: PassagemCancelavel[],
  now = new Date()
): { ok: true; dados: RegistroValidado } | { ok: false; erro: string } {
  const b = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const motivo = texto(b.motivo, 40);
  if (!(motivo in MOTIVOS_CANCELAMENTO_CONECTCAR)) return { ok: false, erro: "Escolha o motivo do cancelamento." };
  const detalhe = texto(b.detalhe, 1000);
  if (detalhe.length < 5) return { ok: false, erro: "Descreva o motivo informado pela ConectCar (mínimo de 5 caracteres)." };

  const dia = texto(b.canceladoEm, 10);
  if (!DIA.test(dia) || Number.isNaN(new Date(`${dia}T12:00:00-03:00`).getTime())) return { ok: false, erro: "Informe a data do cancelamento (AAAA-MM-DD)." };
  if (dia > hojeBrasilia(now)) return { ok: false, erro: "A data do cancelamento não pode ser no futuro." };
  if (dia < hojeBrasilia(lote.dataCriacao)) return { ok: false, erro: "A data do cancelamento não pode ser anterior à emissão do lote." };

  const pagas = passagens.filter((p) => passagemPaga(lote.status, p));
  if (!pagas.length) return { ok: false, erro: "Este lote não tem passagem paga. O cancelamento da ConectCar só se registra sobre cobrança já paga." };

  const pedidas = Array.isArray(b.passagemIds) ? [...new Set(b.passagemIds)] : null;
  let escolhidas: PassagemCancelavel[];
  if (pedidas && pedidas.length) {
    escolhidas = [];
    for (const id of pedidas) {
      if (typeof id !== "number" || !Number.isInteger(id)) return { ok: false, erro: "Lista de passagens inválida." };
      const passagem = passagens.find((p) => p.id === id);
      if (!passagem) return { ok: false, erro: `A passagem ${id} não pertence a este lote.` };
      if (!passagemPaga(lote.status, passagem)) return { ok: false, erro: `A passagem ${id} não está paga.` };
      if (passagem.emCancelamento) return { ok: false, erro: `A passagem ${id} já tem um cancelamento registrado.` };
      escolhidas.push(passagem);
    }
  } else {
    escolhidas = pagas.filter((p) => !p.emCancelamento);
    if (!escolhidas.length) return { ok: false, erro: "Todas as passagens pagas deste lote já têm cancelamento registrado." };
  }

  return {
    ok: true,
    dados: {
      motivo,
      detalhe,
      canceladoEm: new Date(`${dia}T12:00:00-03:00`),
      passagemIds: escolhidas.map((p) => p.id).sort((x, y) => x - y),
      valorCentavos: escolhidas.reduce((soma, p) => soma + p.valorCentavos, 0),
    },
  };
}

export type ResolucaoValidada = {
  tratativa: string;
  observacao: string;
  protocolo: string | null;
  valorDevolvidoCentavos: number | null;
};

/** Estorno e crédito exigem o valor devolvido (até o valor cancelado); nas demais tratativas o valor é ignorado. */
export function validarResolucao(
  corpo: unknown,
  cancelamento: { valorCentavos: number },
  reaisParaCentavos: (texto: string) => number | null
): { ok: true; dados: ResolucaoValidada } | { ok: false; erro: string } {
  const b = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const tratativa = texto(b.tratativa, 40);
  if (!(tratativa in TRATATIVAS_CANCELAMENTO)) return { ok: false, erro: "Escolha o que foi feito (tratativa)." };
  const observacao = texto(b.observacao, 1000);
  if (observacao.length < 5) return { ok: false, erro: "Descreva a tratativa (mínimo de 5 caracteres)." };
  const protocolo = texto(b.protocolo, 100) || null;

  let valorDevolvidoCentavos: number | null = null;
  if (tratativa === "ESTORNO_CLIENTE" || tratativa === "CREDITO_CLIENTE") {
    const centavos = typeof b.valorDevolvidoCentavos === "number" ? b.valorDevolvidoCentavos : typeof b.valorDevolvido === "string" ? reaisParaCentavos(b.valorDevolvido) : null;
    if (centavos === null || !Number.isInteger(centavos) || centavos <= 0) return { ok: false, erro: "Informe o valor devolvido ao cliente." };
    if (centavos > cancelamento.valorCentavos) return { ok: false, erro: "O valor devolvido não pode ser maior que o valor cancelado." };
    valorDevolvidoCentavos = centavos;
  }
  return { ok: true, dados: { tratativa, observacao, protocolo, valorDevolvidoCentavos } };
}

/** Motivo do descarte (registro feito por engano). */
export function validarDescarte(corpo: unknown): { ok: true; motivo: string } | { ok: false; erro: string } {
  const b = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const motivo = texto(b.motivo, 1000);
  return motivo.length >= 5 ? { ok: true, motivo } : { ok: false, erro: "Informe por que o registro está sendo descartado (mínimo de 5 caracteres)." };
}
