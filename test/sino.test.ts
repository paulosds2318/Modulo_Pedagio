import test from "node:test";
import assert from "node:assert/strict";
import { descreverLogRegua, montarNotificacoes, podeVerCancelamentos, STATUS_CANCELAMENTO_ABERTO, unicosPorLoteEAcao, type FontesSino } from "../src/lib/sino.ts";

const VAZIO: FontesSino = { passagens: [], lotes: [], logs: [], pagamentos: [] };
const t = (iso: string) => new Date(iso);

test("passagens do mesmo contrato na mesma janela viram uma notificação só", () => {
  const r = montarNotificacoes(
    {
      ...VAZIO,
      passagens: [
        { id: 1, numeroContrato: "C-1", valorCentavos: 1000, criadoEm: t("2026-12-15T10:00:10Z") },
        { id: 2, numeroContrato: "C-1", valorCentavos: 2000, criadoEm: t("2026-12-15T10:02:00Z") },
        { id: 3, numeroContrato: "C-2", valorCentavos: 500, criadoEm: t("2026-12-15T10:02:00Z") },
      ],
    },
    null
  );
  assert.equal(r.itens.length, 2);
  const c1 = r.itens.find((i) => i.texto.includes("C-1"));
  assert.match(c1!.titulo, /2 novas passagens/);
  assert.match(c1!.texto, /30,00/);
  assert.equal(r.itens.find((i) => i.texto.includes("C-2"))!.titulo, "Nova passagem recebida");
});

test("só é novo o que chegou depois da última visita; sem visita, nada é novo", () => {
  const fontes: FontesSino = {
    ...VAZIO,
    lotes: [
      { id: 5, numeroContrato: "C-1", quantidadePassagens: 2, valorFinalCentavos: 6300, dataCriacao: t("2026-12-15T09:00:00Z") },
      { id: 6, numeroContrato: "C-2", quantidadePassagens: 1, valorFinalCentavos: 1500, dataCriacao: t("2026-12-15T11:00:00Z") },
    ],
  };
  const com = montarNotificacoes(fontes, t("2026-12-15T10:00:00Z"));
  assert.equal(com.naoLidas, 1);
  assert.deepEqual(com.itens.map((i) => [i.id, i.novo]), [["l:6", true], ["l:5", false]]);
  assert.equal(montarNotificacoes(fontes, null).naoLidas, 0);
});

test("a lista vem do mais recente para o mais antigo, respeita o limite e mistura as fontes", () => {
  const r = montarNotificacoes(
    {
      passagens: [{ id: 1, numeroContrato: "C-1", valorCentavos: 100, criadoEm: t("2026-12-15T08:00:00Z") }],
      lotes: [{ id: 9, numeroContrato: "C-1", quantidadePassagens: 1, valorFinalCentavos: 100, dataCriacao: t("2026-12-15T09:00:00Z") }],
      logs: [{ id: 3, loteId: 9, etapa: "D0", acao: "CRIAR_PAY_BY_LINK", resultado: "SUCESSO", detalhesResposta: null, dataHora: t("2026-12-15T09:05:00Z"), numeroContrato: "C-1" }],
      pagamentos: [{ id: 9, numeroContrato: "C-1", valorCentavos: 100, formaPagamento: "PIX", dataPagamento: t("2026-12-15T12:00:00Z") }],
    },
    null,
    3
  );
  assert.deepEqual(r.itens.map((i) => i.tipo), ["pagamento", "regua", "lote"]);
  assert.equal(r.itens[1].href, "/lotes/9");
});

test("registros técnicos da régua sem significado para o analista não geram notificação", () => {
  const ruido = [
    { acao: "TEMPLATE_NOVA_COBRANCA", resultado: "AGUARDANDO_CONFIGURACAO" },
    { acao: "WHATSAPP_D0", resultado: "IGNORADO" },
    { acao: "AGUARDAR_VENCIMENTO_LINK", resultado: "AGUARDANDO" },
    { acao: "COBRAR_CARTAO", resultado: "NAO_CONFIGURADO" },
    { acao: "COBRAR_CARTAO_BLOQUEADO_LINK_ATIVO", resultado: "BLOQUEADO" },
  ];
  for (const x of ruido) assert.equal(descreverLogRegua({ ...x, etapa: "D5", detalhesResposta: null }), null, x.acao);
});

test("descreve as atualizações da régua com a etapa em D+", () => {
  assert.equal(descreverLogRegua({ acao: "COBRAR_CARTAO", resultado: "RECUSADO", etapa: "D5", detalhesResposta: null })!.titulo, "Régua D+5: débito no cartão recusado");
  assert.equal(descreverLogRegua({ acao: "ENCERRAR_REGUA", resultado: "INADIMPLENTE", etapa: "D10", detalhesResposta: null })!.tipo, "alerta");
  assert.equal(descreverLogRegua({ acao: "GERAR_NOVO_LINK", resultado: "FALHA", etapa: "D7", detalhesResposta: null })!.tipo, "alerta");
});

test("o contador de não lidas não passa de 99", () => {
  const passagens = Array.from({ length: 150 }, (_, i) => ({ id: i, numeroContrato: `C-${i}`, valorCentavos: 100, criadoEm: t("2026-12-15T10:00:00Z") }));
  assert.equal(montarNotificacoes({ ...VAZIO, passagens }, t("2026-12-15T09:00:00Z"), 5).naoLidas, 99);
});

