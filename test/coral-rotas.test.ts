import test from "node:test";
import assert from "node:assert/strict";
import {
  descreverErroCoral,
  lerCobrancas,
  lerPaginaPassagens,
  lerPagamentos,
  lerPassagemCoral,
  lerResultadosCriacao,
  maiorAtualizadaEm,
} from "../src/lib/coral-rotas.ts";
import { etapaInterna } from "../src/lib/status-coral.ts";

// Exemplos do guia "Integração Coral × Módulo de Pedágios" (DUO-1831); dados fictícios.
const passagem = {
  idCoral: "9001", provedor: "CONECTCAR", status: "ATIVA", numeroContrato: "REC000039-26", contratoEncerradoEm: "2026-12-18T14:30:00.000Z",
  lojaRetirada: "Recife Aeroporto", momento: "DURANTE_CONTRATO", placa: "ABC1D23", tag: "9990001831", praca: "Praça Norte", rodovia: "BR-101 km 10",
  dataHora: "2026-12-17T12:05:00.000Z", valorCentavos: 1240, recebidaEm: "2026-12-19T08:00:00.000Z", canceladaEm: null, atualizadaEm: "2026-12-19T08:00:00.000Z",
  cliente: { nome: "Maria Exemplo", cpf: "12345678909", email: "maria@example.com", telefone1: "5581999990000", telefone2: null, aceiteWhatsapp: true, documentoInternacional: false },
};

test("passagem do Coral vira o formato interno do módulo", () => {
  const r = lerPassagemCoral(passagem);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.passagem.idCoral, "9001");
  assert.equal(r.passagem.cpfCliente, "12345678909");
  assert.equal(r.passagem.telefoneCliente, "5581999990000");
  assert.equal(r.passagem.valorCentavos, 1240);
  assert.equal(r.passagem.dataHora.toISOString(), "2026-12-17T12:05:00.000Z");
  assert.equal(r.passagem.status, "ATIVA");
  assert.equal(r.passagem.canceladaEm, null);
});

test("a passagem traz o cadastro atual do cliente (nome e e-mail); vazio vira null", () => {
  const r = lerPassagemCoral(passagem);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.passagem.clienteNome, "Maria Exemplo");
  assert.equal(r.passagem.clienteEmail, "maria@example.com");
  const vazio = lerPassagemCoral({ ...passagem, cliente: { ...passagem.cliente, nome: " ", email: null } });
  assert.ok(vazio.ok);
  if (vazio.ok) { assert.equal(vazio.passagem.clienteNome, null); assert.equal(vazio.passagem.clienteEmail, null); }
});

test("passagem cancelada traz a data do cancelamento; CPF com pontuação é limpo", () => {
  const r = lerPassagemCoral({ ...passagem, status: "CANCELADA", canceladaEm: "2026-12-20T10:00:00.000Z", cliente: { ...passagem.cliente, cpf: "123.456.789-09", telefone1: null, telefone2: "5581888880000" } });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.passagem.status, "CANCELADA");
  assert.equal(r.passagem.canceladaEm?.toISOString(), "2026-12-20T10:00:00.000Z");
  assert.equal(r.passagem.cpfCliente, "12345678909");
  assert.equal(r.passagem.telefoneCliente, "5581888880000");
});

test("passagem inválida é rejeitada com o motivo, sem derrubar as demais", () => {
  const semCpf = lerPassagemCoral({ ...passagem, cliente: { ...passagem.cliente, cpf: null, documentoInternacional: true } });
  assert.ok(!semCpf.ok);
  if (!semCpf.ok) { assert.equal(semCpf.idCoral, "9001"); assert.match(semCpf.motivo, /internacional/); }
  const valorQuebrado = lerPassagemCoral({ ...passagem, valorCentavos: 12.4 });
  assert.ok(!valorQuebrado.ok);
  const statusDesconhecido = lerPassagemCoral({ ...passagem, status: "OUTRA" });
  assert.ok(!statusDesconhecido.ok);
  assert.ok(!lerPassagemCoral(null).ok);
});

