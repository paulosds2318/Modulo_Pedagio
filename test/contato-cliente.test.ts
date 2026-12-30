import test from "node:test";
import assert from "node:assert/strict";
import { compararContato } from "../src/lib/contato-cliente.ts";

const lote = { nomeCliente: "Yasmin Oliveira", emailCliente: "yasmin@exemplo.com", telefoneContato: "05581983935422" };

test("dados iguais não geram gravação nem aviso (telefone comparado só pelos dígitos)", () => {
  const r = compararContato(lote, { nome: "yasmin  oliveira", email: "YASMIN@exemplo.com", telefone: "055 (81) 98393-5422" });
  assert.deepEqual(r.dados, {});
  assert.deepEqual(r.alteracoes, []);
});

test("telefone, e-mail e nome diferentes são gravados e avisados com o valor antigo e o novo", () => {
  const r = compararContato(lote, { nome: "Yasmin Millena Oliveira Silveira", email: "nova@exemplo.com", telefone: "5582991767359" });
  assert.equal(r.dados.nomeCliente, "Yasmin Millena Oliveira Silveira");
  assert.equal(r.dados.emailCliente, "nova@exemplo.com");
  assert.equal(r.dados.telefoneContato, "5582991767359");
  assert.equal(r.dados.telefoneCliente, "5582991767359");
  assert.deepEqual(r.alteracoes.map((a) => a.campo), ["NOME", "EMAIL", "TELEFONE"]);
  assert.deepEqual(r.alteracoes.find((a) => a.campo === "TELEFONE"), { campo: "TELEFONE", de: "05581983935422", para: "5582991767359" });
});

test("campo vazio no Coral não apaga o que já temos", () => {
  const r = compararContato(lote, { nome: null, email: " ", telefone: null });
  assert.deepEqual(r.dados, {});
  assert.deepEqual(r.alteracoes, []);
});

test("preencher um campo que estava vazio grava, mas não conta como alteração para o analista", () => {
  const r = compararContato({ nomeCliente: null, emailCliente: null, telefoneContato: null }, { nome: "Maria", email: "m@exemplo.com", telefone: "5581999990000" });
  assert.equal(r.dados.nomeCliente, "Maria");
  assert.equal(r.dados.emailCliente, "m@exemplo.com");
  assert.equal(r.dados.telefoneContato, "5581999990000");
  assert.deepEqual(r.alteracoes, []);
});
