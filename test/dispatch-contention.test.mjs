import test from "node:test";
import assert from "node:assert/strict";
import { collectPending } from "../scripts/dispatch-claim.mjs";

// Espec com execution_target = ORCA_LOCAL: deve ir para blocked (canal 2), nunca para orca (canal 1).
test("dispatch-claim blocks ORCA_LOCAL execution_target (G5)", async () => {
  const { blocked, orca } = collectPending();
  const orcaLocal = blocked.find((b) => b.specPath.includes("resolucao-integral-pendencias-orca")) ||
    blocked.find((b) => b.specPath.includes("aio-do-separacao-documental-tecnica-orca")) ||
    blocked.find((b) => b.specPath.includes("aio-global-portfolio-technical-backlog-orca"));
  assert.ok(orcaLocal, "espera um spec ORCA_LOCAL na fila blocked");
  assert.equal(orcaLocal.reason, "orca-local-only-aio-agent-bridge");
  assert.equal(orca.length, 0, "nenhuma spec ORCA_LOCAL deve cair na fila orca do canal 1");
});

// Espec sem execution_target explícito: deve ir para blocked (rota explícita ao canal 2), nunca para orca (canal 1).
test("dispatch-claim blocks specs without explicit destination", async () => {
  const { blocked, orca } = collectPending();
  const noTarget = blocked.find((b) => b.reason === "no-explicit-destination-route-to-canal-2");
  assert.ok(noTarget, "espera ao menos um spec sem destino explícito na fila blocked");
  assert.equal(orca.length, 0, "nenhuma spec sem destino explícito deve cair na fila orca do canal 1");
});
