import { db } from "../db.ts";

export const ACOES_AUDITORIA: Record<string, string> = {
  LOGIN: "Entrou no sistema",
  LOGOUT: "Saiu do sistema",
  LOGIN_FALHOU: "Tentativa de login recusada (e-mail ou senha inválidos)",
  COMPILAR_LOTE: "Compilou lote manualmente",
  BAIXA_MANUAL: "Registrou baixa manual de lote",
  CANCELAR_LOTE: "Cancelou lote",
  GERAR_NOVO_LINK: "Gerou novo link de pagamento",
  GERAR_LINK_PAGAMENTO: "Gerou link de pagamento (lote, contrato ou passagens)",
  REGISTRAR_CANCELAMENTO_CONECTCAR: "Registrou cancelamento da ConectCar sobre cobrança paga",
  ASSUMIR_CANCELAMENTO_CONECTCAR: "Assumiu o tratamento de um cancelamento da ConectCar",
  RESOLVER_CANCELAMENTO_CONECTCAR: "Resolveu um cancelamento da ConectCar",
  DESCARTAR_CANCELAMENTO_CONECTCAR: "Descartou um registro de cancelamento da ConectCar",
  GERAR_LINKS_EM_LOTE: "Gerou links de pagamento em lote",
  CONSULTAR_ADYEN: "Consultou status na Adyen",
  CONSULTAR_PAGAMENTO_CORAL: "Consultou o pagamento do lote no Coral",
  ATUALIZAR_CONTATO_CLIENTE: "Atualizou os dados do cliente de um lote com o cadastro do Coral",
  SINCRONIZAR_CORAL: "Sincronizou passagens com o Coral",
  EXPORTAR_RELATORIO: "Exportou relatório do painel",
  ALTERAR_PRAZOS_REGUA: "Alterou os prazos da régua",
  CRIAR_USUARIO: "Criou usuário",
  EDITAR_USUARIO: "Editou usuário",
  EXCLUIR_USUARIO: "Excluiu usuário",
};

type SessaoLike = { user?: { id?: string; email?: string; name?: string } } | null | undefined;

/**
 * Registra uma ação de usuário. Nunca lança erro: falha ao auditar não pode impedir a operação.
 * Não grave senhas, tokens nem dados de pagamento em `detalhes`.
 */
export async function registrarAuditoria(
  sessao: SessaoLike,
  request: Request | null,
  acao: string,
  extra: { entidade?: string; entidadeId?: string | number; detalhes?: unknown } = {}
) {
  try {
    const ip = request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request?.headers.get("x-real-ip") || null;
    const detalhes = extra.detalhes === undefined ? null : typeof extra.detalhes === "string" ? extra.detalhes : JSON.stringify(extra.detalhes);
    await db.auditoriaUsuario.create({
      data: {
        usuarioId: sessao?.user?.id ?? null,
        usuarioEmail: sessao?.user?.email ?? null,
        usuarioNome: sessao?.user?.name ?? null,
        acao,
        entidade: extra.entidade ?? null,
        entidadeId: extra.entidadeId === undefined ? null : String(extra.entidadeId),
        detalhes: detalhes?.slice(0, 2000) ?? null,
        ip: ip?.slice(0, 100) ?? null,
      },
    });
  } catch (error) {
    console.error("Falha ao registrar auditoria:", error instanceof Error ? error.message : error);
  }
}