test("a lista de passagens fica em data.data e a marca do próximo updatedSince é o maior atualizadaEm", () => {
  const pagina = lerPaginaPassagens({ data: { total: 2, page: 1, pageSize: 100, data: [passagem, { ...passagem, idCoral: "9002", atualizadaEm: "2026-12-21T09:00:00.000Z" }] } });
  assert.equal(pagina?.itens.length, 2);
  assert.equal(pagina?.total, 2);
  assert.equal(lerPaginaPassagens({ data: { message: "x" } }), null);
  const lidas = (pagina?.itens ?? []).map((i) => lerPassagemCoral(i)).flatMap((r) => (r.ok ? [r.passagem] : []));
  assert.equal(maiorAtualizadaEm(lidas)?.toISOString(), "2026-12-21T09:00:00.000Z");
  assert.equal(maiorAtualizadaEm([]), null);
});

const linkCriado = {
  linkId: 12, paymentLinkId: "PLEXEMPLO123", url: "https://test.adyen.link/PLEXEMPLO123", expiresAt: "2026-12-24T15:00:00.000Z", rentAgreementNumber: "REC000039-26",
  externalReference: "LINK_5", passagesCents: 3705, feePercentage: 10, feeCents: 371, amountCents: 4076, agreement: null, passageIds: [9001, 9002, 9003],
};

test("criação de link: o valor cobrado é o amountCents do Coral (passagens + taxa)", () => {
  const [r] = lerResultadosCriacao({ data: { results: [{ index: 0, idempotencyKey: "modulo-2026-0001", externalReference: "LINK_5", success: true, links: [linkCriado] }] } });
  assert.ok(r.sucesso);
  if (!r.sucesso) return;
  const l = r.links[0];
  assert.equal(l.valorCentavos, 4076);
  assert.equal(l.passagensCentavos + l.taxaCentavos, l.valorCentavos);
  assert.equal(l.linkId, 12);
  assert.equal(l.expiresAt?.toISOString(), "2026-12-24T15:00:00.000Z");
  assert.deepEqual(l.passageIds, ["9001", "9002", "9003"]);
});

test("criação de link: erro do item vira mensagem em português; o código desconhecido não se perde", () => {
  const [r] = lerResultadosCriacao({ data: { results: [{ index: 0, idempotencyKey: "k", externalReference: null, success: false, error: { code: "passage.notEligible", message: "Some passages are not chargeable: ...", details: { passageIds: [9004] } } }] } });
  assert.ok(!r.sucesso);
  if (r.sucesso) return;
  assert.equal(r.codigo, "passage.notEligible");
  assert.match(r.mensagem, /régua do Coral/);
  assert.deepEqual(r.passageIds, ["9004"]);
  const [outro] = lerResultadosCriacao({ data: { results: [{ index: 0, success: false, error: { code: "novo.codigo", message: "texto" } }] } });
  assert.ok(!outro.sucesso && outro.mensagem === "novo.codigo: texto");
  const [semLink] = lerResultadosCriacao({ data: { results: [{ index: 0, success: true, links: [] }] } });
  assert.ok(!semLink.sucesso);
  assert.deepEqual(lerResultadosCriacao(null), []);
});

const pagamento = {
  linkId: 12, reference: "REC000039-26-PBL-TOLL-12", rentAgreementNumber: "REC000039-26", externalReference: "LINK_5", idempotencyKey: "foco-toll-link-5", requestedBy: "MODULE",
  status: "PAID", passagesCents: 3705, feePercentage: 10, feeCents: 371, amountCents: 4076, agreement: null, paymentLinkId: "PLEXEMPLO123", url: "https://test.adyen.link/PLEXEMPLO123",
  createdAt: "2026-12-22T15:00:00.000Z", expiresAt: "2026-12-24T15:00:00.000Z", updatedAt: "2026-12-22T16:10:00.000Z",
  payment: { paidAt: "2026-12-22T16:10:00.000Z", method: "PIX", installments: null, pspReference: "EXEMPLO123456789" },
  passages: [{ passageId: 9001, amountCents: 1240 }, { passageId: 9002, amountCents: 890 }, { passageId: 9003, amountCents: 1575 }],
};

test("pagamentos: status do link, valores, forma e passagens cobertas", () => {
  const lido = lerPagamentos({ data: { page: 1, pageSize: 100, total: 1, items: [pagamento] } });
  assert.equal(lido?.itens.length, 1);
  const p = lido!.itens[0];
  assert.equal(p.status, "PAID");
  assert.equal(p.valorCentavos, 4076);
  assert.equal(p.origem, "MODULE");
  assert.equal(p.acordo, false);
  assert.equal(p.pagamento?.forma, "PIX");
  assert.equal(p.pagamento?.psp, "EXEMPLO123456789");
  assert.deepEqual(p.passagens.map((x) => x.passageId), ["9001", "9002", "9003"]);
  assert.equal(p.atualizadoEm?.toISOString(), "2026-12-22T16:10:00.000Z");
});

