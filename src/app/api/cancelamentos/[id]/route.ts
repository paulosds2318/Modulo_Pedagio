import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession, hasRole } from "@/lib/auth";
import { ErroCancelamento, assumirCancelamento, descartarCancelamento, resolverCancelamento } from "@/lib/services/cancelamento-conectcar";
import { registrarAuditoria } from "@/lib/services/auditoria";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ id: string }> };

const schema = z.object({ acao: z.enum(["ASSUMIR", "RESOLVER", "DESCARTAR"]) }).passthrough();

/**
 * Tratamento do cancelamento (financeiro e administradores):
 * ASSUMIR, RESOLVER { tratativa, observacao, valorDevolvido?, protocolo? } ou DESCARTAR { motivo } (só administradores).
 */
export async function POST(request: Request, context: RouteContext) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  if (!hasRole(session, "financeiro")) return NextResponse.json({ error: "Somente o financeiro e os administradores tratam cancelamentos da ConectCar." }, { status: 403 });

  const id = Number((await context.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "ID de cancelamento inválido." }, { status: 400 });
  const corpo = await request.json().catch(() => null);
  const parsed = schema.safeParse(corpo);
  if (!parsed.success) return NextResponse.json({ error: "Informe a ação: ASSUMIR, RESOLVER ou DESCARTAR." }, { status: 400 });
  const { acao } = parsed.data;
  if (acao === "DESCARTAR" && !hasRole(session, "admin")) {
    return NextResponse.json({ error: "Somente administradores descartam um registro." }, { status: 403 });
  }

  const usuario = session.user.email;
  try {
    const resultado =
      acao === "ASSUMIR" ? await assumirCancelamento(id, usuario) : acao === "RESOLVER" ? await resolverCancelamento(id, corpo, usuario) : await descartarCancelamento(id, corpo, usuario);
    await registrarAuditoria(session, request, `${acao}_CANCELAMENTO_CONECTCAR`, {
      entidade: "cancelamento",
      entidadeId: id,
      detalhes: { status: resultado.status, tratativa: resultado.tratativa, valorDevolvidoCentavos: resultado.valorDevolvidoCentavos },
    });
    return NextResponse.json(resultado);
  } catch (error) {
    if (error instanceof ErroCancelamento) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Não foi possível concluir a ação." }, { status: 503 });
  }
}
