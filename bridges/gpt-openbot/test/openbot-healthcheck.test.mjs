import test from "node:test";
import assert from "node:assert/strict";
import {
  FALLBACK_ROSTER,
  COMMUNICATION_TARGETS,
  parsePong,
  parseCliList,
  collectEvidence,
  planCommunicationTests,
  classifyCommunication,
  buildAgents,
  overallStatus,
  exitCodeForStatus,
  diagnoseFlow,
  deriveCeoConfirmation,
  collectStructuredHttp202Evidence,
  collectStructuredSkippedCounts,
  buildReport,
  renderMarkdown,
} from "../scripts/openbot-healthcheck.mjs";

// Synthetic fixtures shaped like the recorded Fase 2B / AG-04 evidence.
const FAKE = (hex) => `agent-${hex}`;
function fase2bResult() {
  return {
    spec_id: "fase2b-validar-turnos-nativos-multiagente-roster-2026-12-16",
    executor: "AG-21 via gpt-spec-watch",
    finished_at: "2026-12-16T00:18:32Z",
    evidence: {
      list_agents_check: {
        timestamp_utc: "2026-12-16T00:18:00Z",
        results: Object.fromEntries(COMMUNICATION_TARGETS.map((c) => [c, { status: "ready", queuedMessages: 0 }])),
      },
      pings_sent: COMMUNICATION_TARGETS.map((c) => ({
        target: c,
        agent_id: "agent-00000000-0000-4000-8000-000000000000",
        message_id: "11111111-1111-4111-8111-111111111111",
        delivery_id: "22222222-2222-4222-8222-222222222222",
        status: "queued",
        response_status: "pending",
        validation_status: "PARTIAL",
      })),
    },
  };
}
function ag04Result() {
  const id = FAKE("e6fbad16-922b-4efa-b4be-99aae729da6a");
  return {
    spec_id: "openbot-ping-controlado-ag04-2026-12-15",
    executor: "AG-21 via gpt-spec-watch",
    finished_at: "2026-12-15T14:59:37Z",
    evidence: {
      pong: `PONG | AG-04 | ${id} | 2026-12-15T14:58:54Z`,
      target_agent_id: id,
      send_message_id: "33333333-3333-4333-8333-333333333333",
      reply_message_id: "44444444-4444-4444-8444-444444444444",
    },
  };
}

test("parsePong: accepts canonical format, rejects near-misses", () => {
  const id = FAKE("e6fbad16-922b-4efa-b4be-99aae729da6a");
  assert.deepEqual(parsePong(`PONG | AG-04 | ${id} | 2026-12-15T14:58:54Z`), {
    code: "AG-04", agentId: id, timestamp: "2026-12-15T14:58:54Z", raw: `PONG | AG-04 | ${id} | 2026-12-15T14:58:54Z`,
  });
  assert.equal(parsePong(`pong | AG-04 | ${id} | 2026-12-15T14:58:54Z`), null);
  assert.equal(parsePong("PONG AG-04"), null);
  assert.equal(parsePong(null), null);
  assert.equal(parsePong(42), null);
});

test("parseCliList: array and wrapped shapes, junk tolerated", () => {
  const id = FAKE("0512d340-7f34-41af-9b5b-eaad34e7a7f8");
  assert.deepEqual(parseCliList(JSON.stringify([{ id }, { agentId: "not-an-agent-id" }, { name: "no-id" }])), [id]);
  assert.deepEqual(parseCliList(JSON.stringify({ agents: [{ agent_id: id }] })), [id]);
  assert.deepEqual(parseCliList("not json"), []);
  assert.deepEqual(parseCliList(""), []);
});

test("collectEvidence: Fase 2B pings are queued/pending; AG-04 reply verified", () => {
  const byCode = collectEvidence([
    { data: fase2bResult(), file: "results/fase2b.json" },
    { data: ag04Result(), file: "results/ag04.json" },
  ]);
  for (const code of COMMUNICATION_TARGETS) {
    assert.equal(byCode.get(code).sent.length, 1, code);
    assert.equal(byCode.get(code).replies.length, 0, code);
    assert.equal(byCode.get(code).presence[0].status, "ready", code);
  }
  assert.equal(byCode.get("AG-04").replies.length, 1);
  assert.equal(byCode.get("AG-04").replies[0].verified, true);
  assert.equal(byCode.get("AG-21").coordinator.length, 1);
});

