import { db } from "@/lib/db";
import { lerPaginaPassagens, lerPassagemCoral, maiorAtualizadaEm, type PassagemCoral } from "@/lib/coral-rotas";
import { importarECompilarPassagens } from "@/lib/services/importar-passagens";
import { ROTAS_CORAL, chamarCoral, coralConfigurado } from "@/lib/services/coral-api";
import { resolverBaseCoral } from "@/lib/services/coral-pay-by-link";
import { gravarCursor, lerCursor } from "@/lib/services/cursor-coral";
import { registrarCancelamento } from "@/lib/services/cancelamento-conectcar";

const DAY = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 500;
const MAX_PAGES = 100;
const MAX_PERIOD_DAYS = 31;

/** URL da rota de passagens do Coral, ou null (sincronização desligada) quando faltam login e senha do Coral. */
export function tollDataUrl() {
  if (!coralConfigurado()) return null;
  try {
    return `${resolverBaseCoral()}${ROTAS_CORAL.passagens}`;
  } catch {
    return null;
  }
}

type Filtro = { updatedSince?: string; startDate?: string; endDate?: string };

/** Lê todas as páginas de GET /toll-passages: o Coral responde {data: {total, page, pageSize, data: [...]}}. */
export async function fetchCoralTollData(filtro: Filtro): Promise<unknown[]> {
  const todas: unknown[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { corpo } = await chamarCoral("GET", ROTAS_CORAL.passagens, { query: { ...filtro, page, pageSize: PAGE_SIZE } });
    const pagina = lerPaginaPassagens(corpo);
    if (!pagina) throw new Error("Resposta do Coral sem lista de passagens reconhecível.");
    todas.push(...pagina.itens);
    if (pagina.itens.length < PAGE_SIZE || (pagina.total !== null && todas.length >= pagina.total)) return todas;
  }
  throw new Error(`Consulta ao Coral excedeu ${MAX_PAGES} páginas; reduza o período.`);
}

/** Período padrão (últimos N dias) ou informado, sempre dentro do limite do Coral. */
export function resolverPeriodo(now: Date, inicio?: string, fim?: string) {
  if (!inicio && !fim) {
    const days = Math.min(Math.max(Number(process.env.CORAL_TOLL_DATA_LOOKBACK_DAYS) || 7, 1), MAX_PERIOD_DAYS);
    return { from: new Date(now.getTime() - days * DAY), to: now };
  }
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!inicio || !fim || !iso.test(inicio) || !iso.test(fim)) throw new Error("PERIODO: Informe startDate e endDate no formato AAAA-MM-DD.");
  const from = new Date(`${inicio}T00:00:00Z`);
  const to = new Date(`${fim}T00:00:00Z`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) throw new Error("PERIODO: Período inválido.");
  if ((to.getTime() - from.getTime()) / DAY > MAX_PERIOD_DAYS) throw new Error(`PERIODO: O período não pode passar de ${MAX_PERIOD_DAYS} dias.`);
  return { from, to };
}

export type OrigemSincronizacao = "CRON" | "MANUAL";

const diaBrasilia = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);

/**
 * Passagem cancelada ou estornada pelo provedor. Nunca é importada nem compilada se ainda não existe no módulo.
 * Se já existe, é marcada como cancelada; paga → vai para a fila do Financeiro (cancelamento de cobrança paga);
 * em cobrança aberta → registro no histórico do lote (o Coral cancela o link e ajusta a régua).
 */
export async function tratarPassagensCanceladas(canceladas: PassagemCoral[], now = new Date()) {
  const resumo = { canceladas: 0, ignoradas: 0, aoFinanceiro: 0, erros: [] as string[] };
  const porLotePago = new Map<number, { ids: number[]; ate: Date | null }>();

  for (const c of canceladas) {
    const p = await db.passagemPedagio.findUnique({ where: { idCoral: c.idCoral }, include: { lote: { select: { id: true, status: true, dataCriacao: true, etapaRegua: true } } } });
    if (!p || p.canceladaEm) { resumo.ignoradas++; continue; }
    await db.passagemPedagio.update({ where: { id: p.id }, data: { canceladaEm: c.canceladaEm ?? now } });
    resumo.canceladas++;
    if (!p.lote) continue;
    if (p.lote.status === "PAGO" || p.statusPagamento === "PAGA") {
      const g = porLotePago.get(p.lote.id) ?? { ids: [], ate: c.canceladaEm };
      g.ids.push(p.id);
      porLotePago.set(p.lote.id, g);
    } else {
      await db.logRegua.create({
        data: { loteId: p.lote.id, etapa: p.lote.etapaRegua, acao: "PASSAGEM_CANCELADA", canal: "Coral", resultado: "REGISTRADO", detalhesResposta: `A passagem #${p.id} (${c.idCoral}) foi cancelada pelo provedor. O Coral ajusta o link e a régua.`.slice(0, 1000) },
      });
    }
  }

  for (const [loteId, g] of porLotePago) {
    const lote = await db.loteCobranca.findUnique({ where: { id: loteId }, select: { dataCriacao: true } });
    if (!lote) continue;
    // A data do cancelamento precisa estar entre a emissão do lote e hoje.
    let dia = diaBrasilia(g.ate ?? now);
    if (dia < diaBrasilia(lote.dataCriacao)) dia = diaBrasilia(lote.dataCriacao);
    if (dia > diaBrasilia(now)) dia = diaBrasilia(now);
    try {
      await registrarCancelamento({
        loteId,
        origem: "CORAL",
        usuario: null,
        corpo: { motivo: "PASSAGEM_ANULADA", detalhe: "Passagem cancelada ou estornada pelo provedor e informada pelo Coral.", canceladoEm: dia, passagemIds: g.ids },
      });
      resumo.aoFinanceiro += g.ids.length;
    } catch (error) {
      resumo.erros.push(`Lote ${loteId}: ${error instanceof Error ? error.message : "falha ao registrar o cancelamento."}`);
    }
  }
  return resumo;
}

