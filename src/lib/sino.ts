// Notificações do sininho: monta a lista a partir do que chegou ao módulo (passagens, lotes, régua e pagamentos). Função pura, sem banco.

export type TipoNotificacao = "passagem" | "lote" | "regua" | "pagamento" | "alerta";

export type Notificacao = {
  id: string;
  tipo: TipoNotificacao;
  titulo: string;
  texto: string;
  quando: string;
  href: string;
  novo: boolean;
  /** Pendência humana em aberto (lote inadimplente ou cancelamento da ConectCar sem resolução). Fica em destaque até ser tratada. */
  exigeAcao: boolean;
};

export type FontesSino = {
  passagens: { id: number; numeroContrato: string; valorCentavos: number; criadoEm: Date }[];
  lotes: { id: number; numeroContrato: string; quantidadePassagens: number; valorFinalCentavos: number; dataCriacao: Date }[];
  logs: { id: number; loteId: number; etapa: string; acao: string; resultado: string; detalhesResposta: string | null; dataHora: Date; numeroContrato: string }[];
  pagamentos: { id: number; numeroContrato: string; valorCentavos: number; formaPagamento: string | null; dataPagamento: Date }[];
  /** Lotes que ainda têm algo para o financeiro tratar. Os avisos de atenção desses lotes ficam como "exige ação". */
  lotesComPendencia?: number[];
};

/** Situações de um cancelamento da ConectCar que ainda pedem ação do financeiro (resolvido e descartado não pedem). */
export const STATUS_CANCELAMENTO_ABERTO = ["PENDENTE", "EM_TRATAMENTO"];

/** Cancelamentos da ConectCar são do financeiro: visualizador não recebe esses avisos (a tela é restrita). */
export function podeVerCancelamentos(role: string | null | undefined) {
  return role === "financeiro" || role === "admin" || role === "master";
}