test("dedupe plan: nothing is resent; AG-04 never repeated; no-CLI blocks eligible", () => {
  const byCode = collectEvidence([
    { data: fase2bResult(), file: "results/fase2b.json" },
    { data: ag04Result(), file: "results/ag04.json" },
  ]);
  const codes = FALLBACK_ROSTER.map((r) => r.code);
  const planNow = planCommunicationTests(codes, byCode, { cliAvailable: false });
  const by = Object.fromEntries(planNow.map((p) => [p.code, p]));
  for (const code of COMMUNICATION_TARGETS) assert.equal(by[code].decision, "SKIP_ALREADY_SENT_REPLY_PENDING", code);
  assert.equal(by["AG-04"].decision, "SKIP_NEVER_REPEAT");
  for (const p of planNow) assert.equal(p.action, "never-send", p.code);
  const fresh = planCommunicationTests(codes, new Map(), { cliAvailable: false });
  assert.ok(fresh.filter((p) => p.code !== "AG-04").every((p) => p.decision === "BLOCKED_NO_RUNTIME_ACCESS"));
  const freshCli = planCommunicationTests(codes, new Map(), { cliAvailable: true });
  assert.equal(freshCli.find((p) => p.code === "AG-01").decision, "ELIGIBLE_AFTER_LIVE_READBACK");
});

test("classification: queued-without-reply is PARTIAL, own PONG is VERIFIED", () => {
  const byCode = collectEvidence([
    { data: fase2bResult(), file: "results/fase2b.json" },
    { data: ag04Result(), file: "results/ag04.json" },
  ]);
  const pending = classifyCommunication("AG-01", byCode.get("AG-01"));
  assert.equal(pending.classification, "PARTIAL_SENT_QUEUED_REPLY_PENDING");
  assert.equal(pending.stages.SENT, true);
  assert.equal(pending.stages.QUEUED, true);
  assert.equal(pending.stages.REPLIED, false);
  assert.equal(pending.stages.VERIFIED, false);
  const verified = classifyCommunication("AG-04", byCode.get("AG-04"));
  assert.equal(verified.classification, "VERIFIED");
  assert.equal(verified.stages.REPLIED, true);
  assert.equal(verified.stages.VERIFIED, true);
  assert.equal(classifyCommunication("AG-21", byCode.get("AG-21")).classification, "COORDINATOR_EVIDENCED");
  assert.equal(classifyCommunication("AG-99", undefined).classification, "NOT_VERIFIED");
});

test("overall status + exit codes: PARTIAL pending, BLOCKED without evidence/CLI, PASS only complete", () => {
  const byCode = collectEvidence([
    { data: fase2bResult(), file: "results/fase2b.json" },
    { data: ag04Result(), file: "results/ag04.json" },
  ]);
  const noCli = { available: false, listedIds: [] };
  const agents = buildAgents(FALLBACK_ROSTER, byCode, noCli);
  assert.equal(agents.length, 10);
  assert.equal(overallStatus(agents, noCli), "PARTIAL");
  assert.equal(exitCodeForStatus("PARTIAL"), 1);
  const emptyAgents = buildAgents(FALLBACK_ROSTER, new Map(), noCli);
  assert.equal(overallStatus(emptyAgents, noCli), "BLOCKED");
  assert.equal(exitCodeForStatus("BLOCKED"), 2);
  assert.equal(exitCodeForStatus("FAIL"), 2);
  assert.equal(exitCodeForStatus("PASS"), 0);
  assert.equal(agents.find((a) => a.code === "AG-01").presence.live_cli, "NOT_VERIFIED");
  // H2: without a structured validated source, never a hardcoded true.
  assert.equal(agents.find((a) => a.code === "AG-04").local_scripts.ceo_confirmation, "NOT_VERIFIED");
  assert.equal(agents.find((a) => a.code === "AG-04").local_scripts.technical_readback, "NOT_VERIFIED");
});

