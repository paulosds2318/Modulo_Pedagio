/** Rótulos em português para os códigos técnicos do histórico do lote e da entrega das mensagens da régua. */

const ACOES: Record<string, string> = {
  COMUNICACAO_CORAL: "Cobrança inicial",
  REGUA_CORAL: "Andamento da régua no Coral",
  ENCERRAR_REGUA: "Régua encerrada sem pagamento",
  LINK_CORAL: "Link de pagamento criado pelo Coral",
  GERAR_LINK_PAGAMENTO: "Link de pagamento gerado",
  GERAR_NOVO_LINK: "Novo link de pagamento gerado",
  PAGAMENTO_LINK: "Pagamento do link",
  PAGAMENTO_RECUSADO: "Pagamento recusado",
  BAIXA_MANUAL: "Baixa manual",
  BAIXA_AUTOMATICA_WEBHOOK: "Baixa automática por pagamento confirmado",
  CANCELAR_LOTE: "Lote cancelado",
  CANCELAMENTO_CONECTCAR: "Cancelamento de passagem (ConectCar)",
  PASSAGEM_CANCELADA: "Passagem cancelada pelo provedor",
  CONSULTAR_STATUS_ADYEN: "Consulta de status do pagamento",
  CONFIRMAR_PAGAMENTO_ADYEN: "Pagamento confirmado",
  ALERTA_DIVERGENCIA_VALOR: "Alerta: valor pago diferente do cobrado",
  ALERTA_DUPLICIDADE_DEBITO: "Alerta: pagamento em duplicidade",
  COBRAR_CARTAO: "Cobrança no cartão cadastrado",
  ADYEN_LINK_D0: "Link de pagamento inicial",
  WHATSAPP_D0: "Mensagem inicial por WhatsApp",
  ERRO_PROCESSAMENTO: "Erro de processamento da régua",
  DADOS_CLIENTE_NOME: "Nome do cliente alterado no Coral",
  DADOS_CLIENTE_TELEFONE: "Telefone do cliente alterado no Coral",
  DADOS_CLIENTE_EMAIL: "E-mail do cliente alterado no Coral",
};

const RESULTADOS: Record<string, string> = {
  DELEGADO: "Repassada ao Coral",
  SUCESSO: "Concluído",
  FALHA: "Falhou",
  ERRO: "Erro",
  PAGO: "Pago",
  PARCIAL: "Pago parcialmente",
  RECUSADO: "Recusado",
  APROVADO: "Aprovado",
  INCERTO: "Sem confirmação",
  BLOQUEADO: "Bloqueado para conferência",
  ESTORNO_NECESSARIO: "Estorno necessário",
  INADIMPLENTE: "Inadimplente",
  ATUALIZADO: "Atualizado",
  REGISTRADO: "Registrado",
  RESOLVIDO: "Resolvido",
  DESCARTADO: "Descartado",
  CANCELADO: "Cancelado",
  ENVIADO: "Enviado",
  IGNORADO: "Ignorado",
  AGUARDANDO_CONFIGURACAO: "Aguardando configuração",
  ALERTA: "Alerta",
};

/** Status de entrega informado pelo Coral/Conciex para cada mensagem. */
const ENTREGAS: Record<string, string> = {
  ENQUEUED: "Na fila de envio",
  QUEUED: "Na fila de envio",
  PENDING: "Pendente",
  SENT: "Enviada",
  DELIVERED: "Entregue",
  READ: "Lida",
  FAILED: "Falhou",
  ERROR: "Erro no envio",
  UNDELIVERED: "Não entregue",
  REJECTED: "Recusada",
  EXPIRED: "Expirada",
};

function legivel(codigo: string): string {
  const texto = codigo.replaceAll("_", " ").trim().toLowerCase();
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : codigo;
}

function rotular(mapa: Record<string, string>, codigo: string | null | undefined): string {
  if (!codigo) return "—";
  const chave = codigo.trim().toUpperCase();
  if (mapa[chave]) return mapa[chave];
  // TEMPLATE_D5, TEMPLATE_D7... (mensagem de uma etapa da régua)
  const etapa = /^TEMPLATE_(.+)$/.exec(chave);
  if (mapa === ACOES && etapa) return `Mensagem da etapa ${etapa[1]}`;
  return legivel(codigo);
}

export const rotuloAcao = (codigo: string | null | undefined) => rotular(ACOES, codigo);
export const rotuloResultado = (codigo: string | null | undefined) => rotular(RESULTADOS, codigo);
export const rotuloEntrega = (codigo: string | null | undefined) => rotular(ENTREGAS, codigo);