test("alertas de lotes com pendência viram 'exige ação', sobem para o topo e entram no contador", () => {
  const log = (id: number, loteId: number, dataHora: string) => ({ id, loteId, etapa: "D7", acao: "ENCERRAR_REGUA", resultado: "INADIMPLENTE", detalhesResposta: null, dataHora: t(dataHora), numeroContrato: `C-${loteId}` });
  const r = montarNotificacoes(
    {
      ...VAZIO,
      logs: [log(1, 10, "2026-12-10T08:00:00Z"), log(2, 11, "2026-12-10T09:00:00Z")],
      lotes: [{ id: 12, numeroContrato: "C-12", quantidadePassagens: 1, valorFinalCentavos: 100, dataCriacao: t("2026-12-15T09:00:00Z") }],
      lotesComPendencia: [10],
    },
    t("2026-12-14T00:00:00Z")
  );
  assert.equal(r.itens[0].id, "r:1");
  assert.equal(r.itens[0].exigeAcao, true);
  assert.equal(r.itens.find((i) => i.id === "r:2")!.exigeAcao, false);
  assert.equal(r.exigemAcao, 1);
  assert.equal(r.naoLidas, 1);
  assert.equal(r.contador, 2);
});

test("visualizador não recebe avisos de cancelamento da ConectCar; o financeiro recebe", () => {
  const fontes: FontesSino = {
    ...VAZIO,
    logs: [
      { id: 1, loteId: 10, etapa: "D0", acao: "CANCELAMENTO_CONECTCAR", resultado: "REGISTRADO", detalhesResposta: null, dataHora: t("2026-12-15T10:00:00Z"), numeroContrato: "C-10" },
      { id: 2, loteId: 11, etapa: "D7", acao: "ENCERRAR_REGUA", resultado: "INADIMPLENTE", detalhesResposta: null, dataHora: t("2026-12-15T11:00:00Z"), numeroContrato: "C-11" },
    ],
    lotesComPendencia: [10, 11],
  };
  const financeiro = montarNotificacoes(fontes, null, 20, true);
  const visualizador = montarNotificacoes(fontes, null, 20, false);
  assert.equal(financeiro.itens.length, 2);
  assert.deepEqual(visualizador.itens.map((i) => i.id), ["r:2"]);
  assert.equal(visualizador.exigemAcao, 1);
  assert.equal(podeVerCancelamentos("viewer"), false);
  assert.equal(podeVerCancelamentos(undefined), false);
  for (const r of ["financeiro", "admin", "master"]) assert.equal(podeVerCancelamentos(r), true, r);
});

test("cancelamento descartado ou resolvido não conta como pendência", () => {
  assert.deepEqual(STATUS_CANCELAMENTO_ABERTO, ["PENDENTE", "EM_TRATAMENTO"]);
  assert.equal(STATUS_CANCELAMENTO_ABERTO.includes("DESCARTADO"), false);
  assert.equal(STATUS_CANCELAMENTO_ABERTO.includes("RESOLVIDO"), false);
});

test("avisos antigos de lotes pendentes: só o mais recente de cada lote e ação", () => {
  const r = unicosPorLoteEAcao([
    { loteId: 1, acao: "ENCERRAR_REGUA", id: 3 },
    { loteId: 1, acao: "ENCERRAR_REGUA", id: 2 },
    { loteId: 1, acao: "CANCELAMENTO_CONECTCAR", id: 1 },
    { loteId: 2, acao: "ENCERRAR_REGUA", id: 0 },
  ]);
  assert.deepEqual(r.map((x) => x.id), [3, 1, 0]);
});

test("aviso antigo de lote ainda pendente aparece como exige ação, sem contar como novo", () => {
  const r = montarNotificacoes(
    { ...VAZIO, logs: [{ id: 7, loteId: 5, etapa: "D7", acao: "ENCERRAR_REGUA", resultado: "INADIMPLENTE", detalhesResposta: null, dataHora: t("2026-11-01T10:00:00Z"), numeroContrato: "C-5" }], lotesComPendencia: [5] },
    t("2026-12-15T00:00:00Z")
  );
  assert.equal(r.itens[0].exigeAcao, true);
  assert.equal(r.itens[0].novo, false);
  assert.equal(r.contador, 1);
});

test("passagem cancelada pelo provedor e erro de processamento da régua viram alerta", () => {
  assert.deepEqual(descreverLogRegua({ acao: "PASSAGEM_CANCELADA", resultado: "REGISTRADO", etapa: "D0", detalhesResposta: null }), { tipo: "alerta", titulo: "Passagem cancelada pelo provedor" });
  const erro = descreverLogRegua({ acao: "ERRO_PROCESSAMENTO", resultado: "ALERTA", etapa: "D5", detalhesResposta: null });
  assert.equal(erro?.tipo, "alerta");
  assert.match(erro!.titulo, /D\+5/);
});

test("mudança de telefone, e-mail ou nome do cliente no Coral vira alerta para o analista", () => {
  const base = { resultado: "ATUALIZADO", etapa: "D0", detalhesResposta: null };
  assert.equal(descreverLogRegua({ ...base, acao: "DADOS_CLIENTE_TELEFONE" })?.titulo, "Telefone do cliente mudou no Coral");
  assert.equal(descreverLogRegua({ ...base, acao: "DADOS_CLIENTE_EMAIL" })?.tipo, "alerta");
  assert.equal(descreverLogRegua({ ...base, acao: "DADOS_CLIENTE_NOME" })?.titulo, "Nome do cliente mudou no Coral");
});

test("a lista mostra todos os itens que o contador anuncia, mesmo acima do limite", () => {
  const lotes = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, numeroContrato: `C-${i}`, quantidadePassagens: 1, valorFinalCentavos: 1000, dataCriacao: t(`2026-12-15T12:${String(i).padStart(2, "0")}:00Z`) }));
  const r = montarNotificacoes({ ...VAZIO, lotes }, t("2026-12-15T10:00:00Z"), 20);
  assert.equal(r.contador, 30);
  assert.equal(r.itens.length, 30);
});