test("live CLI listing a missing canonical id is FAIL, not PASS", () => {
  const byCode = collectEvidence([{ data: ag04Result(), file: "results/ag04.json" }]);
  const live = { available: true, listedIds: FALLBACK_ROSTER.map((r) => r.id).filter((id) => !id.includes("e6fbad16")) };
  const agents = buildAgents(FALLBACK_ROSTER, byCode, live);
  assert.equal(agents.find((a) => a.code === "AG-04").presence.live_cli, "ABSENT_FROM_LIST");
  assert.equal(overallStatus(agents, live), "FAIL");
});

test("diagnoseFlow (H1/H4): text-only HTTP 202 mention and text-only skipped count are NOT_VERIFIED", () => {
  const flow = diagnoseFlow({
    diagnosticResult: { data: { evidence: { routine: { active: true }, note: "intervalo 3 min; ticks skipped count=6", webhook_event_received: "not_evidenced" } } },
    allResults: [{ data: { summary: "validacao E2E webhook (HTTP 202)" } }],
    workflowPresent: true,
    notifyScriptPresent: true,
    claimPresent: true,
    specIndexed: false,
    indexedPairs: 3,
  });
  // H1 regression: a mere textual mention must never evidence a historic 202.
  assert.equal(flow.webhook.historic_http202_evidenced, false);
  assert.equal(flow.webhook.historic_http202_status, "NOT_VERIFIED");
  assert.deepEqual(flow.webhook.historic_http202_evidence, []);
  assert.equal(flow.watcher.active_evidenced, true);
  assert.equal(flow.watcher.interval_3min_evidenced, true);
  // H4 regression: text-only "skipped count=6" is not counted heuristically.
  assert.equal(flow.watcher.skipped_ticks_observed, null);
  assert.equal(flow.watcher.skipped_ticks_status, "NOT_VERIFIED");
  assert.match(flow.bottleneck, /missedPolicy=skip/);
});

test("H1: only a structured numeric 202 with a traceable source counts; contradictory/invalid do not", () => {
  const valid = collectStructuredHttp202Evidence([
    { data: { spec_id: "homologacao-webhook", evidence: { webhook_delivery: { http_status: 202, delivery_id: "delivery-1" } } }, file: "results/homologacao.json" },
  ]);
  assert.equal(valid.valid.length, 1);
  assert.equal(valid.valid[0].source, "delivery-1");
  assert.equal(valid.valid[0].file, "results/homologacao.json");

  const noSource = collectStructuredHttp202Evidence([
    { data: { spec_id: "x", evidence: { webhook_delivery: { http_status: 202 } } }, file: "results/x.json" },
  ]);
  assert.equal(noSource.valid.length, 0);
  assert.equal(noSource.invalid.length, 1);

  const stringStatus = collectStructuredHttp202Evidence([
    { data: { spec_id: "x", evidence: { webhook_delivery: { http_status: "202", delivery_id: "d1" } } }, file: "results/x.json" },
  ]);
  assert.equal(stringStatus.valid.length, 0);

  const contradicted = collectStructuredHttp202Evidence([
    { data: { spec_id: "x", evidence: { webhook_delivery: { http_status: 202, delivery_id: "d1", webhook_received: "not_evidenced" } } }, file: "results/x.json" },
  ]);
  assert.equal(contradicted.valid.length, 0);
  assert.equal(contradicted.invalid.length, 1);
  assert.equal(contradicted.invalid[0].contradicted, true);

  const flow = diagnoseFlow({
    diagnosticResult: null,
    allResults: [{ data: { spec_id: "homologacao-webhook", evidence: { webhook_delivery: { status_code: 202, receipt_id: "r-9" } } }, file: "results/h.json" }],
    workflowPresent: true, notifyScriptPresent: true, claimPresent: false, specIndexed: false, indexedPairs: 0,
  });
  assert.equal(flow.webhook.historic_http202_evidenced, true);
  assert.equal(flow.webhook.historic_http202_status, "VERIFIED");
});

