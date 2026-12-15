#!/usr/bin/env node
// Local fallback dispatcher (claim) for pending bridge specs — zero-dep.
//
// Primary producer remains the OpenBot routine `gpt-spec-watch` (AG-21),
// per docs/operations/return-contract.md ("unico produtor", polling 3 min).
// This script is a FALLBACK: it only claims a spec after the primary has
// had a quiet window (MIN_PENDING_AGE_MS) without producing a result, takes
// the git claim ledger (scripts/claim-spec.mjs, ADR-0001) inside a DEDICATED
// executor clone (never the shared working tree), opens exactly one
// executor session (`opencode run`, standardized FREE model only), and lets
// that session execute the spec under the return contract (results pair +
// STATUS row via scripts/append-status.mjs + commit of results/ + push).
//
// Pending definition mirrors scripts/watch-bridge.mjs, with one deliberate
// hardening: STATUS.md rows are also matched tolerantly (comma-separated
// rows and UTF-16LE-garbled appends exist in history), because the strict
// pipe-table regex alone reported already-done specs as pending forever.
//
// State is local and ignored (.bridge-dispatch-state.json): per-spec claim
// (running/done/failed), attempts and nextRetryAt backoff (quota 60 min,
// db-lock 15 min, generic 30 min; max 5 attempts per spec sha).
// Specs with execution_target=OPENBOT_DIRECT are NEVER claimed locally.
//
//   node scripts/dispatch-claim.mjs [--dry-run]
//
// Model: standardized exact "openrouter/openrouter/free" for all
// automations/sessions (free-only). Env override attempts are refused.
import { spawn, spawnSync } from "node:child_process";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dryRun = process.argv.includes("--dry-run");
// Standardized free-only policy: EVERY automation/session uses this exact
// free model. Not parameterizable via env (prevents drift to a paid model
// or to the opencode/*-free pool, whose quota was exhausted on 2026-12-15).
const MODEL = "openrouter/openrouter/free";
const MIN_PENDING_AGE_MS = 30 * 60 * 1000;
const STALE_RUNNING_MS = 2 * 60 * 60 * 1000;
const MAX_RUN_MS = 90 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const statePath = path.join(root, ".bridge-dispatch-state.json");
const EXECUTOR_DIR =
  process.env.BRIDGE_EXECUTOR_DIR || path.join(path.dirname(root), "gpt-openbot-bridge-executor");

if (process.env.BRIDGE_DISPATCH_MODEL && process.env.BRIDGE_DISPATCH_MODEL !== MODEL) {
  console.error(`BRIDGE_DISPATCH refused: model "${process.env.BRIDGE_DISPATCH_MODEL}" != standardized "${MODEL}"`);
  process.exit(2);
}

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", timeout: 60000 });
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(statePath, "utf8"));
  } catch {
    return { claims: {}, lastCheckAt: null };
  }
}

