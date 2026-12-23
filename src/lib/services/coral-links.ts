import { ROTAS_CORAL, chamarCoral } from "@/lib/services/coral-api";
import { verificarAmbienteDoLink } from "@/lib/services/coral-pay-by-link";
import { lerResultadosCriacao, type LinkCriado } from "@/lib/coral-rotas";

/** Erro de item na criação do link, com o código do Coral (ex.: passage.notEligible). */
export class ErroLinkCoral extends Error {
  codigo: string;
  constructor(mensagem: string, codigo: string) {
    super(mensagem);
    this.codigo = codigo;
  }
}

const idNumerico = (id: string) => (/^\d+$/.test(id) ? Number(id) : id);

/**
 * Cria o link de pagamento de passagens de um mesmo contrato (POST /toll/links). O Coral calcula e soma a taxa
 * administrativa: o valor cobrado é o amountCents devolvido. Repetir a mesma idempotencyKey devolve o link já criado.
 */
export async function criarLinkTollCoral(input: {
  idempotencyKey: string;
  externalReference: string;
  /** idCoral das passagens (todas do mesmo contrato). */
  passageIds: string[];
  validadeHoras: number;
}): Promise<LinkCriado> {
  const expiresInHours = Math.min(Math.max(Math.round(input.validadeHoras) || 48, 1), 168);
  const { corpo } = await chamarCoral("POST", ROTAS_CORAL.links, {
    aceitar: [422],
    timeoutMs: 30_000,
    body: {
      expiresInHours,
      items: [{ idempotencyKey: input.idempotencyKey, externalReference: input.externalReference, passageIds: input.passageIds.map(idNumerico) }],
    },
  });
  const [resultado] = lerResultadosCriacao(corpo);
  if (!resultado) throw new Error("O Coral não devolveu resultado para o link solicitado.");
  if (!resultado.sucesso) throw new ErroLinkCoral(resultado.mensagem, resultado.codigo);
  const link = resultado.links[0];
  // Fora de produção só vale link de teste (checkout de homologação do Coral ou test.adyen.link).
  const erroAmbiente = verificarAmbienteDoLink(link.url);
  if (erroAmbiente) throw new Error(erroAmbiente);
  return link;
}
