import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { listarNotificacoes } from "@/lib/services/sino";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Notificações do sininho. `?desde=` é a data da última visita da pessoa; sem ela, nada vem marcado como novo. */
export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const bruto = new URL(request.url).searchParams.get("desde");
  const desde = bruto && !Number.isNaN(Date.parse(bruto)) ? new Date(bruto) : null;
  const resultado = await listarNotificacoes(desde);
  return NextResponse.json({ agora: new Date().toISOString(), ...resultado }, { headers: { "Cache-Control": "no-store" } });
}