function saveState(state) {
  const tmp = `${statePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, statePath);
}

// Done pairs from STATUS.md: strict pipe rows (watcher-compatible) plus a
// tolerant scan so comma rows / UTF-16LE-garbled appends also close a pair.
function parseDoneKeys(statusText) {
  const clean = String(statusText).replace(/\0/g, "");
  const keys = new Set();
  for (const line of clean.split(/\r?\n/)) {
    const m = line.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/);
    if (m && m[1] !== "spec_id" && !m[1].startsWith("---")) {
      keys.add(`${m[2].trim()}@${m[3].trim()}`);
    }
  }
  for (const m of clean.matchAll(/(agents\/specs\/[A-Za-z0-9._-]+\.json)\s*[,|]\s*([0-9a-f]{8})(?![0-9a-f])/g)) {
    keys.add(`${m[1]}@${m[2]}`);
  }
  return keys;
}

function originStatusText() {
  return git(["show", "origin/main:results/STATUS.md"]);
}

function collectPending() {
  if (!dryRun) git(["fetch", "--quiet", "origin", "main"]);
  const doneKeys = parseDoneKeys(originStatusText());
  const specPaths = git(["ls-tree", "-r", "--name-only", "origin/main", "agents/specs"])
    .split(/\r?\n/)
    .filter((p) => p.endsWith(".json") && path.basename(p) !== "exemplo.json")
    .sort();
  const now = Date.now();
  // Batched newest-commit lookup (ADR-0004): ONE git log instead of two
  // spawns per spec. Log is newest-first; first occurrence of a path wins.
  const specCommit = new Map();
  let curCommit = null;
  for (const line of git(["log", "--pretty=format:%H|%ct", "--name-only", "origin/main", "--", "agents/specs"]).split(/\r?\n/)) {
    const h = line.match(/^([0-9a-f]{40})\|(\d+)$/);
    if (h) {
      curCommit = { shaFull: h[1], commitSec: Number(h[2]) };
      continue;
    }
    const p = line.trim();
    if (p && curCommit && !specCommit.has(p)) specCommit.set(p, curCommit);
  }
  const orca = [];
  const openbotDirect = [];
  for (const specPath of specPaths) {
    const entry = specCommit.get(specPath);
    if (!entry) continue;
    const shaFull = entry.shaFull;
    const sha8 = shaFull.slice(0, 8);
    if (doneKeys.has(`${specPath}@${sha8}`)) continue;
    const commitSec = entry.commitSec;
    let spec = {};
    try {
      spec = JSON.parse(git(["show", `origin/main:${specPath}`]));
    } catch {}
    const item = {
      specPath,
      sha8,
      shaFull,
      specId: spec.spec_id || spec.id || path.basename(specPath, ".json"),
      commitTimeMs: commitSec * 1000,
      ageMin: Math.round((now - commitSec * 1000) / 60000),
    };
    if (spec.execution_target === "OPENBOT_DIRECT") openbotDirect.push(item);
    else orca.push(item);
  }
  orca.sort((a, b) => a.commitTimeMs - b.commitTimeMs || a.specPath.localeCompare(b.specPath));
  openbotDirect.sort((a, b) => a.commitTimeMs - b.commitTimeMs);
  return { orca, openbotDirect };
}

// Dedicated executor clone: created from origin on first use, fast-forwarded
// on every dispatch. Never dispatch from the shared working tree (ADR-0001).
function ensureExecutorClone() {
  const opts = { encoding: "utf8", timeout: 180000, stdio: ["ignore", "pipe", "pipe"] };
  try {
    if (!fs.existsSync(path.join(EXECUTOR_DIR, ".git"))) {
      const url = git(["remote", "get-url", "origin"]).trim();
      execFileSync("git", ["clone", "--quiet", url, EXECUTOR_DIR], opts);
    } else {
      execFileSync("git", ["fetch", "--quiet", "origin", "main"], { cwd: EXECUTOR_DIR, ...opts });
      try {
        execFileSync("git", ["pull", "--ff-only", "--quiet", "origin", "main"], { cwd: EXECUTOR_DIR, ...opts });
      } catch (pullErr) {
        // Diverged executor (e.g. orphan claim commit from a lost push
        // race): ff-only would fail forever. The executor clone is
        // machine-owned (ADR-0006) — reset it, but ONLY when every dirty
        // path is under results/ (never discard other work).
        const porcelain = execFileSync("git", ["status", "--porcelain"], { cwd: EXECUTOR_DIR, encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "pipe"] });
        const dirtyPaths = porcelain.split(/\r?\n/).filter(Boolean).map((l) => l.slice(3).trim().split(" -> ").pop());
        const onlyResults = dirtyPaths.every((p) => p.startsWith("results/"));
        if (!onlyResults) throw pullErr;
        execFileSync("git", ["reset", "--hard", "--quiet", "origin/main"], { cwd: EXECUTOR_DIR, ...opts });
        execFileSync("git", ["clean", "-fd", "--quiet", "--", "results"], { cwd: EXECUTOR_DIR, ...opts });
      }
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e.stderr || e.message || e).replace(/\s+/g, " ").slice(-300) };
  }
}

function claimLedger(claimArgs) {
  const r = spawnSync(process.execPath, [path.join(EXECUTOR_DIR, "scripts", "claim-spec.mjs"), ...claimArgs], {
    cwd: EXECUTOR_DIR,
    encoding: "utf8",
    timeout: 300000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return { status: r.status ?? -1, output: `${r.stdout || ""}${r.stderr || ""}` };
}

function executorPrompt(item) {
  return [
    `Voce e o produtor LOCAL FALLBACK da ponte GPT-OpenBot (repo gpt-openbot-bridge). Execute exatamente UMA spec pendente e pare.`,
    `spec_path=${item.specPath} spec_sha8=${item.sha8} spec_sha=${item.shaFull}`,
    `Passos obrigatorios:`,
    `1. git fetch origin e avance main com git pull --ff-only (nunca force-push, nunca crie branch). Se divergir, pare e responda blocked-alvo divergente, sem gravar nada.`,
    `2. Leia results/STATUS.md e docs/operations/return-contract.md inteiros. Recalcule a pendencia: se ja existir linha no STATUS com (${item.specPath}, ${item.sha8}), pare sem gravar nada (anti-duplicidade).`,
    `3. Leia a spec canonica com git show origin/main:${item.specPath}. Obedeça integralmente execution_authority/constraints/restricoes da spec. Se a spec pedir acao mutante e approved_by_ceo nao for true, grave rejected_needs_approval conforme o contrato e nao execute a parte mutante.`,
    `4. Execute a spec no escopo dela (read-only quando a spec assim exigir). Fonte inacessivel = registrar NAO VERIFICADO com endpoint/status/limitacao. Nunca emita segredos, tokens ou .env. Revalide contagens historicas antes de afirmar qualquer estado atual.`,
    `5. Grave o retorno do contrato v1: results/<basename>-<spec_sha8>.json (schema gpt-openbot-bridge/result@1, status done|failed|rejected_needs_approval, evidence sem segredos) e .md (Resultado/Resumo/Evidencias/Pendencias). Adicione a linha ao results/STATUS.md SOMENTE via helper: node scripts/append-status.mjs --spec-path ${item.specPath} --status <done|failed|rejected_needs_approval> --files results/<basename>-<spec_sha8>.json,results/<basename>-<spec_sha8>.md . Nunca faca append manual no STATUS (exit 3 do helper = par duplicado: pare sem commitar). O arquivo de claim em results/claims/ ja foi commitado e pushed pelo dispatcher antes desta sessao: nao o altere.`,
    `6. Commit SOMENTE do par de results desta spec + linha do STATUS: feat(results): ${item.specId} ${item.sha8}. Push em origin main; se falhar, fetch e tente mais uma vez; persistindo, pare e reporte.`,
    `7. Resposta final em ate 10 linhas: spec_id, status, arquivos gravados, sha do commit de retorno (ou bloqueio).`,
  ].join("\n");
}

async function runExecutor(item) {
  const child = spawn(
    "opencode",
    ["run", "--auto", "--model", MODEL, "--title", `bridge-dispatch ${item.specId} ${item.sha8}`, executorPrompt(item)],
    { cwd: EXECUTOR_DIR, encoding: "utf8" },
  );
  let output = "";
  const onData = (d) => {
    output += d.toString();
    if (output.length > 200000) output = output.slice(-200000);
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  const timer = setTimeout(() => child.kill(), MAX_RUN_MS);
  const exitCode = await new Promise((resolve) => {
    child.on("close", (code) => resolve(code ?? -1));
    child.on("error", () => resolve(-1));
  });
  clearTimeout(timer);
  return { exitCode, output };
}

function classify(output) {
  if (/Free usage limit|Insufficient Balance|QuotaExceeded|rate.?limit/i.test(output)) return { kind: "quota", retryMs: 60 * 60 * 1000 };
  if (/database is locked/i.test(output)) return { kind: "lock", retryMs: 15 * 60 * 1000 };
  return { kind: "generic", retryMs: 30 * 60 * 1000 };
}

const now = new Date();
const { orca, openbotDirect } = collectPending();
const oldestOrcaAgeMin = orca.length ? orca[0].ageMin : null;
const summary = () =>
  `BRIDGE_DISPATCH ${dryRun ? "DRY-RUN " : ""}ok queue_orca=${orca.length} queue_openbot_direct=${openbotDirect.length} oldest_orca_age_min=${oldestOrcaAgeMin ?? "-"} model=${MODEL}`;

for (const item of openbotDirect) console.log(`  queue_openbot_direct: ${item.specPath}@${item.sha8} age_min=${item.ageMin} (nunca local)`);

const state = loadState();
state.lastCheckAt = now.toISOString();

// Fresh running claim blocks any new claim (no duplicate local execution).
const runningFresh = Object.entries(state.claims).find(
  ([, c]) => c.status === "running" && now.getTime() - Date.parse(c.claimedAt) < STALE_RUNNING_MS,
);
if (runningFresh && !dryRun) {
  console.log(`${summary()} outcome=skip-running claim=${runningFresh[0]} since=${runningFresh[1].claimedAt}`);
  saveState(state);
  process.exit(0);
}

// Pick the oldest eligible orca_local pending spec.
let pick = null;
let blocked = 0;
for (const item of orca) {
  const key = `${item.specPath}@${item.sha8}`;
  const claim = state.claims[key];
  if (claim && claim.status === "done") continue;
  if (claim && claim.attempts >= MAX_ATTEMPTS) { blocked++; continue; }
  if (claim && claim.nextRetryAt && Date.parse(claim.nextRetryAt) > now.getTime()) { blocked++; continue; }
  if (item.ageMin * 60000 < MIN_PENDING_AGE_MS) { blocked++; continue; }
  pick = { item, key, claim };
  break;
}

if (!pick) {
  const outcome = orca.length === 0 ? "idle-no-pending" : blocked > 0 ? "idle-waiting" : "idle";
  console.log(`${summary()} outcome=${outcome}`);
  if (!dryRun) saveState(state);
  process.exit(0);
}

if (dryRun) {
  console.log(`${summary()} outcome=dry-run-claim ${pick.key} spec_id=${pick.item.specId} attempts=${(pick.claim?.attempts || 0) + 1}`);
  process.exit(0);
}

// Take the git claim ledger in the executor clone BEFORE any execution.
// Exit 3 = already done in STATUS; exit 4 = another producer holds the
// claim. Both are clean skips (no executor session is opened).
const cloneCheck = ensureExecutorClone();
if (!cloneCheck.ok) {
  console.log(`${summary()} outcome=failed:executor-clone claim=${pick.key} :: ${cloneCheck.error}`);
  process.exit(1);
}
const ledger = claimLedger(["--spec-path", pick.item.specPath, "--producer", "local-dispatcher"]);
if (ledger.status === 3 || ledger.status === 4) {
  const oc = ledger.status === 3 ? "skip-already-done" : "skip-claimed-elsewhere";
  state.claims[pick.key] = {
    ...(pick.claim || {}),
    status: ledger.status === 3 ? "done" : "claimed-elsewhere",
    specId: pick.item.specId,
    attempts: pick.claim?.attempts || 0,
    nextRetryAt: ledger.status === 4 ? new Date(Date.now() + 30 * 60000).toISOString() : null,
    lastError: ledger.output.replace(/\s+/g, " ").slice(-300),
  };
  saveState(state);
  console.log(`${summary()} outcome=${oc} claim=${pick.key} :: ${ledger.output.replace(/\s+/g, " ").slice(-240)}`);
  process.exit(0);
}
if (ledger.status !== 0) {
  state.claims[pick.key] = {
    ...(pick.claim || {}),
    status: "failed",
    specId: pick.item.specId,
    attempts: (pick.claim?.attempts || 0) + 1,
    nextRetryAt: new Date(Date.now() + 30 * 60000).toISOString(),
    lastError: `claim-ledger exit=${ledger.status} :: ${ledger.output.replace(/\s+/g, " ").slice(-300)}`,
  };
  saveState(state);
  console.log(`${summary()} outcome=failed:claim claim=${pick.key} exit=${ledger.status}`);
  process.exit(1);
}
console.log(`claim ledger ok ${pick.key} (results/claims/ pushed from executor clone)`);

// Claim before spawning so overlapping runs see the running lock.
const prevAttempts = pick.claim?.attempts || 0;
state.claims[pick.key] = {
  status: "running",
  specId: pick.item.specId,
  attempts: prevAttempts + 1,
  claimedAt: now.toISOString(),
  model: MODEL,
};
saveState(state);
console.log(`${summary()} claiming ${pick.key} spec_id=${pick.item.specId} attempt=${prevAttempts + 1}/${MAX_ATTEMPTS}`);

const { exitCode, output } = await runExecutor(pick.item);

// Re-check STATUS (origin after fetch; executor-clone file covers
// unpushed commits). NEVER throw here: a crash after execution would
// strand the claim in "running" for the stale window (review 2026-12-15).
let outcome;
try { git(["fetch", "--quiet", "origin", "main"]); } catch {}
let originDone = new Set();
try { originDone = parseDoneKeys(originStatusText()); } catch {}
let localDone = false;
try { localDone = parseDoneKeys(fs.readFileSync(path.join(EXECUTOR_DIR, "results/STATUS.md"), "utf8")).has(pick.key); } catch {}
if (originDone.has(pick.key)) {
  outcome = "done";
  state.claims[pick.key] = { ...state.claims[pick.key], status: "done", finishedAt: new Date().toISOString() };
} else if (localDone) {
  outcome = "done-unpushed";
  state.claims[pick.key] = { ...state.claims[pick.key], status: "done", finishedAt: new Date().toISOString(), note: "result in local STATUS but not on origin/main yet" };
} else {
  const cls = exitCode === 0 ? { kind: "exit0-no-result", retryMs: 30 * 60 * 1000 } : classify(output);
  outcome = `failed:${cls.kind}`;
  const attemptsNow = state.claims[pick.key].attempts;
  state.claims[pick.key] = {
    ...state.claims[pick.key],
    status: attemptsNow >= MAX_ATTEMPTS ? "failed-max-attempts" : "failed",
    finishedAt: new Date().toISOString(),
    nextRetryAt: attemptsNow >= MAX_ATTEMPTS ? null : new Date(Date.now() + cls.retryMs).toISOString(),
    lastError: `${cls.kind} exit=${exitCode} :: ${output.replace(/\s+/g, " ").slice(-300)}`,
  };
}
// Best-effort claim lifecycle update in the ledger (done/abandoned).
try {
  claimLedger(["--spec-path", pick.item.specPath, "--status", outcome.startsWith("done") ? "done" : "abandoned"]);
} catch {}
saveState(state);
console.log(`${summary()} outcome=${outcome} claim=${pick.key} exit=${exitCode}`);
process.exit(outcome.startsWith("failed") ? 1 : 0);
