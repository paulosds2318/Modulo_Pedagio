import test from "node:test";
import assert from "node:assert/strict";
import { podeAssumir, podeDescartar, podeResolver, validarDescarte, validarRegistro, validarResolucao } from "../src/lib/cancelamento-conectcar.ts";
import { reaisParaCentavos } from "../src/lib/baixa-manual.ts";

const AGORA = new Date("2026-12-14T15:00:00Z");
const LOTE_PAGO = { status: "PAGO", dataCriacao: new Date("2026-11-20T12:00:00Z") };
const P = [
  { id: 10, valorCentavos: 1000, statusPagamento: "PENDENTE", emCancelamento: false },
  { id: 11, valorCentavos: 2500, statusPagamento: "PENDENTE", emCancelamento: false },
  { id: 12, valorCentavos: 700, statusPagamento: "PENDENTE", emCancelamento: true },
];
const BASE = { motivo: "DUPLICIDADE", detalhe: "ConectCar informou passagem duplicada", canceladoEm: "2026-12-10" };

test("registro: sem lista entram todas as passagens pagas que ainda não têm cancelamento", () => {
  const r = validarRegistro(BASE, LOTE_PAGO, P, AGORA);
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.dados.passagemIds, [10, 11]);
    assert.equal(r.dados.valorCentavos, 3500);
    assert.equal(r.dados.motivo, "DUPLICIDADE");
    assert.equal(r.dados.canceladoEm.toISOString(), "2026-12-10T15:00:00.000Z");
  }
});

test("registro: lista de passagens soma só as escolhidas e recusa as já canceladas ou de outro lote", () => {
  const r = validarRegistro({ ...BASE, passagemIds: [11] }, LOTE_PAGO, P, AGORA);
  assert.ok(r.ok && r.dados.valorCentavos === 2500);
  assert.ok(!validarRegistro({ ...BASE, passagemIds: [12] }, LOTE_PAGO, P, AGORA).ok);
  assert.ok(!validarRegistro({ ...BASE, passagemIds: [99] }, LOTE_PAGO, P, AGORA).ok);
  assert.ok(!validarRegistro({ ...BASE, passagemIds: ["10"] }, LOTE_PAGO, P, AGORA).ok);
});

test("registro: lote não pago só aceita passagens pagas por link", () => {
  const lote = { status: "EM_REGUA", dataCriacao: LOTE_PAGO.dataCriacao };
  assert.ok(!validarRegistro(BASE, lote, P, AGORA).ok);
  const comPaga = [{ ...P[0], statusPagamento: "PAGA" }, P[1]];
  const r = validarRegistro(BASE, lote, comPaga, AGORA);
  assert.ok(r.ok && r.dados.passagemIds.length === 1 && r.dados.passagemIds[0] === 10);
  assert.ok(!validarRegistro({ ...BASE, passagemIds: [11] }, lote, comPaga, AGORA).ok);
});

test("registro: motivo, detalhe e data são obrigatórios e coerentes", () => {
  assert.ok(!validarRegistro({ ...BASE, motivo: "INVENTADO" }, LOTE_PAGO, P, AGORA).ok);
  assert.ok(!validarRegistro({ ...BASE, motivo: undefined }, LOTE_PAGO, P, AGORA).ok);
  assert.ok(!validarRegistro({ ...BASE, detalhe: "  oi " }, LOTE_PAGO, P, AGORA).ok);
  assert.ok(!validarRegistro({ ...BASE, canceladoEm: "10/12/2026" }, LOTE_PAGO, P, AGORA).ok);
  assert.ok(!validarRegistro({ ...BASE, canceladoEm: "2026-12-20" }, LOTE_PAGO, P, AGORA).ok);
  assert.ok(!validarRegistro({ ...BASE, canceladoEm: "2026-11-01" }, LOTE_PAGO, P, AGORA).ok);
  assert.ok(!validarRegistro(null, LOTE_PAGO, P, AGORA).ok);
  assert.ok(!validarRegistro(BASE, LOTE_PAGO, P.map((p) => ({ ...p, emCancelamento: true })), AGORA).ok);
});

test("resolução: estorno e crédito exigem o valor devolvido, até o valor cancelado", () => {
  const canc = { valorCentavos: 3500 };
  const ok = validarResolucao({ tratativa: "ESTORNO_CLIENTE", observacao: "Estorno feito no cartão", valorDevolvido: "35,00", protocolo: " ABC123 " }, canc, reaisParaCentavos);
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.equal(ok.dados.valorDevolvidoCentavos, 3500);
    assert.equal(ok.dados.protocolo, "ABC123");
  }
  assert.ok(!validarResolucao({ tratativa: "ESTORNO_CLIENTE", observacao: "sem valor aqui" }, canc, reaisParaCentavos).ok);
  assert.ok(!validarResolucao({ tratativa: "CREDITO_CLIENTE", observacao: "valor acima do cancelado", valorDevolvido: "35,01" }, canc, reaisParaCentavos).ok);
  assert.ok(!validarResolucao({ tratativa: "CREDITO_CLIENTE", observacao: "valor zerado", valorDevolvido: "0" }, canc, reaisParaCentavos).ok);
});

test("resolução: reemitir e sem ação não guardam valor; tratativa e observação são obrigatórias", () => {
  const canc = { valorCentavos: 3500 };
  const r = validarResolucao({ tratativa: "REEMITIR_COBRANCA", observacao: "Nova cobrança será gerada", valorDevolvido: "10,00" }, canc, reaisParaCentavos);
  assert.ok(r.ok && r.dados.valorDevolvidoCentavos === null && r.dados.protocolo === null);
  assert.ok(validarResolucao({ tratativa: "SEM_ACAO", observacao: "Esclarecido com a ConectCar" }, canc, reaisParaCentavos).ok);
  assert.ok(!validarResolucao({ tratativa: "OUTRA", observacao: "qualquer texto" }, canc, reaisParaCentavos).ok);
  assert.ok(!validarResolucao({ tratativa: "SEM_ACAO", observacao: "ok" }, canc, reaisParaCentavos).ok);
});

test("transições do tratamento e descarte com motivo", () => {
  assert.ok(podeAssumir("PENDENTE") && !podeAssumir("EM_TRATAMENTO") && !podeAssumir("RESOLVIDO"));
  assert.ok(podeResolver("PENDENTE") && podeResolver("EM_TRATAMENTO") && !podeResolver("RESOLVIDO") && !podeResolver("DESCARTADO"));
  assert.ok(podeDescartar("PENDENTE") && podeDescartar("EM_TRATAMENTO") && !podeDescartar("RESOLVIDO"));
  assert.ok(validarDescarte({ motivo: "Registrado no lote errado" }).ok);
  assert.ok(!validarDescarte({ motivo: "x" }).ok);
  assert.ok(!validarDescarte(undefined).ok);
});
