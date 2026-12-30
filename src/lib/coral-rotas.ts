/**
 * Leitura das respostas das rotas de pedágio do Coral (guia "Integração Coral × Módulo de Pedágios", DUO-1831):
 * passagens, criação de links, pagamentos e régua de cobrança. Sem dependências de servidor, para testar com `node --test`.
 * Tudo vem dentro de { data: ... }; valores em centavos; datas em UTC.
 */
import { z } from "zod";
import { etapaInterna, type ReguaCoral } from "./status-coral.ts";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function texto(v: unknown): string | null {
  if (typeof v === "string" && v.trim()) return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
}

function inteiro(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) ? v : null;
}

function data(v: unknown): Date | null {
  const t = texto(v);
  if (!t) return null;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ── Erros ────────────────────────────────────────────────────────────────────

/** Texto de erro para o usuário. Cobre {data:{message}} (token ausente) e {data:{errorList:[{msg}]}} (filtro inválido). */
export function descreverErroCoral(status: number, corpo: unknown): string {
  const d = obj(obj(corpo).data);
  const mensagens = lista(d.errorList).map((e) => texto(obj(e).msg)).filter((m): m is string => Boolean(m));
  const detalhe = mensagens.length ? mensagens.join("; ") : texto(d.message);
  const base =
    status === 400 ? "Coral recusou os dados enviados"
    : status === 401 ? "Coral recusou a autenticação"
    : status === 403 ? "Coral recusou o login para este tipo de conta"
    : status === 404 ? "Rota não encontrada no Coral (a versão pode não estar publicada neste ambiente)"
    : status === 406 ? "O usuário da integração não tem permissão para esta rota no Coral (peça TOLL_PASSAGE_INTEGRATION ao time do Coral)"
    : status >= 500 ? "Coral indisponível ou com erro interno; tente de novo em alguns minutos"
    : `Coral respondeu HTTP ${status}`;
  return `${base} (HTTP ${status})${detalhe ? `: ${detalhe}` : "."}`;
}

// ── Passagens ────────────────────────────────────────────────────────────────

const clienteSchema = z.object({
  nome: z.string().nullish(),
  cpf: z.string().nullish(),
  email: z.string().nullish(),
  telefone1: z.string().nullish(),
  telefone2: z.string().nullish(),
  aceiteWhatsapp: z.boolean().nullish(),
  documentoInternacional: z.boolean().nullish(),
});

const passagemCoralSchema = z.object({
  idCoral: z.string().trim().min(1).max(100),
  provedor: z.string().nullish(),
  status: z.enum(["ATIVA", "CANCELADA"]),
  numeroContrato: z.string().trim().min(1).max(50),
  contratoEncerradoEm: z.string().nullish(),
  lojaRetirada: z.string().trim().min(1).max(100),
  momento: z.string().nullish(),
  placa: z.string().trim().min(1).max(10),
  tag: z.string().trim().min(1).max(50),
  praca: z.string().trim().min(1).max(100),
  rodovia: z.string().trim().min(1).max(100),
  dataHora: z.string().trim().min(1),
  valorCentavos: z.number().int("valorCentavos deve ser inteiro em centavos.").nonnegative(),
  recebidaEm: z.string().nullish(),
  canceladaEm: z.string().nullish(),
  atualizadaEm: z.string().nullish(),
  cliente: clienteSchema,
});

/** Passagem no formato interno do módulo (mesmo contrato de POST /api/passagens), mais o que só a rota nova informa. */
export type PassagemCoral = {
  idCoral: string;
  numeroContrato: string;
  cpfCliente: string;
  telefoneCliente: string | null;
  /** Dados atuais do cadastro do cliente (a rota reflete o cadastro de hoje, não o da data da locação). */
  clienteNome: string | null;
  clienteEmail: string | null;
  placa: string;
  tag: string;
  praca: string;
  rodovia: string;
  dataHora: Date;
  valorCentavos: number;
  lojaRetirada: string;
  status: "ATIVA" | "CANCELADA";
  canceladaEm: Date | null;
  atualizadaEm: Date | null;
  momento: string | null;
};

export type LeituraPassagem = { ok: true; passagem: PassagemCoral } | { ok: false; idCoral?: string; motivo: string };

export function lerPassagemCoral(bruto: unknown): LeituraPassagem {
  const idCoral = texto(obj(bruto).idCoral) ?? undefined;
  const r = passagemCoralSchema.safeParse(bruto);
  if (!r.success) {
    const i = r.error.issues[0];
    return { ok: false, idCoral, motivo: `${i?.path.join(".") || "registro"}: ${i?.message ?? "inválido"}` };
  }
  const p = r.data;
  const cpf = (p.cliente.cpf ?? "").replace(/\D/g, "");
  if (!/^\d{11}$/.test(cpf)) {
    return { ok: false, idCoral, motivo: p.cliente.documentoInternacional ? "cliente.cpf: documento internacional, sem CPF de 11 dígitos." : "cliente.cpf: CPF deve conter 11 dígitos." };
  }
  const dataHora = data(p.dataHora);
  if (!dataHora) return { ok: false, idCoral, motivo: "dataHora: inválida." };
  return {
    ok: true,
    passagem: {
      idCoral: p.idCoral,
      numeroContrato: p.numeroContrato,
      cpfCliente: cpf,
      telefoneCliente: (p.cliente.telefone1 || p.cliente.telefone2 || null)?.slice(0, 30) ?? null,
      clienteNome: p.cliente.nome?.trim().slice(0, 200) || null,
      clienteEmail: p.cliente.email?.trim().slice(0, 200) || null,
      placa: p.placa,
      tag: p.tag,
      praca: p.praca,
      rodovia: p.rodovia,
      dataHora,
      valorCentavos: p.valorCentavos,
      lojaRetirada: p.lojaRetirada,
      status: p.status,
      canceladaEm: data(p.canceladaEm),
      atualizadaEm: data(p.atualizadaEm),
      momento: p.momento ?? null,
    },
  };
}

/** Página de passagens: a lista fica em data.data (o primeiro data é o envelope do Coral). */
export function lerPaginaPassagens(corpo: unknown): { itens: unknown[]; total: number | null } | null {
  const d = obj(obj(corpo).data);
  if (!Array.isArray(d.data)) return null;
  return { itens: d.data, total: inteiro(d.total) };
}

/** Maior atualizadaEm entre as passagens: é a marca (updatedSince) da próxima consulta. */
export function maiorAtualizadaEm(passagens: Array<{ atualizadaEm: Date | null }>): Date | null {
  let maior: Date | null = null;
  for (const p of passagens) if (p.atualizadaEm && (!maior || p.atualizadaEm > maior)) maior = p.atualizadaEm;
  return maior;
}

// ── Criação de links ─────────────────────────────────────────────────────────

export type LinkCriado = {
  linkId: number;
  paymentLinkId: string | null;
  url: string;
  expiresAt: Date | null;
  rentAgreementNumber: string | null;
  externalReference: string | null;
  passagensCentavos: number;
  taxaPercentual: number | null;
  taxaCentavos: number;
  valorCentavos: number;
  passageIds: string[];
};

export type ResultadoCriacao =
  | { index: number; idempotencyKey: string | null; sucesso: true; links: LinkCriado[] }
  | { index: number; idempotencyKey: string | null; sucesso: false; codigo: string; mensagem: string; passageIds: string[] };

const MENSAGENS_LINK: Record<string, string> = {
  "passage.notFound": "O Coral não encontrou as passagens informadas.",
  "passage.multipleContracts": "As passagens são de contratos diferentes.",
  "passage.notEligible": "Alguma passagem não pode ser cobrada: está cancelada, já paga, em outro link válido (inclusive o da régua do Coral) ou em débito no cartão.",
  "passage.empty": "Não há passagem a cobrar.",
  "passage.zeroAmount": "As passagens não têm valor.",
  "contract.notFound": "Contrato não encontrado no Coral.",
  "contract.notClosed": "O contrato ainda não foi encerrado no Coral.",
  "customer.noContracts": "O CPF não tem contrato encerrado com passagens recebidas depois do encerramento.",
  "customer.incomplete": "Falta nome, documento ou e-mail no cadastro do cliente no Coral.",
  "adyen.error": "O provedor de pagamento recusou ou falhou; tente de novo.",
  "duoCheckout.error": "O provedor de pagamento recusou ou falhou; tente de novo.",
  "adyen.settings": "Falta configuração do pagamento no Coral; avise o time do Coral.",
  "duoCheckout.settings": "Falta configuração do pagamento no Coral; avise o time do Coral.",
  "internal.error": "Erro inesperado no Coral; tente de novo.",
};

export const mensagemErroLink = (codigo: string, original?: string | null) =>
  MENSAGENS_LINK[codigo] ?? (original ? `${codigo}: ${original}` : `Erro do Coral (${codigo}).`);

function lerLink(bruto: unknown): LinkCriado | null {
  const l = obj(bruto);
  const url = texto(l.url);
  const linkId = inteiro(l.linkId);
  const valor = inteiro(l.amountCents);
  if (!url || linkId === null || valor === null) return null;
  return {
    linkId,
    paymentLinkId: texto(l.paymentLinkId),
    url,
    expiresAt: data(l.expiresAt),
    rentAgreementNumber: texto(l.rentAgreementNumber),
    externalReference: texto(l.externalReference),
    passagensCentavos: inteiro(l.passagesCents) ?? 0,
    taxaPercentual: typeof l.feePercentage === "number" ? l.feePercentage : null,
    taxaCentavos: inteiro(l.feeCents) ?? 0,
    valorCentavos: valor,
    passageIds: lista(l.passageIds).map(texto).filter((x): x is string => Boolean(x)),
  };
}

/** Resposta de POST /toll/links (200 ou 422): cada item é independente, então confira o success de cada um. */
export function lerResultadosCriacao(corpo: unknown): ResultadoCriacao[] {
  return lista(obj(obj(corpo).data).results).map((bruto, i) => {
    const r = obj(bruto);
    const index = inteiro(r.index) ?? i;
    const idempotencyKey = texto(r.idempotencyKey);
    if (r.success === true) {
      const links = lista(r.links).map(lerLink).filter((x): x is LinkCriado => x !== null);
      if (links.length) return { index, idempotencyKey, sucesso: true as const, links };
      return { index, idempotencyKey, sucesso: false as const, codigo: "resposta.invalida", mensagem: "O Coral não devolveu o link criado.", passageIds: [] };
    }
    const erro = obj(r.error);
    const codigo = texto(erro.code) ?? "erro.desconhecido";
    return {
      index,
      idempotencyKey,
      sucesso: false as const,
      codigo,
      mensagem: mensagemErroLink(codigo, texto(erro.message)),
      passageIds: lista(obj(erro.details).passageIds).map(texto).filter((x): x is string => Boolean(x)),
    };
  });
}

// ── Pagamentos ───────────────────────────────────────────────────────────────

export type StatusLinkCoral = "PENDING" | "PAID" | "REFUSED" | "EXPIRED";

export type PagamentoCoral = {
  linkId: number;
  referencia: string | null;
  contrato: string | null;
  externalReference: string | null;
  idempotencyKey: string | null;
  origem: "MODULE" | "SCHEDULE" | string | null;
  status: StatusLinkCoral;
  passagensCentavos: number;
  taxaCentavos: number;
  valorCentavos: number;
  /** Parcela de acordo: o módulo não trata acordos, esses itens são só contados. */
  acordo: boolean;
  paymentLinkId: string | null;
  url: string | null;
  criadoEm: Date | null;
  expiraEm: Date | null;
  atualizadoEm: Date | null;
  pagamento: { pagoEm: Date | null; forma: string | null; parcelas: number | null; psp: string | null } | null;
  passagens: Array<{ passageId: string; valorCentavos: number }>;
};

const STATUS_LINK = new Set<string>(["PENDING", "PAID", "REFUSED", "EXPIRED"]);

export function lerPagamentos(corpo: unknown): { itens: PagamentoCoral[]; total: number | null } | null {
  const d = obj(obj(corpo).data);
  if (!Array.isArray(d.items)) return null;
  const itens: PagamentoCoral[] = [];
  for (const bruto of d.items) {
    const i = obj(bruto);
    const linkId = inteiro(i.linkId);
    const status = texto(i.status)?.toUpperCase();
    const valor = inteiro(i.amountCents);
    if (linkId === null || !status || !STATUS_LINK.has(status) || valor === null) continue;
    const pg = obj(i.payment);
    itens.push({
      linkId,
      referencia: texto(i.reference),
      contrato: texto(i.rentAgreementNumber),
      externalReference: texto(i.externalReference),
      idempotencyKey: texto(i.idempotencyKey),
      origem: texto(i.requestedBy),
      status: status as StatusLinkCoral,
      passagensCentavos: inteiro(i.passagesCents) ?? 0,
      taxaCentavos: inteiro(i.feeCents) ?? 0,
      valorCentavos: valor,
      acordo: i.agreement !== null && i.agreement !== undefined,
      paymentLinkId: texto(i.paymentLinkId),
      url: texto(i.url),
      criadoEm: data(i.createdAt),
      expiraEm: data(i.expiresAt),
      atualizadoEm: data(i.updatedAt),
      pagamento: Object.keys(pg).length ? { pagoEm: data(pg.paidAt), forma: texto(pg.method), parcelas: inteiro(pg.installments), psp: texto(pg.pspReference) } : null,
      passagens: lista(i.passages).flatMap((p) => {
        const o = obj(p);
        const id = texto(o.passageId);
        const v = inteiro(o.amountCents);
        return id && v !== null ? [{ passageId: id, valorCentavos: v }] : [];
      }),
    });
  }
  return { itens, total: inteiro(d.total) };
}

// ── Régua de cobrança ────────────────────────────────────────────────────────

export type StatusCobrancaCoral = "ACTIVE" | "PAID" | "CANCELED" | "MANUAL";

export type CobrancaCoral = {
  collectionId: number;
  contrato: string | null;
  status: StatusCobrancaCoral;
  etapa: string | null;
  abertoCentavos: number;
  atualizadoEm: Date | null;
  erro: string | null;
  passageIds: string[];
  /** Situação no formato que o módulo já exibe no detalhe do lote. */
  regua: ReguaCoral;
};

const STATUS_COBRANCA = new Set<string>(["ACTIVE", "PAID", "CANCELED", "MANUAL"]);

export function lerCobrancas(corpo: unknown): { itens: CobrancaCoral[]; total: number | null } | null {
  const d = obj(obj(corpo).data);
  if (!Array.isArray(d.items)) return null;
  const itens: CobrancaCoral[] = [];
  for (const bruto of d.items) {
    const c = obj(bruto);
    const collectionId = inteiro(c.collectionId);
    const status = texto(c.status)?.toUpperCase();
    if (collectionId === null || !status || !STATUS_COBRANCA.has(status)) continue;
    const etapa = texto(c.stage);
    const comunicacoes = lista(c.messages).map((m) => {
      const o = obj(m);
      return { etapa: texto(o.stage), template: null, canal: texto(o.channel), enviadoEm: data(o.updatedAt ?? o.createdAt)?.toISOString() ?? null, entrega: texto(o.status) };
    });
    const debitos = lista(c.debits).map(obj);
    const ultimo = debitos[debitos.length - 1];
    itens.push({
      collectionId,
      contrato: texto(c.rentAgreementNumber),
      status: status as StatusCobrancaCoral,
      etapa,
      abertoCentavos: inteiro(c.openPassagesCents) ?? 0,
      atualizadoEm: data(c.updatedAt),
      erro: texto(c.lastError),
      passageIds: lista(c.passages).map((p) => texto(obj(p).passageId)).filter((x): x is string => Boolean(x)),
      regua: {
        etapa: etapaInterna(etapa),
        etapaTexto: etapa,
        proximaEtapa: null,
        proximaEm: null,
        // MANUAL = passou por todas as etapas sem pagamento: vira tratamento manual do Financeiro (inadimplente no módulo).
        encerradaMotivo: status === "MANUAL" ? "EXTRAJUDICIAL" : status === "PAID" ? "PAGO" : status === "CANCELED" ? "CANCELADO" : null,
        comunicacoes,
        debito: ultimo ? { resultado: texto(ultimo.status), em: data(ultimo.updatedAt ?? ultimo.createdAt)?.toISOString() ?? null } : null,
      },
    });
  }
  return { itens, total: inteiro(d.total) };
}
