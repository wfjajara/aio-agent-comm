#!/usr/bin/env node
// AIO OpenBot Healthcheck - consolidated READ-ONLY local diagnostic (prototype).
//
// One command probes (a) the local OpenBot CLI when present, (b) the canonical
// roster of ten agents from the healthcheck spec, and (c) the bridge evidence
// already recorded in results/*.json, then writes a consolidated JSON+Markdown
// report under reports/. It answers the stakeholder question "is the roster
// actually functional, or only listed?" without sending any message.
//
// Hard guarantees (spec safety + CEO order 2026-12-15):
//  - NEVER sends agent messages: communication evidence is read back from
//    existing results only (dedupe against Fase 2B / AG-04 pings).
//  - NEVER changes agents, permissions, credentials, hooks, watchers/routines.
//  - NEVER prints secret values: env presence is reported as booleans by name.
//  - Exit code is coherent: 0 PASS, 1 PARTIAL/NOT_VERIFIED, 2 FAIL/BLOCKED.
//
//   node scripts/openbot-healthcheck.mjs [--spec <path>] [--out-dir <path>]
//   powershell -File scripts/openbot-healthcheck.ps1   (single command)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseDoneKeys } from "./status-lib.mjs";

export const FALLBACK_ROSTER = [
  { code: "AG-01", id: "agent-0512d340-7f34-41af-9b5b-eaad34e7a7f8" },
  { code: "AG-02", id: "agent-9391058a-1def-4677-b21d-4120cc3d40cb" },
  { code: "AG-04", id: "agent-e6fbad16-922b-4efa-b4be-99aae729da6a" },
  { code: "AG-05", id: "agent-73949c74-6b9c-4ff1-9ffb-573d6fe0b800" },
  { code: "AG-06", id: "agent-397103c7-9a6e-480e-aaeb-a6b9a3dffb5f" },
  { code: "AG-08", id: "agent-ddc7b0dc-404d-4dcb-8047-acf713bc4197" },
  { code: "AG-09", id: "agent-7ed10491-1c88-4c9b-a6a4-16656e52ff80" },
  { code: "AG-17", id: "agent-ebe72e02-d02a-42ac-b3c9-96407ab58726" },
  { code: "AG-21", id: "agent-86cc7020-dba8-4ef1-9dbc-63a094555756" },
  { code: "AG-ORCH", id: "agent-421b6021-27cc-4b3d-a239-90a6e24c182a" },
];
export const COMMUNICATION_TARGETS = ["AG-01", "AG-02", "AG-05", "AG-06", "AG-08", "AG-09", "AG-17", "AG-ORCH"];
export const NEVER_REPEAT_CODES = ["AG-04"];
export const STAGES = ["CREATED", "SENT", "RECEIVED", "ACKED", "QUEUED", "PROCESSING", "REPLIED", "RESULT_WRITTEN", "VERIFIED"];
const PONG_RE = /^PONG \| (AG-[A-Z0-9]+) \| (agent-[0-9a-f-]{36}) \| (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)$/;
const PONG_GLOBAL_RE = /PONG \| (AG-[A-Z0-9]+) \| (agent-[0-9a-f-]{36}) \| (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)/g;

export function parsePong(text) {
  if (typeof text !== "string") return null;
  const m = text.trim().match(PONG_RE);
  if (!m) return null;
  return { code: m[1], agentId: m[2], timestamp: m[3], raw: text.trim() };
}

// Extract per-agent communication/presence evidence from ONE result@1 object.
// Tolerant by design: Fase 2B structured fields, AG-04 free-form evidence and
// coordinator results are all consumed without assuming a single shape.
export function extractEvidenceFromResult(result, sourceFile) {
  const out = [];
  const ev = (result && result.evidence) || {};
  const source = { spec_id: (result && result.spec_id) || "unknown", file: sourceFile || null };
  const push = (code, patch) => out.push({ code, source: { ...source }, ...patch });

  const listCheck = ev.list_agents_check && ev.list_agents_check.results;
  if (listCheck && typeof listCheck === "object") {
    for (const [code, info] of Object.entries(listCheck)) {
      push(code, {
        kind: "presence",
        presence: {
          status: info.status || null,
          queuedMessages: typeof info.queuedMessages === "number" ? info.queuedMessages : null,
          timestamp: ev.list_agents_check.timestamp_utc || null,
        },
      });
    }
  }
  if (Array.isArray(ev.pings_sent)) {
    for (const p of ev.pings_sent) {
      if (!p || !p.target) continue;
      push(p.target, {
        kind: "sent",
        sent: {
          message_id: p.message_id || null,
          delivery_id: p.delivery_id || null,
          status: p.status || null,
          response_status: p.response_status || null,
          validation_status: p.validation_status || null,
          agent_id: p.agent_id || null,
          timestamp: result.finished_at || null,
        },
      });
    }
  }
  if (ev.already_verified && typeof ev.already_verified === "object") {
    for (const code of Object.keys(ev.already_verified)) {
      push(code, { kind: "verified", verified: { note: String(ev.already_verified[code].evidence || "") } });
    }
  }
  const pong = parsePong(ev.pong);
  if (pong) {
    push(pong.code, {
      kind: "reply",
      reply: {
        raw: pong.raw,
        agentId: pong.agentId,
        timestamp: pong.timestamp,
        reply_message_id: ev.reply_message_id || null,
        send_message_id: ev.send_message_id || null,
        verified: !ev.target_agent_id || ev.target_agent_id === pong.agentId,
      },
    });
  }
  if (typeof ev.livre === "string") {
    for (const m of ev.livre.matchAll(PONG_GLOBAL_RE)) {
      push(m[1], {
        kind: "reply",
        reply: { raw: m[0], agentId: m[2], timestamp: m[3], reply_message_id: null, send_message_id: null, verified: false },
      });
    }
  }
  if (Array.isArray(ev.pings_sent) && ev.pings_sent.length > 0 && /AG-21/.test(String(result.executor || ""))) {
    push("AG-21", { kind: "coordinator", coordinator: { spec_id: source.spec_id, sent_count: ev.pings_sent.length } });
  }
  return out;
}

