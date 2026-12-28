// Conteúdo do tour guiado e da Central de ajuda. Texto puro, sem dependências: serve ao servidor e ao navegador.

/** Quem enxerga: todos, equipe financeira (financeiro, admin e master), administradores ou só o master. */
export type Audience = "all" | "financeiro" | "admin" | "master";

const NIVEL: Record<string, number> = { viewer: 0, financeiro: 1, admin: 2, master: 3 };
const EXIGIDO: Record<Audience, number> = { all: 0, financeiro: 1, admin: 2, master: 3 };

export function canSee(role: string | undefined, audience: Audience = "all") {
  return (NIVEL[role ?? "viewer"] ?? 0) >= EXIGIDO[audience];
}

export const AUDIENCE_TITLE: Record<Audience, string> = {
  all: "Para todos os perfis",
  financeiro: "Equipe financeira",
  admin: "Administradores",
  master: "Somente o master",
};

export type TourStep = { target?: string; title: string; text: string; help?: string; audience?: Audience };

/** `target` é o valor do atributo data-tour do item destacado (o caminho da tela, ou "perfil" e "ajuda"). */
export const TOUR_STEPS: TourStep[] = [
  {
    title: "Bem-vindo ao Módulo de Pedágios",
    text: "Aqui você acompanha as passagens de pedágio importadas do Coral, os lotes de cobrança, a régua de cobrança e os cancelamentos da ConectCar. Este tour mostra cada área em menos de um minuto.",
  },
  { target: "/", title: "Visão geral", text: "O resumo do dia: passagens aguardando lote, lotes em cobrança, valor em aberto, alertas e os lotes mais recentes.", help: "visao-geral" },
  { target: "/compilacao", title: "Gerar cobrança", text: "Consulte as passagens no Coral, escolha as de um contrato e gere o lote. O link de pagamento sai na hora e a régua de cobrança começa.", help: "gerar-cobranca" },
  { target: "/lotes", title: "Lotes e cobranças", text: "Todos os lotes, com filtros por situação e etapa da régua. Dentro de cada lote você vê o histórico, gera novos links e registra baixa manual.", help: "lotes" },
  { target: "/tratamento-manual", title: "Inadimplentes", text: "Lotes que passaram por toda a régua sem pagamento. É a fila para gerar novo link, negociar com o cliente e dar baixa manual.", help: "inadimplentes" },
  {
    target: "/cancelamentos",
    title: "Cancelamentos ConectCar",
    text: "Quando a ConectCar cancela uma cobrança que o cliente já pagou, o caso vai para esta fila. O financeiro assume, decide entre estorno, crédito ou nova cobrança e registra a tratativa.",
    help: "cancelamentos",
    audience: "financeiro",
  },
  { target: "/painel", title: "Painel", text: "Indicadores do período: lotes emitidos, valor cobrado e recebido, desempenho por loja e situação da régua. Dá para exportar o relatório.", help: "painel" },
  { target: "/usuarios", title: "Usuários", text: "Cadastre analistas, defina o perfil de acesso e redefina senhas.", help: "usuarios", audience: "admin" },
  { target: "/auditoria", title: "Auditoria", text: "Quem fez o quê e quando: entradas no sistema, compilações, baixas, cancelamentos, usuários e mais.", help: "auditoria", audience: "master" },
  { target: "/configuracoes/regua", title: "Régua de cobrança", text: "Ajuste os prazos usados pela régua de cobrança. Cada alteração fica registrada na auditoria.", help: "regua", audience: "admin" },
  { target: "sino", title: "Sino de notificações", text: "Avisa cada lote ou passagem nova, pagamentos e cada atualização da régua. O que exige ação do financeiro fica em destaque até ser tratado." },
  { target: "perfil", title: "Seu perfil e o tema", text: "Aqui ficam seus dados, a escolha entre tema claro e escuro, o tour e o botão Sair (que pede confirmação antes de encerrar a sessão). Por segurança, a sessão encerra sozinha depois de 30 minutos sem atividade." },
  { target: "ajuda", title: "Central de ajuda", text: "Em dúvida? A ajuda explica o que cada tela faz e, principalmente, o que ela não faz. Você pode rever este tour quando quiser.", help: "" },
];

export type HelpArea = { id: string; title: string; href?: string; audience?: Audience; does: string[]; doesNot?: string[] };

