// Spec metadata guard shared by scripts/verify.mjs — zero-dep, no I/O.
// Fixing an allowlist/field rule once fixes the guard; unit coverage
// lives in test/spec-guard.test.mjs (active valid, active invalid and
// historical legacy specs).

// Legacy gaps allowlisted per file+field (WARN in verify, not FAIL).
// Editing an already-executed legacy spec would change its spec sha and
// re-queue execution, so its historical gaps stay allowlisted instead.
export const legacySpecGaps = {
  "diagnostico-ag21-2026-11-30.json": ["id", "version", "created_at"],
  "teste-recusa-fora-escopo-ag21-2026-11-30.json": ["purpose"],
  // 2026-12-15 survey: executed before the additive contract fields
  // existed. Editing them would change their spec sha and re-queue
  // execution, so the gaps are allowlisted (WARN) instead of FAIL.
  "avaliar-pendencias-aio-digital-office-capacidade-execucao-2026-12-14.json": ["status", "id", "version", "purpose", "created_at"],
  "estado-atual-e-proxima-fase-criacao-agentes-aio-2026-12-15.json": ["status"],
  "fase2b-corrigir-ag21-skills-rotinas-testes-openbot-2026-12-15.json": ["purpose", "execution_target"],
  "n4-baseline-e-primeira-entrega-funcional-aio-digital-office-2026-12-14.json": ["status", "id", "version", "purpose"],
  // Specs authored on 2026-12-15 before the execution_target rule landed:
  "auditoria-camada-historico-observabilidade-openbot-orca-2026-12-14.json": ["execution_target"],
  "fechar-fase1-roster-agentes-openbot-2026-12-14.json": ["execution_target"],
  "distribuir-rotinas-diarias-dez-agentes-sem-sobreposicao-2026-12-15.json": ["execution_target"],
  "fase2-especializar-atribuir-agentes-openbot-2026-12-15.json": ["execution_target"],
  "validacao-funcional-individual-dez-agentes-aio-2026-12-15.json": ["execution_target"],
  // Authored 2026-12-15T12:15Z without execution_target; already adjudicated
  // rejected_needs_approval (result c4b8d773, executed=false). Editing the
  // spec would change its sha and re-queue adjudication, so allowlisted.
  "uaa-sec-06-execucao-integral-orca-2026-12-15.json": ["execution_target"],
  // 2026-12-16: runtime-readback spec already executed (acc0be73,
  // result+claim done) authored without status/version/purpose. Editing
  // it would change its sha and re-queue the executed task, so the exact
  // historical gaps are allowlisted (WARN) instead of FAIL. New specs
  // keep requiring every mandatory field (diagnostico 4ae2ad07).
  "aio-openbot-healthcheck-runtime-readback-2026-12-16.json": ["status", "version", "purpose"],
  // 2026-12-17: connectivity ping spec authored 2026-12-16T20:00-04:00 without
  // execution_target, already adjudicated (result f8197e6b). Editing the spec
  // would change its sha and re-queue the executed ping, so the gap is
  // allowlisted (WARN) instead of FAIL.
  "gpt-openbot-ping-chatgpt-2026-12-16-01.json": ["execution_target"],
};

export function specFieldOk(spec, field) {
  const v = spec[field];
  if (field === "version") return typeof v === "string" || typeof v === "number";
  return typeof v === "string" && v.length > 0;
}

export function hasLegacyGap(filename, field) {
  return (legacySpecGaps[filename] || []).includes(field);
}