export function collectEvidence(resultsList) {
  const byCode = new Map();
  const ensure = (code) => {
    if (!byCode.has(code)) byCode.set(code, { sent: [], replies: [], verifiedNotes: [], presence: [], coordinator: [] });
    return byCode.get(code);
  };
  for (const { data, file } of resultsList) {
    for (const item of extractEvidenceFromResult(data, file)) {
      const slot = ensure(item.code);
      if (item.kind === "sent") slot.sent.push({ ...item.sent, source: item.source });
      else if (item.kind === "reply") {
        if (!slot.replies.some((r) => r.raw === item.reply.raw)) slot.replies.push({ ...item.reply, source: item.source });
      } else if (item.kind === "verified") slot.verifiedNotes.push({ ...item.verified, source: item.source });
      else if (item.kind === "presence") slot.presence.push({ ...item.presence, source: item.source });
      else if (item.kind === "coordinator") slot.coordinator.push({ ...item.coordinator, source: item.source });
    }
  }
  return byCode;
}
// Dedupe plan: decided ONLY from recorded evidence. The prototype never
// sends; an ELIGIBLE decision still requires a live CLI readback elsewhere.
export function planCommunicationTests(codes, evidenceByCode, opts = {}) {
  const cliAvailable = Boolean(opts.cliAvailable);
  return codes.map((code) => {
    const ev = evidenceByCode.get(code);
    const verified = Boolean(ev && (ev.verifiedNotes.length > 0 || ev.replies.some((r) => r.verified)));
    if (NEVER_REPEAT_CODES.includes(code)) {
      return { code, decision: "SKIP_NEVER_REPEAT", action: "never-send", reason: "AG-04 already replied to a controlled ping (2026-12-15); spec policy excludes it from new rounds", source: ev ? sourcesOf(ev) : [] };
    }
    if (verified) {
      return { code, decision: "SKIP_ALREADY_VERIFIED", action: "never-send", reason: "recorded PONG reply from the agent itself", source: sourcesOf(ev) };
    }
    if (ev && ev.sent.length > 0) {
      return { code, decision: "SKIP_ALREADY_SENT_REPLY_PENDING", action: "never-send", reason: "one ping already sent and queued (Fase 2B 2026-12-16); resending would duplicate the test", source: sourcesOf(ev) };
    }
    if (!cliAvailable) {
      return { code, decision: "BLOCKED_NO_RUNTIME_ACCESS", action: "never-send", reason: "no local OpenBot CLI in this environment; run on the CEO PC where openbot-cli is installed and re-audit evidence first", source: [] };
    }
    return { code, decision: "ELIGIBLE_AFTER_LIVE_READBACK", action: "manual-controlled-send-only", reason: "no prior send/reply evidence found and CLI available; still requires fresh dedupe readback before any send", source: [] };
  });
}
function sourcesOf(ev) {
  const seen = new Set();
  const out = [];
  for (const item of [...ev.sent, ...ev.replies, ...ev.verifiedNotes]) {
    const key = `${item.source.spec_id}|${item.source.file}`;
    if (!seen.has(key)) { seen.add(key); out.push(item.source); }
  }
  return out;
}

export function classifyCommunication(code, ev) {
  const stages = Object.fromEntries(STAGES.map((s) => [s, false]));
  if (!ev) return { stages, classification: "NOT_VERIFIED" };
  if (ev.sent.length > 0) {
    stages.CREATED = true;
    stages.SENT = true;
    stages.QUEUED = ev.sent.some((s) => s.status === "queued");
    stages.ACKED = stages.QUEUED;
    stages.RESULT_WRITTEN = true;
  }
  if (ev.replies.length > 0) {
    stages.REPLIED = true;
    stages.RECEIVED = true;
  }
  const verified = ev.verifiedNotes.length > 0 || ev.replies.some((r) => r.verified);
  if (verified && ev.replies.length > 0) stages.VERIFIED = true;
  let classification;
  if (code === "AG-21" && ev.coordinator.length > 0) classification = "COORDINATOR_EVIDENCED";
  else if (stages.VERIFIED) classification = "VERIFIED";
  else if (ev.replies.length > 0) classification = "REPLIED_UNVALIDATED";
  else if (ev.sent.length > 0) classification = "PARTIAL_SENT_QUEUED_REPLY_PENDING";
  else classification = "NOT_VERIFIED";
  if (code === "AG-21" && ev.coordinator.length > 0) stages.RESULT_WRITTEN = true;
  return { stages, classification };
}