/** Mantém só o registro mais recente de cada lote e ação (a lista já vem do mais recente para o mais antigo). */
export function unicosPorLoteEAcao<T extends { loteId: number; acao: string }>(logs: T[]): T[] {
  const vistos = new Set<string>();
  return logs.filter((l) => {
    const chave = `${l.loteId}:${l.acao}`;
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
}

const reais = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const etapaTexto = (etapa: string) => etapa.replace(/^D(\d+)$/, "D+$1");
const BUCKET_MS = 10 * 60 * 1000;

/** Só entram os registros da régua que dizem algo ao analista; o resto (templates aguardando configuração, tentativas ignoradas) é ruído. */
export function descreverLogRegua(log: { acao: string; resultado: string; etapa: string; detalhesResposta: string | null }): { tipo: TipoNotificacao; titulo: string } | null {
  const { acao, resultado } = log;
  const etapa = etapaTexto(log.etapa);
  if (acao === "CRIAR_PAY_BY_LINK" && resultado === "SUCESSO") return { tipo: "regua", titulo: `Régua ${etapa}: link de pagamento gerado` };
  if (acao === "GERAR_NOVO_LINK" && resultado === "SUCESSO") return { tipo: "regua", titulo: `Régua ${etapa}: novo link de pagamento gerado` };
  if (acao === "COBRAR_CARTAO" && resultado === "APROVADO") return { tipo: "regua", titulo: `Régua ${etapa}: débito no cartão aprovado` };
  if (acao === "COBRAR_CARTAO" && resultado === "RECUSADO") return { tipo: "regua", titulo: `Régua ${etapa}: débito no cartão recusado` };
  if (acao === "COBRAR_CARTAO" && resultado === "INCERTO") return { tipo: "alerta", titulo: `Régua ${etapa}: débito sem confirmação` };
  if (acao === "REGUA_CORAL" && resultado === "ATUALIZADO") return { tipo: "regua", titulo: `Régua atualizada no Coral (${etapa})` };
  if (acao === "ENCERRAR_REGUA" && resultado === "INADIMPLENTE") return { tipo: "alerta", titulo: "Régua encerrada sem pagamento (inadimplente)" };
  if (acao === "CANCELAMENTO_CONECTCAR" && resultado === "REGISTRADO") return { tipo: "alerta", titulo: "Cancelamento da ConectCar registrado" };
  if (acao === "PASSAGEM_CANCELADA" && resultado === "REGISTRADO") return { tipo: "alerta", titulo: "Passagem cancelada pelo provedor" };
  if (acao === "ERRO_PROCESSAMENTO" && resultado === "ALERTA") return { tipo: "alerta", titulo: `Régua ${etapa}: erro de processamento, conferir no Coral` };
  if (acao === "DADOS_CLIENTE_TELEFONE" && resultado === "ATUALIZADO") return { tipo: "alerta", titulo: "Telefone do cliente mudou no Coral" };
  if (acao === "DADOS_CLIENTE_EMAIL" && resultado === "ATUALIZADO") return { tipo: "alerta", titulo: "E-mail do cliente mudou no Coral" };
  if (acao === "DADOS_CLIENTE_NOME" && resultado === "ATUALIZADO") return { tipo: "alerta", titulo: "Nome do cliente mudou no Coral" };
  if (acao.startsWith("ALERTA_")) return { tipo: "alerta", titulo: "Alerta na cobrança" };
  if (resultado === "FALHA") return { tipo: "alerta", titulo: `Régua ${etapa}: falha na etapa` };
  return null;
}

export function montarNotificacoes(fontes: FontesSino, desde: Date | null, limite = 20, verCancelamentos = true): { itens: Notificacao[]; naoLidas: number; exigemAcao: number; contador: number } {
  const pendentes = new Set(fontes.lotesComPendencia ?? []);
  const bruto: (Omit<Notificacao, "novo" | "exigeAcao"> & { data: Date; exigeAcao?: boolean })[] = [];

  // Passagens que chegaram juntas (mesmo contrato, na mesma janela de 10 minutos) viram uma notificação só.
  const grupos = new Map<string, { contrato: string; quantidade: number; valor: number; ultima: Date }>();
  for (const p of fontes.passagens) {
    const chave = `${p.numeroContrato}:${Math.floor(p.criadoEm.getTime() / BUCKET_MS)}`;
    const g = grupos.get(chave) ?? { contrato: p.numeroContrato, quantidade: 0, valor: 0, ultima: p.criadoEm };
    g.quantidade += 1;
    g.valor += p.valorCentavos;
    if (p.criadoEm > g.ultima) g.ultima = p.criadoEm;
    grupos.set(chave, g);
  }
  for (const [chave, g] of grupos) {
    bruto.push({
      id: `p:${chave}`,
      tipo: "passagem",
      titulo: g.quantidade === 1 ? "Nova passagem recebida" : `${g.quantidade} novas passagens recebidas`,
      texto: `Contrato ${g.contrato} · ${reais(g.valor)}`,
      quando: g.ultima.toISOString(),
      href: "/compilacao",
      data: g.ultima,
    });
  }

  for (const l of fontes.lotes) {
    bruto.push({
      id: `l:${l.id}`,
      tipo: "lote",
      titulo: `Novo lote #${l.id} gerado`,
      texto: `Contrato ${l.numeroContrato} · ${l.quantidadePassagens} passagem(ns) · ${reais(l.valorFinalCentavos)}`,
      quando: l.dataCriacao.toISOString(),
      href: `/lotes/${l.id}`,
      data: l.dataCriacao,
    });
  }

  for (const g of fontes.logs) {
    if (!verCancelamentos && g.acao === "CANCELAMENTO_CONECTCAR") continue;
    const d = descreverLogRegua(g);
    if (!d) continue;
    bruto.push({ id: `r:${g.id}`, tipo: d.tipo, titulo: d.titulo, texto: `Lote #${g.loteId} · contrato ${g.numeroContrato}`, quando: g.dataHora.toISOString(), href: `/lotes/${g.loteId}`, data: g.dataHora, exigeAcao: d.tipo === "alerta" && pendentes.has(g.loteId) });
  }

  for (const p of fontes.pagamentos) {
    bruto.push({
      id: `g:${p.id}:${p.dataPagamento.getTime()}`,
      tipo: "pagamento",
      titulo: `Pagamento confirmado · lote #${p.id}`,
      texto: `Contrato ${p.numeroContrato} · ${reais(p.valorCentavos)}`,
      quando: p.dataPagamento.toISOString(),
      href: `/lotes/${p.id}`,
      data: p.dataPagamento,
    });
  }

  // O que exige ação vem primeiro (mesmo sendo mais antigo); depois, do mais recente para o mais antigo.
  bruto.sort((a, b) => Number(!!b.exigeAcao) - Number(!!a.exigeAcao) || b.data.getTime() - a.data.getTime());
  const todos: Notificacao[] = bruto.map(({ data, exigeAcao, ...resto }) => ({ ...resto, novo: desde ? data > desde : false, exigeAcao: !!exigeAcao }));
  const contados = todos.filter((i) => i.novo || i.exigeAcao).length;
  return {
    // A lista nunca mostra menos itens do que o contador anuncia: o que é novo ou exige ação vem sempre no começo.
    itens: todos.slice(0, Math.max(limite, Math.min(99, contados))),
    naoLidas: Math.min(99, todos.filter((i) => i.novo).length),
    exigemAcao: Math.min(99, todos.filter((i) => i.exigeAcao).length),
    contador: Math.min(99, contados),
  };
}