/**
 * Contato do cliente nos lotes do contrato. A rota de passagens traz o cadastro ATUAL do cliente (não o que valia na
 * data da locação), então cada consulta sobrescreve nome, telefone e e-mail com o que o Coral informa agora; um campo
 * que o Coral não informa nunca apaga o que já temos.
 */
export async function atualizarContatoDosLotes(passagens: PassagemCoral[]) {
  const porContrato = new Map<string, PassagemCoral>();
  for (const p of passagens) {
    const atual = porContrato.get(p.numeroContrato);
    if (!atual || (p.atualizadaEm?.getTime() ?? 0) >= (atual.atualizadaEm?.getTime() ?? 0)) porContrato.set(p.numeroContrato, p);
  }
  let atualizados = 0;
  for (const [numeroContrato, p] of porContrato) {
    const data = {
      ...(p.clienteNome ? { nomeCliente: p.clienteNome } : {}),
      ...(p.clienteEmail ? { emailCliente: p.clienteEmail } : {}),
      ...(p.telefoneCliente ? { telefoneContato: p.telefoneCliente, telefoneCliente: p.telefoneCliente } : {}),
    };
    if (!Object.keys(data).length) continue;
    const r = await db.loteCobranca.updateMany({ where: { numeroContrato, cpfCliente: p.cpfCliente }, data });
    atualizados += r.count;
  }
  return atualizados;
}

/**
 * Busca as passagens no Coral (GET /toll-passages) e importa/compila. Sem período, a consulta é incremental: usa a marca
 * (updatedSince) da última sincronização bem-sucedida e traz passagens novas e canceladas. Com período (AAAA-MM-DD, até
 * 31 dias) refaz aquele intervalo. O idCoral é usado sem alteração, então a mesma passagem não duplica.
 */
export async function sincronizarPassagensCoral(
  now = new Date(),
  periodo?: { startDate?: string; endDate?: string },
  origem: OrigemSincronizacao = "CRON"
) {
  // Período inválido é erro de quem pediu, não da integração: não entra no histórico de sincronizações.
  const manual = Boolean(periodo?.startDate || periodo?.endDate);
  const janela = manual ? resolverPeriodo(now, periodo?.startDate, periodo?.endDate) : null;
  const desde = manual ? null : (await lerCursor("passagens")) ?? resolverPeriodo(now).from;
  const periodoTexto = janela
    ? { startDate: janela.from.toISOString().slice(0, 10), endDate: janela.to.toISOString().slice(0, 10) }
    : { startDate: desde!.toISOString().slice(0, 10), endDate: now.toISOString().slice(0, 10) };
  const registro = await db.sincronizacaoCoral.create({
    data: { origem, status: "EM_ANDAMENTO", periodoInicio: periodoTexto.startDate, periodoFim: periodoTexto.endDate },
  });

  try {
    const itens = await fetchCoralTollData(janela ? periodoTexto : { updatedSince: desde!.toISOString() });
    const ativas: PassagemCoral[] = [];
    const canceladas: PassagemCoral[] = [];
    const rejeitadas: Array<{ indice: number; idCoral?: string; motivo: string }> = [];
    itens.forEach((item, indice) => {
      const leitura = lerPassagemCoral(item);
      if (!leitura.ok) { rejeitadas.push({ indice, idCoral: leitura.idCoral, motivo: leitura.motivo }); return; }
      (leitura.passagem.status === "CANCELADA" ? canceladas : ativas).push(leitura.passagem);
    });

    const maior = maiorAtualizadaEm([...ativas, ...canceladas]);

    // O banco recebe só os campos do contrato interno da passagem.
    const paraImportar = ativas.map((p) => ({
      idCoral: p.idCoral, numeroContrato: p.numeroContrato, cpfCliente: p.cpfCliente, telefoneCliente: p.telefoneCliente, placa: p.placa,
      tag: p.tag, praca: p.praca, rodovia: p.rodovia, dataHora: p.dataHora, valorCentavos: p.valorCentavos, lojaRetirada: p.lojaRetirada,
    }));
    const resultado = await importarECompilarPassagens(paraImportar);
    // Depois de compilar, para que os lotes novos também recebam o cadastro atual do cliente.
    await atualizarContatoDosLotes([...ativas, ...canceladas]);
    const cancelamentos = await tratarPassagensCanceladas(canceladas, now);
    // Só depois de tudo gravado a marca avança; se algo falhar, a próxima consulta repete o trecho.
    if (!janela && maior) await gravarCursor("passagens", maior);

    await db.sincronizacaoCoral.update({
      where: { id: registro.id },
      data: {
        status: "OK",
        finalizadoEm: new Date(),
        recebidas: itens.length,
        importadas: resultado.importadas,
        duplicadas: resultado.duplicadas,
        rejeitadas: rejeitadas.length,
        lotesCompilados: resultado.lotesCompilados,
      },
    });
    return {
      periodo: periodoTexto,
      recebidas: itens.length,
      ...resultado,
      rejeitadas: rejeitadas.length,
      exemplosRejeicao: rejeitadas.slice(0, 10),
      cancelamentos,
    };
  } catch (error) {
    const mensagem = error instanceof Error ? error.message.replace(/^CONFIG:\s*/, "") : "Falha desconhecida.";
    await db.sincronizacaoCoral
      .update({ where: { id: registro.id }, data: { status: "FALHA", finalizadoEm: new Date(), erro: mensagem.slice(0, 1000) } })
      .catch(() => undefined);
    throw error;
  }
}