// H2 (AG-17): CEO confirmation must come from a STRUCTURED, validated,
// versioned source field - never a hardcoded boolean and never inferred
// from free text (e.g. a known_facts sentence). Expected shape (either at
// the top level of the source object or under `context`):
//   local_scripts_ceo_confirmation: {
//     confirmed: true|false,          // strictly boolean
//     source: "spec <path>@<sha8> ...", // non-empty string (traceable origin)
//     agents: ["AG-01", ...]          // optional; scope when present
//   }
// Absent, malformed or unverifiable source => "NOT_VERIFIED" (conservative
// default). An explicit validated `confirmed: false`, or a valid agents
// scope not covering this code, yields `false`.
export function deriveCeoConfirmation(source, code) {
  const notVerified = (basis) => ({ ceo_confirmation: "NOT_VERIFIED", basis, source: null });
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    return notVerified("sem fonte estruturada de confirmacao do CEO (local_scripts_ceo_confirmation ausente)");
  }
  const c = source.local_scripts_ceo_confirmation ?? source.context?.local_scripts_ceo_confirmation ?? null;
  if (!c || typeof c !== "object" || Array.isArray(c)) {
    return notVerified("campo estruturado local_scripts_ceo_confirmation ausente ou invalido; texto livre nao e inferido");
  }
  if (typeof c.source !== "string" || !c.source.trim()) {
    return notVerified("fonte estruturada sem campo source nao-vazio rastreavel");
  }
  if (typeof c.confirmed !== "boolean") {
    return notVerified("fonte estruturada sem confirmed estritamente booleano");
  }
  if (c.agents !== undefined) {
    if (!Array.isArray(c.agents) || !c.agents.every((a) => typeof a === "string" && a.trim())) {
      return notVerified("escopo agents da fonte estruturada invalido (esperado lista de codigos)");
    }
    if (code && !c.agents.includes(code)) {
      return { ceo_confirmation: false, basis: `confirmacao estruturada nao abrange ${code}`, source: c.source.trim() };
    }
  }
  return {
    ceo_confirmation: c.confirmed,
    basis: c.confirmed
      ? "confirmacao do CEO derivada de campo estruturado validado na fonte versionada"
      : "fonte estruturada validada registra confirmacao do CEO como falsa",
    source: c.source.trim(),
  };
}

export function buildAgents(roster, evidenceByCode, live, opts = {}) {
  const cliAvailable = Boolean(live && live.available);
  const listed = cliAvailable ? new Set(live.listedIds || []) : null;
  return roster.map(({ code, id }) => {
    const ev = evidenceByCode.get(code) || null;
    const comm = classifyCommunication(code, ev);
    const hasEvidence = Boolean(ev && (ev.sent.length || ev.replies.length || ev.presence.length || ev.coordinator.length || ev.verifiedNotes.length));
    return {
      code,
      id,
      presence: {
        live_cli: !cliAvailable ? "NOT_VERIFIED" : listed.has(id) ? "LISTED" : "ABSENT_FROM_LIST",
        note: !cliAvailable
          ? "openbot-cli nao disponivel neste ambiente; presenca ao vivo nao verificada"
          : listed.has(id)
            ? "id presente na listagem; listagem nao prova disponibilidade funcional"
            : "id canonico ausente da listagem ao vivo",
        historical: ev ? ev.presence : [],
      },
      local_scripts: (() => {
        const ceo = deriveCeoConfirmation(opts.ceoConfirmationSource, code);
        return {
          ceo_confirmation: ceo.ceo_confirmation,
          ceo_confirmation_basis: ceo.basis,
          ceo_confirmation_source: ceo.source,
          basis: ceo.basis,
          technical_readback: "NOT_VERIFIED",
        };
      })(),
      configuration: {
        status: "NOT_VERIFIED",
        detail: "provider/modelo, reasoning, access, permissions, MCPs, skills, rotinas e backups exigem readback ao vivo do runtime; nao presumidos a partir de evidencia historica",
      },
      communication: {
        stages: comm.stages,
        classification: comm.classification,
        sent: ev ? ev.sent : [],
        replies: ev ? ev.replies : [],
      },
      dedupe: planCommunicationTests([code], evidenceByCode, { cliAvailable })[0],
      has_evidence: hasEvidence,
    };
  });
}

export function overallStatus(agents, live) {
  const cliAvailable = Boolean(live && live.available);
  if (cliAvailable && agents.some((a) => a.presence.live_cli === "ABSENT_FROM_LIST")) return "FAIL";
  if (cliAvailable && agents.every((a) => a.communication.classification === "VERIFIED" || a.communication.classification === "COORDINATOR_EVIDENCED")) return "PASS";
  if (!cliAvailable && agents.every((a) => !a.has_evidence)) return "BLOCKED";
  return "PARTIAL";
}

