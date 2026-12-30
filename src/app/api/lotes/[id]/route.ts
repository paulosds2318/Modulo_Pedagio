import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getServerSession, hasRole } from "@/lib/auth";
import { reguaExecutadaPeloCoral } from "@/lib/status-coral";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ id: string }> };
function parseId(raw: string) {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
export async function GET(_request: Request, context: RouteContext) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  const id = parseId((await context.params).id);
  if (!id) return NextResponse.json({ error: "ID de lote inválido." }, { status: 400 });

  try {
    const lot = await db.loteCobranca.findUnique({
      where: { id },
      include: {
        passagens: { orderBy: { dataHora: "asc" } },
        logs: { orderBy: { dataHora: "desc" } },
        links: { orderBy: { criadoEm: "desc" }, include: { passagens: { select: { passagemId: true } } } },
        cancelamentosConectcar: { orderBy: { criadoEm: "desc" }, include: { passagens: { select: { passagemId: true } } } },
      },
    });
    const isAdmin = hasRole(session, "admin");
    if (lot) Object.assign(lot, { reguaExecutor: reguaExecutadaPeloCoral() ? "coral" : "modulo" });
    return lot
      // Nome, CPF e telefone completos para todos os perfis (os analistas já os veem no Coral);
      // apenas o detalhe técnico das integrações fica restrito a administradores.
      ? NextResponse.json(isAdmin ? lot : {
          ...lot,
          logs: lot.logs.map((log) => ({ ...log, detalhesResposta: "Detalhes disponíveis apenas para administradores." })),
        })
      : NextResponse.json({ error: "Lote não encontrado." }, { status: 404 });
  } catch {
    return NextResponse.json({ error: "Banco de dados indisponível." }, { status: 503 });
  }
}
