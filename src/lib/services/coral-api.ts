import { definirTokenCoral, limparTokenCoral, loginToCoral, resolverBaseCoral } from "@/lib/services/coral-pay-by-link";
import { descreverErroCoral } from "@/lib/coral-rotas";

/** Rotas de pedágio do Coral (guia DUO-1831). A base é a mesma do login: só homologação fora de ADYEN_ENVIRONMENT=live. */
export const ROTAS_CORAL = {
  passagens: "/api/fleet/management/tag/toll-passages",
  links: "/api/adyen-pay-by-link/toll/links",
  pagamentos: "/api/adyen-pay-by-link/toll/payments",
  cobrancas: "/api/adyen-pay-by-link/toll/collections",
} as const;

export class ErroCoral extends Error {
  status: number;
  constructor(mensagem: string, status: number) {
    super(mensagem);
    this.status = status;
  }
}

/** A integração só liga quando há login e senha do Coral (CORAL_PAY_BY_LINK_LOGIN/PASSWORD). */
export function coralConfigurado(): boolean {
  return Boolean(process.env.CORAL_PAY_BY_LINK_LOGIN?.trim() && process.env.CORAL_PAY_BY_LINK_PASSWORD);
}

type Opcoes = {
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  /** Status HTTP que devolvem corpo útil em vez de erro (ex.: 422 na criação de links, com o error de cada item). */
  aceitar?: number[];
  timeoutMs?: number;
};

/**
 * Chamada autenticada ao Coral. Renova o login uma vez em caso de 401 e adota o token novo quando a resposta traz um
 * campo token ao lado de data. Devolve o corpo (sempre {data: ...}); falhas viram ErroCoral com texto para o usuário.
 */
export async function chamarCoral(metodo: "GET" | "POST", rota: string, opcoes: Opcoes = {}): Promise<{ status: number; corpo: unknown }> {
  const url = new URL(`${resolverBaseCoral()}${rota}`);
  for (const [k, v] of Object.entries(opcoes.query ?? {})) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));

  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const token = await loginToCoral(tentativa > 0);
    const resposta = await fetch(url, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(opcoes.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(opcoes.body !== undefined ? { body: JSON.stringify(opcoes.body) } : {}),
      cache: "no-store",
      signal: AbortSignal.timeout(opcoes.timeoutMs ?? 30_000),
    });
    if (resposta.status === 401 && tentativa === 0) {
      limparTokenCoral();
      continue;
    }
    const corpo: unknown = await resposta.json().catch(() => null);
    const novo = corpo && typeof corpo === "object" ? (corpo as { token?: unknown }).token : undefined;
    if (typeof novo === "string" && novo) definirTokenCoral(novo);
    if (!resposta.ok && !opcoes.aceitar?.includes(resposta.status)) throw new ErroCoral(descreverErroCoral(resposta.status, corpo), resposta.status);
    return { status: resposta.status, corpo };
  }
  throw new ErroCoral(descreverErroCoral(401, null), 401);
}