test("H4: structured skipped.count is read; conflicting structured values are NOT_VERIFIED", () => {
  const structured = collectStructuredSkippedCounts([
    { data: { spec_id: "diag", evidence: { routine_readback: { lastRun: { skipped: { count: 6 } } } } }, file: "results/diag.json" },
  ]);
  assert.deepEqual(structured.map((e) => e.value), [6]);
  assert.match(structured[0].path, /skipped\.count$/);

  const textOnly = collectStructuredSkippedCounts([
    { data: { spec_id: "x", evidence: { note: "ticks skipped count=6; skipped (6)" } }, file: "results/x.json" },
  ]);
  assert.equal(textOnly.length, 0);

  const conflict = diagnoseFlow({
    diagnosticResult: { data: { evidence: { a: { skipped: { count: 6 } } } }, file: "results/a.json" },
    allResults: [
      { data: { evidence: { b: { skipped_ticks: 6 } } }, file: "results/b.json" },
      { data: { evidence: { c: { skipped: { count: 4 } } } }, file: "results/c.json" },
    ],
    workflowPresent: true, notifyScriptPresent: true, claimPresent: false, specIndexed: false, indexedPairs: 0,
  });
  assert.equal(conflict.watcher.skipped_ticks_observed, null);
  assert.equal(conflict.watcher.skipped_ticks_status, "NOT_VERIFIED");
  assert.match(conflict.watcher.skipped_ticks_basis, /conflitantes/);
});

test("H2: ceo_confirmation derives only from a validated structured source field", () => {
  const specShaped = (field) => ({ approved_by_ceo: true, context: { known_facts: ["CEO confirmou Local Scripts habilitado manualmente nos dez agentes."], ...(field ? { local_scripts_ceo_confirmation: field } : {}) } });
  // Free text alone (the old known_facts sentence) never yields true.
  assert.equal(deriveCeoConfirmation(specShaped(null), "AG-04").ceo_confirmation, "NOT_VERIFIED");
  assert.equal(deriveCeoConfirmation(null, "AG-04").ceo_confirmation, "NOT_VERIFIED");
  assert.equal(deriveCeoConfirmation(undefined, "AG-04").ceo_confirmation, "NOT_VERIFIED");
  // Valid structured source.
  const confirmed = deriveCeoConfirmation(specShaped({ confirmed: true, source: "agents/specs/x.json@abcd1234", agents: ["AG-04", "AG-01"] }), "AG-04");
  assert.equal(confirmed.ceo_confirmation, true);
  assert.equal(confirmed.source, "agents/specs/x.json@abcd1234");
  // Valid structured scope not covering this code => false, not inferred.
  assert.equal(deriveCeoConfirmation(specShaped({ confirmed: true, source: "s", agents: ["AG-01"] }), "AG-04").ceo_confirmation, false);
  // Explicit validated false.
  assert.equal(deriveCeoConfirmation(specShaped({ confirmed: false, source: "s" }), "AG-04").ceo_confirmation, false);
  // Invalid shapes stay NOT_VERIFIED.
  assert.equal(deriveCeoConfirmation(specShaped({ confirmed: "true", source: "s" }), "AG-04").ceo_confirmation, "NOT_VERIFIED");
  assert.equal(deriveCeoConfirmation(specShaped({ confirmed: true, source: "  " }), "AG-04").ceo_confirmation, "NOT_VERIFIED");
  assert.equal(deriveCeoConfirmation(specShaped({ confirmed: true }), "AG-04").ceo_confirmation, "NOT_VERIFIED");
  assert.equal(deriveCeoConfirmation(specShaped({ confirmed: true, source: "s", agents: "AG-04" }), "AG-04").ceo_confirmation, "NOT_VERIFIED");
  // buildAgents flows the source through opts.
  const agents = buildAgents(FALLBACK_ROSTER, new Map(), { available: false, listedIds: [] },
    { ceoConfirmationSource: specShaped({ confirmed: true, source: "agents/specs/x.json@abcd1234" }) });
  assert.equal(agents.find((a) => a.code === "AG-04").local_scripts.ceo_confirmation, true);
});

