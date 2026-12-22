import { db } from "@/lib/db";

export type ChaveCursor = "passagens" | "pagamentos" | "cobrancas";

/** Marca (updatedSince) da última consulta bem-sucedida, ou null se ainda não houve. */
export async function lerCursor(chave: ChaveCursor): Promise<Date | null> {
  const c = await db.cursorCoral.findUnique({ where: { chave } });
  if (!c) return null;
  const d = new Date(c.valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Só avança: uma consulta atrasada nunca faz a marca voltar. */
export async function gravarCursor(chave: ChaveCursor, valor: Date) {
  const atual = await lerCursor(chave);
  if (atual && atual >= valor) return;
  await db.cursorCoral.upsert({ where: { chave }, create: { chave, valor: valor.toISOString() }, update: { valor: valor.toISOString() } });
}