export const HELP_AREAS: HelpArea[] = [
  {
    id: "visao-geral",
    title: "Visão geral",
    href: "/",
    does: [
      "Mostra as passagens pendentes, os lotes em cobrança, o valor em aberto e os alertas que pedem ação manual.",
      "Lista os lotes mais recentes, com busca por contrato ou lote, situação e data de emissão.",
      "Dá atalhos para gerar cobrança, acompanhar a régua e as demais áreas.",
    ],
    doesNot: ["Não altera nada: é só para acompanhar. As ações ficam nas telas de cada área."],
  },
  {
    id: "gerar-cobranca",
    title: "Gerar cobrança",
    href: "/compilacao",
    does: [
      "Consulta as passagens de pedágio no Coral para o período escolhido e importa as novas.",
      "Agrupa as passagens de um contrato e de um CPF em um lote, soma a taxa administrativa e gera o link de pagamento.",
      "Inicia a régua de cobrança do lote (D+0, D+2, D+5 e D+7).",
    ],
    doesNot: [
      "Não cobra o cliente sozinho: quem gera o lote é uma pessoa com perfil administrador.",
      "O perfil Visualização apenas consulta; não consegue gerar lote.",
      "Não gera link real fora do ambiente de produção: em teste, só links de homologação.",
    ],
  },
  {
    id: "lotes",
    title: "Lotes e cobranças",
    href: "/lotes",
    does: [
      "Lista todos os lotes com filtros por situação, etapa da régua, contrato, CPF e data de emissão.",
      "No detalhe do lote: linha do tempo da régua, links de pagamento (do lote inteiro ou por passagem), consulta do pagamento no Coral e histórico de eventos.",
      "Permite registrar baixa manual (pagamento recebido por outro meio) e cancelar o lote, sempre com confirmação e registro na auditoria.",
    ],
    doesNot: [
      "Não confirma pagamento sozinho sem o aviso do Coral ou uma baixa manual feita por uma pessoa.",
      "Lote pago não volta para a régua.",
    ],
  },
  {
    id: "inadimplentes",
    title: "Inadimplentes",
    href: "/tratamento-manual",
    does: [
      "Reúne os lotes em que a régua terminou sem pagamento (cobrança extrajudicial).",
      "Permite gerar um novo link de pagamento, um por lote ou vários de uma vez. Quando o cliente paga, o lote é baixado sozinho.",
      "A baixa manual e o cancelamento continuam disponíveis dentro do lote.",
    ],
    doesNot: ["Não faz a cobrança judicial nem negocia com o cliente: isso é feito pela equipe, e o resultado é registrado no lote."],
  },
  {
    id: "cancelamentos",
    title: "Cancelamentos ConectCar",
    href: "/cancelamentos",
    audience: "financeiro",
    does: [
      "Recebe os casos em que o cliente já tinha pago e a ConectCar cancelou a cobrança depois. Cada caso mostra o pagamento do cliente, o motivo e as passagens canceladas.",
      "O financeiro assume o caso e registra a tratativa: estorno ao cliente, crédito, nova cobrança ou nenhuma ação. Informa valor devolvido, protocolo e descrição.",
      "Guarda o histórico de quem registrou, assumiu e resolveu, com data e hora.",
      "Para registrar um novo caso, abra o lote pago e use o botão de cancelamento da ConectCar.",
    ],
    doesNot: [
      "Não devolve o dinheiro ao cliente: o estorno ou crédito é feito pelo financeiro fora do módulo, e aqui fica o registro.",
      "O lote continua como pago; o cancelamento não o desfaz.",
      "Só administradores descartam um registro feito por engano.",
    ],
  },
  {
    id: "painel",
    title: "Painel",
    href: "/painel",
    does: [
      "Mostra, por período, loja, situação e etapa da régua: lotes emitidos, valor cobrado, valor recebido, valor em aberto e tempo até o pagamento.",
      "Exporta o relatório do período (a exportação fica registrada na auditoria).",
    ],
    doesNot: ["Não altera lotes. Para agir sobre um lote, abra-o em Lotes e cobranças."],
  },
  {
    id: "usuarios",
    title: "Usuários",
    href: "/usuarios",
    audience: "admin",
    does: [
      "Cadastra usuários com uma senha provisória e define o perfil: Visualização, Financeiro ou Administrador.",
      "Edita o perfil, redefine a senha e remove acessos.",
    ],
    doesNot: [
      "Não há cadastro aberto: ninguém entra sem ser criado aqui.",
      "Um administrador pode dar o perfil de Administrador a outra pessoa, mas só o master edita ou exclui um administrador que já existe. A conta master não pode ser alterada.",
    ],
  },
  {
    id: "regua",
    title: "Régua de cobrança (configuração)",
    href: "/configuracoes/regua",
    audience: "admin",
    does: ["Ajusta os prazos da régua de cobrança. Cada alteração fica registrada na auditoria."],
    doesNot: ["Não envia cobranças nem altera pagamentos: só define os prazos que a régua usa."],
  },
  {
    id: "auditoria",
    title: "Auditoria",
    href: "/auditoria",
    audience: "master",
    does: [
      "Registra quem fez o quê e quando: entradas e saídas do sistema, tentativas de login recusadas, compilações, links, baixas, cancelamentos, sincronizações, exportações e mudanças de usuários.",
      "Permite filtrar por período, ação e usuário.",
    ],
    doesNot: [
      "Não guarda senhas, tokens nem dados de pagamento.",
      "As rotinas automáticas (como a régua) não aparecem aqui como ação de usuário; elas ficam no histórico de cada lote.",
    ],
  },
];

