// Channel separation guard: canal 1 (OpenBot / gpt-spec-watch) must never
// claim or return ORCA_LOCAL specs, which belong to canal 2 (AIO Agent
// Bridge / OrcaDev). Shared by verify.mjs (hard gate) and ops-status.mjs
// (operator alert), zero-dep and pure (no I/O).
//
// Historical mixing recorded before the 2026-12-16 split is explicitly
// allowlisted below with filenames. Any NEW mixing fails `npm run verify`.

export const HISTORICAL_MIXING_ALLOWLIST = new Set([
  // Claims produced by gpt-spec-watch before the ORCA_LOCAL claim guard (G5).
  "results/claims/aio-openbot-healthcheck-2026-12-16-53db11e3.json",
  "results/claims/openbot-finalizar-configuracao-dez-agentes-aio-2026-12-16-9d33a1f2.json",
  "results/claims/openbot-identificar-mecanismo-nativo-turno-agente-e-validar-dispatch-2026-12-15-d7220461.json",
  "results/claims/openbot-ping-controlado-ag04-2026-12-15-2cfd7138.json",
  // Results returned by gpt-spec-watch/AG-21 before the channel split.
  "results/aio-digital-office-resolucao-integral-pendencias-orca-2026-12-15-8d52b0b1.json",
  "results/aio-openbot-healthcheck-2026-12-16-53db11e3.json",
  "results/openbot-finalizar-runtime-dispatch-multiagente-2026-12-15-c2d58f17.json",
  "results/openbot-identificar-mecanismo-nativo-turno-agente-e-validar-dispatch-2026-12-15-d7220461.json",
  "results/openbot-ping-controlado-ag04-2026-12-15-2cfd7138.json",
  "results/validacao-funcional-individual-dez-agentes-aio-2026-12-15-91c373ad.json",
]);

export function isOrcaLocalSpec(spec) {
  return !!spec && (spec.execution_target === "ORCA_LOCAL" || spec.destination === "ORCA_LOCAL");
}

const CANAL1_PRODUCER_RE = /gpt-spec-watch/i;

/**
 * Find canal-1 claims/results targeting ORCA_LOCAL specs.
 * @param {{ specs?: Map<string, object>, claims?: Array<{file: string, data: object}>, results?: Array<{file: string, data: object}> }} input
 * @returns {Array<{kind: "claim"|"result", file: string, spec_path: string, actor: string, allowlisted: boolean}>}
 */
export function findChannelMixing({ specs = new Map(), claims = [], results = [] } = {}) {
  const violations = [];
  for (const { file, data } of claims) {
    if (!data || typeof data !== "object") continue;
    const specPath = data.spec_path;
    const actor = String(data.producer || "");
    if (!specPath || !isOrcaLocalSpec(specs.get(specPath))) continue;
    if (!CANAL1_PRODUCER_RE.test(actor)) continue;
    violations.push({
      kind: "claim",
      file,
      spec_path: specPath,
      actor,
      allowlisted: HISTORICAL_MIXING_ALLOWLIST.has(file),
    });
  }
  for (const { file, data } of results) {
    if (!data || typeof data !== "object") continue;
    const specPath = data.spec_path;
    const actor = String(data.executor || "");
    if (!specPath || !isOrcaLocalSpec(specs.get(specPath))) continue;
    if (!CANAL1_PRODUCER_RE.test(actor)) continue;
    violations.push({
      kind: "result",
      file,
      spec_path: specPath,
      actor,
      allowlisted: HISTORICAL_MIXING_ALLOWLIST.has(file),
    });
  }
  return violations;
}
