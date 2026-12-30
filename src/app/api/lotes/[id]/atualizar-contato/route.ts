import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getServerSession } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/services/auditoria";
import { renovarContatosDosLotes, tollDataUrl } from "@/lib/services/coral-toll-data";
import { STATUS_LOTE_COBRAVEL } from "@/lib/links-pagamento";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ id: string }> };

/**
 * Relê no Coral o cadastro atual do cliente deste lote (nome, telefone e e-mail) e atualiza o lote.
 * O mesmo que a rotina diária faz para todos os lotes em aberto, sob demanda para um.
 */
export async function POST(request: Request, context: RouteContext) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });

  const id = Number((await context.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "ID de lote inválido." }, { status: 400 });
  if (!tollDataUrl()) return NextResponse.json({ error: "A consulta ao Coral ainda não foi configurada (CORAL_PAY_BY_LINK_LOGIN e CORAL_PAY_BY_LINK_PASSWORD)." }, { status: 409 });

  try {
    const lote = await db.loteCobranca.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!lote) return NextResponse.json({ error: "Lote não encontrado." }, { status: 404 });
    if (!STATUS_LOTE_COBRAVEL.includes(lote.status)) {
      return NextResponse.json({ error: "Só lotes em aberto têm o contato do cliente atualizado." }, { status: 409 });
    }
    const resumo = await renovarContatosDosLotes({ loteId: id });
    await registrarAuditoria(session, request, "ATUALIZAR_CONTATO_CLIENTE", { entidade: "lote", entidadeId: id, detalhes: { ...resumo } });
    return NextResponse.json(resumo);
  } catch (error) {
    const mensagem = error instanceof Error ? error.message.replace(/^CONFIG:\s*/, "") : "Falha na consulta.";
    return NextResponse.json({ error: `Não foi possível consultar o Coral agora: ${mensagem}` }, { status: 502 });
  }
}
