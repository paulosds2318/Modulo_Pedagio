import assert from "node:assert/strict";
import test from "node:test";
import { IDLE_TIMEOUT_MS, IDLE_WARNING_MS, SESSION_EXPIRES_IN_SECONDS, KEEPALIVE_INTERVAL_MS, SESSION_UPDATE_AGE_SECONDS, idleState, safeRedirect } from "../src/lib/session-timeout.ts";

test("sessão ativa, em aviso e expirada conforme a inatividade", () => {
  const t0 = 1_000_000;
  assert.deepEqual(idleState(t0 + 60_000, t0), { kind: "active" });
  assert.deepEqual(idleState(t0 + IDLE_TIMEOUT_MS - 10_000, t0), { kind: "warning", remainingMs: 10_000 });
  assert.equal(idleState(t0 + IDLE_TIMEOUT_MS - IDLE_WARNING_MS - 1, t0).kind, "active");
  assert.equal(idleState(t0 + IDLE_TIMEOUT_MS, t0).kind, "expired");
});

test("a sessão do servidor vence depois do aviso, mesmo com a renovação periódica", () => {
  assert.equal(IDLE_TIMEOUT_MS, 30 * 60 * 1000);
  assert.ok(SESSION_EXPIRES_IN_SECONDS * 1000 > IDLE_TIMEOUT_MS + KEEPALIVE_INTERVAL_MS + SESSION_UPDATE_AGE_SECONDS * 1000);
});

test("redirecionamento só para caminhos internos", () => {
  assert.equal(safeRedirect("/lotes/3"), "/lotes/3");
  assert.equal(safeRedirect("//evil.com"), "/");
  assert.equal(safeRedirect("https://evil.com"), "/");
  assert.equal(safeRedirect(null), "/");
});
