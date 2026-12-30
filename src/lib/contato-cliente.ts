/** Comparação do contato do cliente no lote com o cadastro atual informado pelo Coral. Sem banco, para testar com `node --test`. */

export type ContatoDoLote = { nomeCliente: string | null; emailCliente: string | null; telefoneContato: string | null };
export type ContatoAtualCoral = { nome: string | null; email: string | null; telefone: string | null };
export type CampoContato = "NOME" | "TELEFONE" | "EMAIL";
export type AlteracaoContato = { campo: CampoContato; de: string; para: string };

export const ROTULO_CAMPO_CONTATO: Record<CampoContato, string> = { NOME: "Nome", TELEFONE: "Telefone", EMAIL: "E-mail" };

const limpo = (s: string | null | undefined) => (s ?? "").trim().replace(/\s+/g, " ");
const digitos = (s: string) => s.replace(/\D/g, "");

/**
 * O que gravar no lote e o que mudou de verdade. Campo que o Coral não informa nunca apaga o dado que já temos.
 * Preencher um campo que estava vazio não é "alteração": só vira aviso quando havia um valor diferente.
 */
export function compararContato(atual: ContatoDoLote, novo: ContatoAtualCoral) {
  const dados: { nomeCliente?: string; emailCliente?: string; telefoneContato?: string; telefoneCliente?: string } = {};
  const alteracoes: AlteracaoContato[] = [];

  const nome = limpo(novo.nome);
  if (nome && limpo(atual.nomeCliente).toLowerCase() !== nome.toLowerCase()) {
    dados.nomeCliente = nome;
    if (limpo(atual.nomeCliente)) alteracoes.push({ campo: "NOME", de: limpo(atual.nomeCliente), para: nome });
  }

  const email = limpo(novo.email);
  if (email && limpo(atual.emailCliente).toLowerCase() !== email.toLowerCase()) {
    dados.emailCliente = email;
    if (limpo(atual.emailCliente)) alteracoes.push({ campo: "EMAIL", de: limpo(atual.emailCliente), para: email });
  }

  const telefone = limpo(novo.telefone);
  if (telefone && digitos(atual.telefoneContato ?? "") !== digitos(telefone)) {
    dados.telefoneContato = telefone;
    dados.telefoneCliente = telefone;
    if (limpo(atual.telefoneContato)) alteracoes.push({ campo: "TELEFONE", de: limpo(atual.telefoneContato), para: telefone });
  }

  return { dados, alteracoes };
}
