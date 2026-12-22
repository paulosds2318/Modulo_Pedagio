import { gerarLinkPagamento } from "@/lib/services/links-pagamento";
import { db } from "@/lib/db";
import { notificarCliente } from "@/lib/services/notificacoes";
import { retryAt } from "@/lib/retry";
import { reguaExecutadaPeloCoral } from "@/lib/status-coral";

const MAX_ATTEMPTS = 10;
const LEASE_MS = 10 * 60_000;

/** Processa tarefas persistidas; pode ser chamado após a compilação e pelo cron. */
export async function processIntegrationOutbox(now = new Date(), loteId?: number) {
  const jobs = await db.integrationOutbox.findMany({
    where: {
      ...(loteId ? { loteId } : {}),
      OR: [
        { status: { in: ["PENDENTE", "AGUARDANDO_CONFIGURACAO"] }, proximaTentativaAt: { lte: now } },
        { status: "PROCESSANDO", processandoAte: { lt: now } },
      ],
    },
    orderBy: [{ loteId: "asc" }, { id: "asc" }],
    take: 100,
  });
  let completed = 0;

  for (const job of jobs) {
    const claimed = await db.integrationOutbox.updateMany({
      where: {
        id: job.id,
        OR: [
          { status: { in: ["PENDENTE", "AGUARDANDO_CONFIGURACAO"] }, proximaTentativaAt: { lte: now } },
          { status: "PROCESSANDO", processandoAte: { lt: now } },
        ],
      },
      data: { status: "PROCESSANDO", processandoAte: new Date(now.getTime() + LEASE_MS), tentativas: { increment: 1 } },
    });
    if (!claimed.count) continue;

    try {
      const lot = await db.loteCobranca.findUnique({ where: { id: job.loteId } });
      if (!lot || lot.status !== "EM_REGUA") {
        await db.integrationOutbox.update({ where: { id: job.id }, data: { status: "CANCELADO", processandoAte: null } });
        continue;
      }

      if (reguaExecutadaPeloCoral()) {
        // O Coral cria o link do D0 e envia a cobrança inicial; o link aparece aqui pela consulta de pagamentos.
        await db.logRegua.create({ data: { loteId: lot.id, etapa: "D0", acao: "COMUNICACAO_CORAL", canal: "Coral", resultado: "DELEGADO", detalhesResposta: job.tipo === "ADYEN_LINK_D0" ? "Link do D0 e cobrança inicial a cargo do Coral, que executa a régua." : "Cobrança inicial a cargo do Coral, que executa a régua." } });
      } else if (job.tipo === "ADYEN_LINK_D0") {
        if (!lot.adyenPaymentUrl) {
          if (!process.env.CORAL_PAY_BY_LINK_LOGIN || !process.env.CORAL_PAY_BY_LINK_PASSWORD) throw new Error("CONFIG: Credenciais do Coral Pay By Link ainda não estão configuradas.");
          await gerarLinkPagamento({ loteId: lot.id, origem: "REGUA", etapa: "D0", logAcao: "CRIAR_PAY_BY_LINK", detalhe: "Link de pagamento solicitado à API Coral/Foco." });
        }
      } else if (job.tipo === "WHATSAPP_D0") {
        // Template 1 (cobrança inicial) só depois que o link existe; sem link, a tarefa é repetida.
        if (!lot.adyenPaymentUrl) throw new Error("Link de pagamento ainda não gerado; a cobrança inicial será enviada depois.");
        await notificarCliente(lot, "COBRANCA_INICIAL", "D0");
      } else {
        throw new Error("Tipo de tarefa de integração desconhecido.");
      }

      await db.integrationOutbox.update({ where: { id: job.id }, data: { status: "CONCLUIDO", processandoAte: null, ultimoErro: null } });
      completed++;
    } catch (error) {
      const attempts = job.tentativas + 1;
      const message = error instanceof Error ? error.message.slice(0, 1000) : "Falha desconhecida na integração.";
      const waitingForConfig = message.startsWith("CONFIG:");
      await db.integrationOutbox.update({
        where: { id: job.id },
        data: {
          status: waitingForConfig ? "AGUARDANDO_CONFIGURACAO" : attempts >= MAX_ATTEMPTS ? "FALHOU" : "PENDENTE",
          processandoAte: null,
          tentativas: waitingForConfig ? job.tentativas : attempts,
          proximaTentativaAt: waitingForConfig ? new Date(now.getTime() + 24 * 60 * 60_000) : retryAt(attempts, now),
          ultimoErro: message.replace(/^CONFIG:\s*/, ""),
        },
      });
      await db.logRegua.create({ data: { loteId: job.loteId, etapa: "D0", acao: job.tipo, canal: job.tipo.startsWith("ADYEN") ? "Adyen" : "WhatsApp", resultado: waitingForConfig ? "AGUARDANDO_CONFIGURACAO" : attempts >= MAX_ATTEMPTS ? "FALHA_FINAL" : "FALHA_COM_RETENTATIVA", detalhesResposta: message.replace(/^CONFIG:\s*/, "") } });
    }
  }

  return { encontrados: jobs.length, concluidos: completed };
}