export const HELP_FAQ: { q: string; a: string; audience?: Audience }[] = [
  {
    q: "Para que serve o sino de notificações?",
    a: "Ele avisa quando chega um lote ou uma passagem nova, quando um pagamento é confirmado e a cada atualização da régua de cobrança. O número vermelho soma o que é novo para você e o que ainda exige ação (lote inadimplente ou cancelamento da ConectCar sem resolução). O que é novo vira lido quando você deixa a lista aberta por alguns segundos ou clica em Marcar como lidas, e isso vale em qualquer computador. O que exige ação continua em destaque, no topo, até ser tratado.",
  },
  {
    q: "O que significam as etapas D+0, D+2, D+5 e D+7?",
    a: "É a régua de cobrança do lote. D+0: link de pagamento de 48 horas e primeira mensagem. D+2: com o link vencido, tentativa de débito no cartão. D+5: novo link e última cobrança. D+7: nova tentativa no cartão; se for recusada, o lote vira inadimplente.",
  },
  {
    q: "O cliente pagou, mas o lote ainda aparece em cobrança. O que fazer?",
    a: "Abra o lote e use a consulta de pagamento no Coral. Se o pagamento foi feito por outro meio, registre a baixa manual com a forma de pagamento e a data.",
  },
  {
    q: "Quando um caso vai para Cancelamentos ConectCar?",
    a: "Quando a cobrança já estava paga pelo cliente e a ConectCar a cancelou depois. Abra o lote pago, registre o cancelamento escolhendo as passagens, e o caso aparece na fila do financeiro.",
  },
  {
    q: "Por que o sistema pede confirmação antes de algumas ações?",
    a: "Para evitar cliques sem querer. Antes de sair do sistema e de ações importantes (consultar passagens no Coral, gerar lote, gerar link de pagamento, baixa manual, cancelar lote, tratar cancelamentos da ConectCar, criar, alterar ou excluir usuário, salvar os prazos da régua e exportar relatório) aparece uma janela com o resumo do que será feito. Confirme para seguir ou use Cancelar (ou a tecla Esc) para voltar sem alterar nada. Ações que não se desfazem, como cancelar um lote ou excluir um usuário, abrem com o foco em Cancelar. Salvar filtros e consultar telas não pede confirmação.",
  },
  {
    q: "Por que fui desconectado do sistema?",
    a: "A sessão encerra sozinha depois de 30 minutos sem atividade, por segurança. No último minuto aparece um aviso com a opção de continuar conectado. Entre de novo e continue de onde parou.",
  },
  {
    q: "Posso desfazer uma ação?",
    a: "Ações com confirmação não são desfeitas pelo sistema. O que foi feito fica registrado no histórico do lote e na auditoria. Em caso de engano, fale com um administrador.",
  },
  {
    q: "Por que não vejo algumas telas ou botões?",
    a: "O que aparece depende do seu perfil. Visualização só consulta; Financeiro também trata cancelamentos; Administrador gera cobrança e gerencia usuários; a Auditoria é só do master.",
  },
  {
    q: "O tour abre toda vez que entro?",
    a: "Não. Ele abre sozinho só no primeiro acesso neste navegador. Para rever, use o menu do perfil ou o botão na Central de ajuda.",
  },
];
