import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { lerMarcador, listarNotificacoes, marcarVisto } from "@/lib/services/sino";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Notificações do sino. O "lido" é guardado no banco, por usuário, e acompanha a pessoa em qualquer navegador. */
export async function GET() {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const agora = new Date();
  const vistoEm = await lerMarcador(session.user.id);
  const resultado = await listarNotificacoes(vistoEm, (session.user as { role?: string | null }).role);
  return NextResponse.json({ agora: agora.toISOString(), ...resultado }, { headers: { "Cache-Control": "no-store" } });
}

/** Marca como lido até o horário informado (o do servidor na última consulta exibida). */
export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const corpo = (await request.json().catch(() => null)) as { ate?: string } | null;
  const ate = corpo?.ate && !Number.isNaN(Date.parse(corpo.ate)) ? new Date(corpo.ate) : null;
  if (!ate) return NextResponse.json({ error: "Informe a data em `ate`." }, { status: 400 });
  await marcarVisto(session.user.id, ate);
  return NextResponse.json({ ok: true });
}