test("H3: regeneration picks up only versioned replies; limitation is documented in the report", () => {
  const byCodeBefore = collectEvidence([
    { data: fase2bResult(), file: "results/fase2b.json" },
  ]);
  assert.equal(classifyCommunication("AG-01", byCodeBefore.get("AG-01")).classification, "PARTIAL_SENT_QUEUED_REPLY_PENDING");
  // A reply becomes visible only once it exists as a versioned result (readback).
  const id = FALLBACK_ROSTER.find((r) => r.code === "AG-01").id;
  const byCodeAfter = collectEvidence([
    { data: fase2bResult(), file: "results/fase2b.json" },
    { data: { spec_id: "reply-ag01", executor: "AG-01", evidence: { pong: `PONG | AG-01 | ${id} | 2026-12-16T02:00:00Z`, target_agent_id: id } }, file: "results/reply-ag01.json" },
  ]);
  assert.equal(classifyCommunication("AG-01", byCodeAfter.get("AG-01")).classification, "VERIFIED");
  const report = buildReport({
    generatedAt: "2026-12-16T03:00:00.000Z", specId: "s", specPath: "agents/specs/s.json", specSha: "0".repeat(40), specVersion: 1,
    commitSha: null, roster: FALLBACK_ROSTER, evidenceByCode: byCodeAfter,
    cli: { available: false, listedIds: [], listed_count: 0 },
    flow: diagnoseFlow({ diagnosticResult: null, allResults: [], workflowPresent: true, notifyScriptPresent: true, claimPresent: true, specIndexed: false, indexedPairs: 0 }),
    ag17Review: { status: "NOT_REQUESTED" }, envPresence: {},
  });
  assert.ok(report.limitations.some((l) => /H3:.*readback dos results\/\*\.json versionados/.test(l)));
  assert.ok(report.limitations.some((l) => /queued nao prova processamento/.test(l)));
});

test("buildReport + markdown: ten agents, required sections, no secret values", () => {
  const byCode = collectEvidence([
    { data: fase2bResult(), file: "results/fase2b.json" },
    { data: ag04Result(), file: "results/ag04.json" },
  ]);
  const report = buildReport({
    generatedAt: "2026-12-16T01:00:00.000Z",
    specId: "aio-openbot-healthcheck-2026-12-16",
    specPath: "agents/specs/aio-openbot-healthcheck-2026-12-16.json",
    specSha: "2b0cd5ff12f61805fd59bef7ab33902daee092a3",
    specVersion: 2,
    commitSha: "dc450bb0000000000000000000000000000000",
    roster: FALLBACK_ROSTER,
    evidenceByCode: byCode,
    cli: { available: false, listedIds: [], listed_count: 0 },
    flow: diagnoseFlow({ diagnosticResult: null, allResults: [], workflowPresent: true, notifyScriptPresent: true, claimPresent: true, specIndexed: false, indexedPairs: 0 }),
    ag17Review: { status: "NOT_REQUESTED" },
    envPresence: { OPENBOT_WEBHOOK_URL: false, OPENBOT_WEBHOOK_SECRET: false },
  });
  assert.equal(report.agents.length, 10);
  assert.equal(report.sending, "disabled_read_only_prototype");
  assert.equal(report.overall_status, "PARTIAL");
  assert.equal(report.summary_counts.verified, 1);
  assert.equal(report.summary_counts.partial_pending_reply, 8);
  const md = renderMarkdown(report);
  for (const r of FALLBACK_ROSTER) assert.ok(md.includes(r.code), r.code);
  for (const h of ["## STATUS", "## EVIDENCIA", "## FALHAS", "## ACAO IMEDIATA", "## RESPONSAVEL", "## CRITERIO DE CONCLUSAO", "## DEPENDENCIAS"]) {
    assert.ok(md.includes(h), h);
  }
  assert.ok(!md.includes("undefined"));
  assert.ok(!JSON.stringify(report).includes("ghp_"));
});