export function exitCodeForStatus(status) {
  if (status === "PASS") return 0;
  if (status === "FAIL" || status === "BLOCKED") return 2;
  return 1;
}

// Recursive walker over parsed JSON values (never over serialized text):
// paths are kept so every structured finding stays traceable to its file.
function walkStructured(node, trail, depth, visit) {
  if (!node || typeof node !== "object" || depth > 10) return;
  if (Array.isArray(node)) {
    node.forEach((v, i) => walkStructured(v, [...trail, String(i)], depth + 1, visit));
    return;
  }
  visit(node, trail);
  for (const [k, v] of Object.entries(node)) walkStructured(v, [...trail, k], depth + 1, visit);
}
function dedupeEvidence(items) {
  const seen = new Set();
  return items.filter((it) => {
    const key = `${it.file || ""}|${it.spec_id || ""}|${it.path}|${JSON.stringify(it.value)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// H1 (AG-17): a historic HTTP 202 is evidenced ONLY by a structured record:
// a numeric 202 under an explicit status key (http_status / status_code /
// webhook_http_status / http202_status) in the same object as a traceable
// source field (source / receipt_id / delivery_id / run_id /
// webhook_receipt_id), with no sibling received/evidence contradiction.
// Mere textual mentions of "HTTP 202" never count, and a string "202" is
// invalid. Anything else => NOT_VERIFIED (conservative default).
const HTTP202_STATUS_KEYS = new Set(["http_status", "status_code", "webhook_http_status", "http202_status"]);
const HTTP202_SOURCE_KEYS = ["source", "receipt_id", "delivery_id", "run_id", "webhook_receipt_id"];
export function collectStructuredHttp202Evidence(resultsList) {
  const valid = [];
  const invalid = [];
  for (const item of resultsList || []) {
    const data = item?.data || {};
    const file = item?.file || null;
    const specId = data.spec_id || null;
    walkStructured(data, [], 0, (node, trail) => {
      for (const [k, v] of Object.entries(node)) {
        if (!HTTP202_STATUS_KEYS.has(k.toLowerCase()) || typeof v !== "number") continue;
        if (v !== 202) continue;
        const sourceKey = HTTP202_SOURCE_KEYS.find((f) => typeof node[f] === "string" && node[f].trim());
        const contradicted = Object.entries(node).some(([sk, sv]) =>
          /(received|evidenced)/i.test(sk) && (sv === false || sv === "not_evidenced" || sv === "NOT_VERIFIED"));
        const rec = {
          file, spec_id: specId, path: [...trail, k].join("."),
          value: 202,
          source: sourceKey ? node[sourceKey].trim() : null,
          source_field: sourceKey || null,
          contradicted,
        };
        if (sourceKey && !contradicted) valid.push(rec); else invalid.push(rec);
      }
    });
  }
  return { valid: dedupeEvidence(valid), invalid: dedupeEvidence(invalid) };
}

// H4 (AG-17): skipped ticks are read ONLY from structured numeric fields:
// `skipped: { count: <int> }` or a numeric skipped_ticks / ticks_skipped /
// skipped_count / skipped_ticks_observed field. Text-only sources are NOT
// counted heuristically => NOT_VERIFIED. Conflicting structured values
// also => NOT_VERIFIED instead of an arbitrary max.
const SKIPPED_NUMERIC_KEYS = new Set(["skipped_ticks", "ticks_skipped", "skipped_count", "skipped_ticks_observed"]);
export function collectStructuredSkippedCounts(resultsList) {
  const out = [];
  for (const item of resultsList || []) {
    const data = item?.data || {};
    const file = item?.file || null;
    const specId = data.spec_id || null;
    walkStructured(data, [], 0, (node, trail) => {
      for (const [k, v] of Object.entries(node)) {
        if (k === "skipped" && v && typeof v === "object" && !Array.isArray(v)
            && typeof v.count === "number" && Number.isInteger(v.count) && v.count >= 0) {
          out.push({ file, spec_id: specId, path: [...trail, k, "count"].join("."), value: v.count });
        } else if (SKIPPED_NUMERIC_KEYS.has(k) && typeof v === "number" && Number.isInteger(v) && v >= 0) {
          out.push({ file, spec_id: specId, path: [...trail, k].join("."), value: v });
        }
      }
    });
  }
  return dedupeEvidence(out);
}

// Flow diagnosis from recorded evidence only. HTTP 202/queued is acceptance,
// never processing proof (spec known_facts); the watcher bottleneck is the
// documented serialization of long runs in the producer chat.
export function diagnoseFlow(diag) {
  const diagText = JSON.stringify(diag.diagnosticResult?.data || {});
  const resultsForFlow = [
    ...(diag.diagnosticResult ? [diag.diagnosticResult] : []),
    ...(diag.allResults || []),
  ];
  const http202 = collectStructuredHttp202Evidence(resultsForFlow);
  const http202Evidenced = http202.valid.length > 0;
  const skippedEvidence = collectStructuredSkippedCounts(resultsForFlow);
  const skippedValues = [...new Set(skippedEvidence.map((e) => e.value))];
  const skippedObserved = skippedValues.length === 1 ? skippedValues[0] : null;
  return {
    webhook: {
      workflow_present: Boolean(diag.workflowPresent),
      notify_script_present: Boolean(diag.notifyScriptPresent),
      historic_http202_evidenced: http202Evidenced,
      historic_http202_status: http202Evidenced ? "VERIFIED" : "NOT_VERIFIED",
      historic_http202_evidence: http202.valid,
      historic_http202_basis: http202Evidenced
        ? "registro estruturado numerico 202 com fonte rastreavel (mencao textual ignorada)"
        : "nenhum registro estruturado valido de HTTP 202; mencoes textuais e registros sem fonte/contraditorios nao contam",
      note: "202 comprova aceitacao pelo hook (ACK), nao processamento pelo agente",
    },
    watcher: {
      active_evidenced: /"active"\s*:\s*true|active=true/.test(diagText),
      interval_3min_evidenced: /3\s*min/.test(diagText),
      skipped_ticks_observed: skippedObserved,
      skipped_ticks_status: skippedObserved !== null ? "VERIFIED" : "NOT_VERIFIED",
      skipped_ticks_evidence: skippedEvidence,
      skipped_ticks_basis: skippedObserved !== null
        ? "contagem lida de campo numerico estruturado (skipped.count ou equivalente)"
        : (skippedValues.length > 1
          ? `valores estruturados conflitantes (${skippedValues.join(", ")}); nenhuma contagem assumida`
          : "nenhum campo numerico estruturado de ticks skipped; texto livre nao e contado por heuristica"),
      routine_id: (diagText.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/) || [])[0] || null,
      note: "missedPolicy=skip: ticks durante run longo sao pulados; gargalo e serializacao no chat do produtor",
    },
    claims_and_status: {
      this_spec_claimed: Boolean(diag.claimPresent),
      this_spec_indexed: Boolean(diag.specIndexed),
      indexed_pairs: diag.indexedPairs ?? null,
    },
    bottleneck: "webhook ACK != execucao: quem processa e o polling gpt-spec-watch (AG-21, 3 min); runs longos fazem ticks seguintes serem skipped (missedPolicy=skip) e o hook fica atras do turno em andamento. Correcao operacional futura (fora deste escopo read-only): turnos curtos no chat-produtor e/ou intervalo menor aprovado pelo CEO.",
    sources: [
      "results/diagnostico-execucao-gpt-spec-watch-e-fase2b-2026-12-16-89450956.json",
      "results/fase2b-validar-turnos-nativos-multiagente-roster-2026-12-16-80e0616f.json",
      "results/aio-openbot-healthcheck-2026-12-16-53db11e3.json",
    ],
  };
}
export function parseCliList(stdout) {
  try {
    const data = JSON.parse(String(stdout || ""));
    const arr = Array.isArray(data) ? data : data.agents || (data.data && data.data.agents) || [];
    if (!Array.isArray(arr)) return [];
    return arr.map((a) => a && (a.id || a.agentId || a.agent_id)).filter((x) => typeof x === "string" && x.startsWith("agent-"));
  } catch {
    return [];
  }
}

// Probe only confirmed commands (--version, list --json), with timeout.
// Returns availability evidence; never reads or prints credential values.
export function probeCli(runner, platform) {
  platform = platform || process.platform;
  const run = runner || ((cmd, args) => spawnSync(cmd, args, { encoding: "utf8", timeout: 15000, shell: false }));
  const candidates = platform === "win32" ? ["openbot-cli.cmd", "openbot-cli"] : ["openbot-cli", "openbot"];
  for (const cmd of candidates) {
    let ver;
    try { ver = run(cmd, ["--version"]); } catch { continue; }
    if (!ver || ver.error || ver.status !== 0) continue;
    const versionLine = String(ver.stdout || ver.stderr || "").split(/\r?\n/).map((s) => s.trim()).find(Boolean) || "";
    let list = null;
    try { list = run(cmd, ["list", "--json"]); } catch {}
    const listedIds = list && list.status === 0 ? parseCliList(list.stdout) : [];
    return {
      available: true,
      command: cmd,
      version: versionLine.slice(0, 200) || null,
      version_exit: ver.status,
      list_exit: list ? list.status : null,
      listed_count: listedIds.length,
      listed_ids: listedIds,
    };
  }
  // Fallback: CLI not on PATH and has no --version -> probe the absolute
  // openbot-cli.mjs via node using `list --json` as the availability check.
  const mjsPath = platform === "win32"
    ? "C:\\Users\\WFJA\\AppData\\Local\\Programs\\OpenBot\\resources\\cli\\openbot-cli.mjs"
    : null;
  if (mjsPath && fs.existsSync(mjsPath)) {
    let list = null;
    try { list = run("node", [mjsPath, "list", "--json"]); } catch {}
    if (list && !list.error && list.status === 0) {
      const listedIds = parseCliList(list.stdout);
      return {
        available: true,
        command: `node ${mjsPath}`,
        version: null,
        version_exit: null,
        list_exit: 0,
        listed_count: listedIds.length,
        listed_ids: listedIds,
      };
    }
  }
  return { available: false, attempted: candidates, version: null, version_exit: null, list_exit: null, listed_count: 0, listed_ids: [] };
}

export function buildReport(input) {
  const agents = buildAgents(input.roster, input.evidenceByCode, input.cli, { ceoConfirmationSource: input.ceoConfirmationSource });
  const liveMatch = input.cli && input.cli.available
    ? input.roster.every((r) => (input.cli.listedIds || []).includes(r.id))
    : null;
  const status = overallStatus(agents, input.cli);
  return {
    schema: "aio-openbot-healthcheck/report@1",
    generated_at: input.generatedAt,
    spec: { id: input.specId, path: input.specPath, sha: input.specSha, sha8: (input.specSha || "").slice(0, 8), version: input.specVersion ?? null },
    commit_sha: input.commitSha || null,
    sending: "disabled_read_only_prototype",
    environment: {
      platform: input.platform || process.platform,
      node: input.nodeVersion || process.version,
      live_runtime_access: input.cli && input.cli.available ? "CLI_AVAILABLE" : "BLOCKED",
    },
    cli: {
      available: Boolean(input.cli && input.cli.available),
      command: (input.cli && input.cli.command) || null,
      version: (input.cli && input.cli.version) || null,
      version_exit: (input.cli && input.cli.version_exit) ?? null,
      list_exit: (input.cli && input.cli.list_exit) ?? null,
      listed_count: (input.cli && input.cli.listed_count) || 0,
      canonical_live_match: liveMatch,
      env_presence_by_name_only: input.envPresence || {},
      note: input.cli && input.cli.available
        ? "CLI local respondeu; listagem nao prova disponibilidade funcional dos agentes"
        : "openbot-cli nao encontrado neste ambiente (esperado fora do PC do CEO); executar o mesmo comando la para readback ao vivo",
    },
    roster_size: agents.length,
    agents,
    flow: input.flow,
    ag17_review: input.ag17Review || { status: "NOT_REQUESTED" },
    summary_counts: {
      verified: agents.filter((a) => a.communication.classification === "VERIFIED").length,
      partial_pending_reply: agents.filter((a) => a.communication.classification === "PARTIAL_SENT_QUEUED_REPLY_PENDING").length,
      coordinator_evidenced: agents.filter((a) => a.communication.classification === "COORDINATOR_EVIDENCED").length,
      not_verified_communication: agents.filter((a) => a.communication.classification === "NOT_VERIFIED").length,
      never_send_decisions: agents.filter((a) => a.dedupe.action === "never-send").length,
    },
    limitations: [
      "Sem openbot-cli neste ambiente: presenca ao vivo, Local Scripts (readback tecnico), provider/modelo e demais configuracoes ficam NOT_VERIFIED; confirmacao do CEO so consta como true/false com fonte estruturada validada (local_scripts_ceo_confirmation) e, sem ela, fica NOT_VERIFIED",
      "H3: este relatorio e um snapshot por readback dos results/*.json versionados no instante da geracao, sem rede nem novos pings; respostas nao versionadas nao aparecem e queued nao prova processamento, por isso o status segue PARTIAL ate respostas propria serem incorporadas como evidencia versionada",
      "Respostas PONG dos 8 alvos da Fase 2B seguem pendentes nos resultados; comunicacao deles e PARTIAL, nao PASS",
      "AG-21 nao se autoavalia: revisao independente do AG-17 foi solicitada via spec propria; parecer nao e presumido",
      "Nenhuma mensagem foi enviada por este prototipo; decisao de envio exige nova auditoria de dedupe com readback ao vivo",
    ],
    overall_status: status,
    exit_code: exitCodeForStatus(status),
  };
}

function stageSummary(stages) {
  return STAGES.filter((s) => stages[s]).join(",") || "-";
}

export function renderMarkdown(report) {
  const lines = [];
  lines.push(`# AIO OpenBot Healthcheck - ${report.generated_at.slice(0, 10)}`);
  lines.push("");
  lines.push(`- Gerado (UTC): ${report.generated_at}`);
  lines.push(`- STATUS GERAL: **${report.overall_status}** (exit ${report.exit_code})`);
  lines.push(`- Spec: ${report.spec.path}@${report.spec.sha8} (v${report.spec.version})`);
  lines.push(`- Commit do prototipo no momento da execucao: ${report.commit_sha ? report.commit_sha.slice(0, 8) : "-"}`);
  lines.push(`- Envio de mensagens: **desativado** (prototipo somente-leitura; dedupe sobre evidencia existente)`);
  lines.push("");
  lines.push("## Resumo executivo");
  lines.push("");
  lines.push(`CLI local disponivel: ${report.cli.available ? "sim" : "nao"}${report.cli.version ? ` (${report.cli.version})` : ""}. Agentes verificados por resposta propria: ${report.summary_counts.verified}/10. Parciais (ping enviado, resposta pendente): ${report.summary_counts.partial_pending_reply}. Coordenador evidenciado: ${report.summary_counts.coordinator_evidenced}.`);
  lines.push("");
  lines.push("## Matriz dos dez agentes");
  lines.push("");
  lines.push("| Agente | ID | Presenca ao vivo | Local Scripts (CEO / tecnico) | Comunicacao | Estagios | Dedupe |");
  lines.push("|---|---|---|---|---|---|---|");
  for (const a of report.agents) {
    lines.push(`| ${a.code} | ${a.id} | ${a.presence.live_cli} | ${a.local_scripts.ceo_confirmation === true ? "sim" : String(a.local_scripts.ceo_confirmation)} / ${a.local_scripts.technical_readback} | ${a.communication.classification} | ${stageSummary(a.communication.stages)} | ${a.dedupe.decision} |`);
  }
  lines.push("");
  lines.push("## Fluxo hook / watcher e gargalo");
  lines.push("");
  lines.push(`- Webhook: workflow presente=${report.flow.webhook.workflow_present}, script presente=${report.flow.webhook.notify_script_present}, HTTP 202 historico evidenciado=${report.flow.webhook.historic_http202_evidenced}.`);
  lines.push(`- Watcher: ativo evidenciado=${report.flow.watcher.active_evidenced}, intervalo 3 min evidenciado=${report.flow.watcher.interval_3min_evidenced}, ticks pulados observados=${report.flow.watcher.skipped_ticks_observed ?? "-"}.`);
  lines.push(`- Gargalo: ${report.flow.bottleneck}`);
  lines.push("");
  lines.push("## Revisao independente AG-17");
  lines.push("");
  lines.push(`- Status: ${report.ag17_review.status}${report.ag17_review.spec_path ? ` via ${report.ag17_review.spec_path}@${(report.ag17_review.spec_sha || "").slice(0, 8)}` : ""}. Parecer nao presumido; AG-21 nao revisa a propria execucao.`);
  lines.push("");
  lines.push("## Limitacoes");
  lines.push("");
  for (const lim of report.limitations) lines.push(`- ${lim}`);
  lines.push("");
  lines.push("## STATUS");
  lines.push("");
  lines.push(`- ${report.overall_status}`);
  lines.push("");
  lines.push("## EVIDENCIA");
  lines.push("");
  lines.push(`- Relatorio JSON: reports/openbot-healthcheck-${report.generated_at.slice(0, 10)}.json`);
  lines.push(`- Spec SHA: ${report.spec.sha}`);
  lines.push(`- Fontes: results/fase2b-validar-turnos-nativos-multiagente-roster-2026-12-16-80e0616f.json; results/openbot-ping-controlado-ag04-2026-12-15-2cfd7138.json; results/diagnostico-execucao-gpt-spec-watch-e-fase2b-2026-12-16-89450956.json`);
  lines.push("");
  lines.push("## FALHAS");
  lines.push("");
  if (report.overall_status === "PASS") lines.push("- Nenhuma falha no escopo verificado.");
  else lines.push(`- Status geral ${report.overall_status}: ver matriz (respostas pendentes e/ou readback ao vivo indisponivel neste ambiente).`);
  lines.push("");
  lines.push("## ACAO IMEDIATA");
  lines.push("");
  lines.push("- Executar o mesmo comando no PC com openbot-cli instalado para o readback ao vivo; aguardar respostas PONG da Fase 2B sem reenviar pings; cobrar parecer do AG-17 sobre este relatorio.");
  lines.push("");
  lines.push("## RESPONSAVEL");
  lines.push("");
  lines.push("- Operador local (Orca/OpenCode) executa e versiona; AG-17 revisa independentemente; CEO decide qualquer mudanca de configuracao.");
  lines.push("");
  lines.push("## CRITERIO DE CONCLUSAO");
  lines.push("");
  lines.push("- PASS exige CLI ao vivo com os dez IDs canonicos, resposta propria verificada por agente, fluxo diagnosticado e revisao AG-17 registrada. PARTIAL permanece ate isso.");
  lines.push("");
  lines.push("## DEPENDENCIAS");
  lines.push("");
  lines.push("- openbot-cli no ambiente de execucao; respostas assincronas dos agentes; parecer do AG-17 via spec de revisao.");
  lines.push("");
  lines.push("## Recuperacao");
  lines.push("");
  lines.push("- Se exit=2 (FAIL/BLOCKED): confirmar instalacao/login local da CLI e rodar novamente no ambiente correto. Se exit=1 (PARTIAL): nao reenviar pings; consultar STATUS/results e o parecer AG-17.");
  lines.push("");
  return lines.join("\n");
}
export function scanResults(resultsDir) {
  const files = fs.existsSync(resultsDir) ? fs.readdirSync(resultsDir).filter((f) => f.endsWith(".json")).sort() : [];
  const results = [];
  let parseErrors = 0;
  for (const f of files) {
    try {
      results.push({ data: JSON.parse(fs.readFileSync(path.join(resultsDir, f), "utf8")), file: `results/${f}` });
    } catch {
      parseErrors++;
    }
  }
  return { results, parseErrors };
}

function gitOut(root, args) {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8", timeout: 60000, shell: false });
  return r.status === 0 ? String(r.stdout || "").trim() : "";
}

export function main(argv) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const args = argv || process.argv.slice(2);
  const argVal = (name, dflt) => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
  };
  const specPath = argVal("--spec", "agents/specs/aio-openbot-healthcheck-2026-12-16.json");
  const outDirRel = argVal("--out-dir", "reports");
  let spec = {};
  let roster = FALLBACK_ROSTER;
  try {
    spec = JSON.parse(fs.readFileSync(path.join(root, specPath), "utf8"));
    if (Array.isArray(spec.context?.canonical_roster) && spec.context.canonical_roster.length) roster = spec.context.canonical_roster;
  } catch {}

  const specSha = gitOut(root, ["log", "-1", "--format=%H", "origin/main", "--", specPath]) || gitOut(root, ["log", "-1", "--format=%H", "HEAD", "--", specPath]);
  const commitSha = gitOut(root, ["rev-parse", "HEAD"]);
  const { results, parseErrors } = scanResults(path.join(root, "results"));
  const evidenceByCode = collectEvidence(results);
  const statusText = fs.existsSync(path.join(root, "results", "STATUS.md")) ? fs.readFileSync(path.join(root, "results", "STATUS.md"), "utf8") : "";
  const doneKeys = parseDoneKeys(statusText);
  const sha8 = (specSha || "").slice(0, 8);
  const diagnosticResult = results.find((r) => String(r.data?.spec_id || "").includes("diagnostico-execucao-gpt-spec-watch")) || null;
  const flow = diagnoseFlow({
    diagnosticResult,
    allResults: results,
    workflowPresent: fs.existsSync(path.join(root, ".github/workflows/openbot-spec.yml")),
    notifyScriptPresent: fs.existsSync(path.join(root, "scripts/notify-openbot.mjs")),
    claimPresent: fs.existsSync(path.join(root, `results/claims/${path.basename(specPath, ".json")}-${sha8}.json`)),
    specIndexed: doneKeys.has(`${specPath}@${sha8}`),
    indexedPairs: doneKeys.size,
  });

  let ag17Review = { status: "NOT_REQUESTED" };
  const specsDir = path.join(root, "agents", "specs");
  const reviewFile = fs.existsSync(specsDir) ? fs.readdirSync(specsDir).find((f) => f.startsWith("revisao-independente-ag17-healthcheck") && f.endsWith(".json")) : null;
  if (reviewFile) {
    const rel = `agents/specs/${reviewFile}`;
    const revSha = gitOut(root, ["log", "-1", "--format=%H", "origin/main", "--", rel]) || gitOut(root, ["log", "-1", "--format=%H", "HEAD", "--", rel]);
    ag17Review = {
      status: "REQUESTED_VIA_SPEC",
      spec_path: rel,
      spec_sha: revSha || null,
      note: "solicitacao versionada na bridge; parecer do AG-17 pendente de turno proprio (nao presumido)",
    };
  }

  const cli = probeCli();
  const generatedAt = new Date().toISOString();
  const report = buildReport({
    generatedAt,
    specId: spec.id || path.basename(specPath, ".json"),
    specPath,
    specSha,
    specVersion: spec.version ?? null,
    commitSha,
    roster,
    evidenceByCode,
    ceoConfirmationSource: spec,
    cli,
    flow,
    ag17Review,
    envPresence: {
      OPENBOT_WEBHOOK_URL: Boolean(process.env.OPENBOT_WEBHOOK_URL),
      OPENBOT_WEBHOOK_SECRET: Boolean(process.env.OPENBOT_WEBHOOK_SECRET),
    },
  });
  report.results_parse_errors = parseErrors;
  // H3: a regeneracao le apenas os results/*.json ja versionados (readback
  // local, sem rede nem pings); respostas posteriores so entram em uma nova
  // geracao depois de versionadas. O snapshot pode defasar entre geracoes.
  report.evidence_readback = {
    mode: "versioned_results_readback_only",
    generated_at: generatedAt,
    network_calls: false,
    messages_sent: false,
    results_files_scanned: results.length,
    results_parse_errors: parseErrors,
    note: "queued/ping enviado nao prova processamento; sem resposta propria versionada o agente segue PARTIAL/NOT_VERIFIED",
  };

  const outDir = path.isAbsolute(outDirRel) ? outDirRel : path.join(root, outDirRel);
  fs.mkdirSync(outDir, { recursive: true });
  const date = generatedAt.slice(0, 10);
  const jsonPath = path.join(outDir, `openbot-healthcheck-${date}.json`);
  const mdPath = path.join(outDir, `openbot-healthcheck-${date}.md`);
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  fs.writeFileSync(mdPath, renderMarkdown(report) + "\n", "utf8");
  console.log(`HEALTHCHECK status=${report.overall_status} exit=${report.exit_code} cli_available=${report.cli.available} verified=${report.summary_counts.verified} partial=${report.summary_counts.partial_pending_reply} coordinator=${report.summary_counts.coordinator_evidenced}`);
  console.log(`HEALTHCHECK report_json=${path.relative(root, jsonPath)} report_md=${path.relative(root, mdPath)}`);
  process.exitCode = report.exit_code;
  return report;
}

const invokedAsMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedAsMain) main();



