import test from "node:test";
import assert from "node:assert/strict";
import { etapaInterna, reguaExecutadaPeloCoral } from "../src/lib/status-coral.ts";

test("quem executa a régua: Coral por padrão, módulo só com REGUA_EXECUTOR=modulo", () => {
  assert.equal(reguaExecutadaPeloCoral(undefined), true);
  assert.equal(reguaExecutadaPeloCoral("modulo"), false);
  assert.equal(reguaExecutadaPeloCoral(" Modulo "), false);
  assert.equal(reguaExecutadaPeloCoral(""), true);
  assert.equal(reguaExecutadaPeloCoral("coral"), true);
  assert.equal(reguaExecutadaPeloCoral(" Coral "), true);
});

test("etapas do Coral (D+N) para as chaves internas do módulo", () => {
  assert.equal(etapaInterna("D+0"), "D0");
  assert.equal(etapaInterna("D+2"), "D5");
  assert.equal(etapaInterna("D+5"), "D7");
  assert.equal(etapaInterna("D+7"), "D10");
  assert.equal(etapaInterna(" d+2 "), "D5");
  assert.equal(etapaInterna("D+9"), null);
  assert.equal(etapaInterna(null), null);
});
