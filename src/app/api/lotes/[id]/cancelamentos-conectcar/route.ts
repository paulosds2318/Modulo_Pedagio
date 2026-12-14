import { NextResponse } from "next/server";
import { getServerSession, hasRole } from "@/lib/auth";
import { ErroCancelamento, registrarCancelamento } from "@/lib/services/cancelamento-conectcar";
import { registrarAuditoria } from "@/lib/services/auditoria";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ id: string }> };

/**
 * Registra o cancelamento, pela ConectCar, de uma cobrança já paga (financeiro e administradores).
 * Corpo: { motivo, detalhe, canceladoEm: "AAAA-MM-DD", passagemIds?: number[] } (sem passagemIds, todas as pagas).
 */
export async function POST(request: Request, context: RouteContext) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  if (!hasRole(session, "financeiro")) return NextResponse.json({ error: "Somente o financeiro e os administradores registram cancelamentos da ConectCar." }, { status: 403 });

  const loteId = Number((await context.params).id);
  if (!Number.isSafeInteger(loteId) || loteId <= 0) return NextResponse.json({ error: "ID de lote inválido." }, { status: 400 });
  const corpo = await request.json().catch(() => null);
  if (!corpo) return NextResponse.json({ error: "Corpo da requisição inválido." }, { status: 400 });

  try {
    const criado = await registrarCancelamento({ loteId, corpo, usuario: session.user.email });
    await registrarAuditoria(session, request, "REGISTRAR_CANCELAMENTO_CONECTCAR", {
      entidade: "cancelamento",
      entidadeId: criado.id,
      detalhes: { loteId, valorCentavos: criado.valorCentavos, motivo: criado.motivo },
    });
    return NextResponse.json(criado, { status: 201 });
  } catch (error) {
    if (error instanceof ErroCancelamento) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Não foi possível registrar o cancelamento." }, { status: 503 });
  }
}