test("pagamentos: parcela de acordo é marcada; status desconhecido e item sem valor são ignorados", () => {
  const lido = lerPagamentos({ data: { items: [
    { ...pagamento, linkId: 20, agreement: { reference: "ACORDO-77", installmentNumber: 1, installments: 2, paidInstallments: 0, settled: false } },
    { ...pagamento, linkId: 21, status: "ESTRANHO" },
    { ...pagamento, linkId: 22, amountCents: undefined },
    { ...pagamento, linkId: 23, status: "PENDING", payment: null },
  ] } });
  assert.deepEqual(lido?.itens.map((i) => [i.linkId, i.acordo]), [[20, true], [23, false]]);
  assert.equal(lido?.itens[1].pagamento, null);
  assert.equal(lerPagamentos({ data: { message: "x" } }), null);
});

const cobranca = {
  collectionId: 7, rentAgreementNumber: "REC000040-26", status: "ACTIVE", stage: "D2", openPassagesCents: 2130, startedAt: "2026-12-22T12:00:00.000Z", updatedAt: "2026-12-22T12:00:08.000Z", lastError: null,
  passages: [{ passageId: 9010, amountCents: 1240, status: "OPEN", paidBy: null }, { passageId: 9011, amountCents: 890, status: "OPEN", paidBy: null }],
  debits: [{ status: "REFUSED", updatedAt: "2026-12-22T11:00:00.000Z" }],
  messages: [{ stage: "D0", channel: "WHATSAPP", template: "TOLL_CHARGE_INITIAL", status: "SENT", attempts: 1, linkId: 13, createdAt: "2026-12-22T12:00:03.000Z", updatedAt: "2026-12-22T12:00:05.000Z" }],
};

test("régua: etapa do Coral (D0/D2/D5/D7) vira a etapa interna e o histórico de mensagens e débito é mantido", () => {
  const lido = lerCobrancas({ data: { page: 1, pageSize: 100, total: 1, items: [cobranca] } });
  const c = lido!.itens[0];
  assert.equal(c.regua.etapa, "D5"); // D2 do Coral = etapa D5 do módulo
  assert.equal(c.regua.etapaTexto, "D2");
  assert.equal(c.regua.encerradaMotivo, null);
  assert.deepEqual(c.passageIds, ["9010", "9011"]);
  assert.equal(c.abertoCentavos, 2130);
  assert.equal(c.regua.comunicacoes[0].canal, "WHATSAPP");
  assert.equal(c.regua.comunicacoes[0].entrega, "SENT");
  assert.equal(c.regua.debito?.resultado, "REFUSED");
  assert.equal(etapaInterna("D7"), "D10");
});

test("régua: MANUAL vai para o tratamento do Financeiro; PAID e CANCELED têm motivo próprio", () => {
  const lido = lerCobrancas({ data: { items: [{ ...cobranca, status: "MANUAL", stage: "D7" }, { ...cobranca, collectionId: 8, status: "PAID" }, { ...cobranca, collectionId: 9, status: "CANCELED" }, { ...cobranca, collectionId: 10, status: "OUTRO" }] } });
  assert.deepEqual(lido?.itens.map((i) => i.regua.encerradaMotivo), ["EXTRAJUDICIAL", "PAGO", "CANCELADO"]);
  assert.equal(lido?.itens[0].regua.etapa, "D10");
});

test("erros do Coral: filtro inválido, token ausente, sem permissão e indisponibilidade", () => {
  const filtro = { data: { errorType: "validation", errorCount: 1, errorList: [{ path: "tollPassages.period", msg: "Period must not exceed 31 days.", type: "invalid.period", key: "x" }] } };
  assert.match(descreverErroCoral(400, filtro), /HTTP 400.*Period must not exceed 31 days/);
  assert.match(descreverErroCoral(400, { data: { message: "Access Token is required." } }), /Access Token is required/);
  assert.match(descreverErroCoral(406, null), /permissão.*TOLL_PASSAGE_INTEGRATION/);
  assert.match(descreverErroCoral(503, null), /tente de novo/);
  assert.match(descreverErroCoral(401, null), /autenticação/);
});
