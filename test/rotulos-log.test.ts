import test from "node:test";
import assert from "node:assert/strict";
import { rotuloAcao, rotuloEntrega, rotuloResultado } from "../src/lib/rotulos-log.ts";

test("códigos conhecidos viram texto em português", () => {
  assert.equal(rotuloAcao("COMUNICACAO_CORAL"), "Cobrança inicial repassada ao Coral");
  assert.equal(rotuloResultado("DELEGADO"), "Aguardando o Coral");
  assert.equal(rotuloEntrega("SENT"), "Enviada");
  assert.equal(rotuloEntrega("delivered"), "Entregue");
});

test("etapas de template e códigos desconhecidos ganham texto legível", () => {
  assert.equal(rotuloAcao("TEMPLATE_D5"), "Mensagem da etapa D5");
  assert.equal(rotuloAcao("NOVA_ACAO_QUALQUER"), "Nova acao qualquer");
  assert.equal(rotuloEntrega(null), "—");
});
