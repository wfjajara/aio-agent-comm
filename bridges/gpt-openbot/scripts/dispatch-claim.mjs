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
// (running/done/failed), attempts and nextRetryAt backoff (quota and
// timeout-no-output 60 min, db-lock 15 min, generic 30 min; max 5 attempts
// per spec sha). Executor stdout/stderr is teed to the gitignored
// .bridge-dispatch-output.log (piped CLI output may buffer until exit).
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
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseDoneKeys, parseSpecCommitLog } from "./status-lib.mjs";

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
// Executor clone resolution: BRIDGE_EXECUTOR_DIR env wins; then the sibling
// layout of the standalone repo; then the monorepo layout (repo root is
// <parent>/aio-agent-comm, bridge at bridges/gpt-openbot).
const EXECUTOR_CANDIDATES = [
  process.env.BRIDGE_EXECUTOR_DIR,
  path.join(path.dirname(root), "gpt-openbot-bridge-executor"),
  path.join(root, "..", "..", "..", "gpt-openbot-bridge-executor"),
].filter(Boolean);
const EXECUTOR_DIR =
  EXECUTOR_CANDIDATES.find((dir) => fs.existsSync(path.join(dir, ".git"))) ??
  EXECUTOR_CANDIDATES[0];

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
  // Refresh at SAVE time, not process start: a 90-min executor run used to
  // persist a lastCheckAt frozen at claim time (round-2 review).
  state.lastCheckAt = new Date().toISOString();
  const tmp = `${statePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, statePath);
}

// parseDoneKeys: shared parser in scripts/status-lib.mjs (S2 refactor).

let repoPrefix = "";
try {
  repoPrefix = git(["rev-parse", "--show-prefix"]).trim();
} catch {}

function originStatusText() {
  return git(["show", `origin/main:${repoPrefix}results/STATUS.md`]);
}

export function collectPending({ fetch = !dryRun } = {}) {
  if (fetch) git(["fetch", "--quiet", "origin", "main"]);
  // Dry-run on a never-fetched clone has no origin/main ref: fall back to
  // HEAD (same fix as watch-bridge.mjs; round-2 review).
  let REF = "origin/main";
  try {
    git(["rev-parse", "--verify", "--quiet", "origin/main"]);
  } catch {
    REF = "HEAD";
  }
  const doneKeys = parseDoneKeys(git(["show", `${REF}:${repoPrefix}results/STATUS.md`]));
  const specPaths = git(["ls-tree", "-r", "--name-only", REF, "agents/specs"])
    .split(/\r?\n/)
    .filter((p) => p.endsWith(".json") && path.basename(p) !== "exemplo.json")
    .sort();
  const now = Date.now();
  // Batched newest-commit lookup (ADR-0004 + S2 shared parser): ONE git
  // log instead of two spawns per spec. Log is newest-first; the first
  // occurrence of a path wins.
  const specCommit = parseSpecCommitLog(
    git(["log", "--pretty=format:%H|%ct", "--name-only", REF, "--", "agents/specs", ...(repoPrefix ? [":/agents/specs"] : [])]),
    repoPrefix,
  );
  // Note: this local fallback queue is NOT canal 2 (ORCA_LOCAL / AIO Agent
  // Bridge). Explicit ORCA_LOCAL and unidentified specs are blocked below.
  const localOrcaDispatch = [];
  const openbotDirect = [];
  const blocked = [];
  for (const specPath of specPaths) {
    const entry = specCommit.get(specPath);
    if (!entry) continue;
    const shaFull = entry.shaFull;
    const sha8 = shaFull.slice(0, 8);
    if (doneKeys.has(`${specPath}@${sha8}`)) continue;
    // Missing %ct must NEVER read as "ancient" (eligible): age 0 = wait.
    const commitTimeMs = entry.commitSec ? entry.commitSec * 1000 : now;
    let spec = null;
    try {
      spec = JSON.parse(git(["show", `${REF}:${repoPrefix}${specPath}`]));
    } catch {}
    const item = {
      specPath,
      sha8,
      shaFull,
      specId: (spec && (spec.spec_id || spec.id)) || path.basename(specPath, ".json"),
      commitTimeMs,
      ageMin: Math.round((now - commitTimeMs) / 60000),
    };
    if (!spec || typeof spec !== "object") {
      // Unparseable spec: routing is UNKNOWN. Never default it to the
      // local queue (a corrupt OPENBOT_DIRECT spec would run locally).
      blocked.push({ ...item, reason: "spec-json-unparseable" });
    } else if (spec.execution_target === "OPENBOT_DIRECT") {
      openbotDirect.push(item);
    } else if (spec.execution_target === "ORCA_LOCAL" || spec.destination === "ORCA_LOCAL") {
      // G5: canal 2 (ORCA_LOCAL) is exclusively AIO Agent Bridge territory.
      // This fallback dispatcher must never claim or execute it.
      blocked.push({ ...item, reason: "orca-local-only-aio-agent-bridge" });
    } else if (typeof spec.executor_target === "string" && /openbot|ag-21|gpt-spec-watch/i.test(spec.executor_target) && !/orca/i.test(spec.executor_target)) {
      // Legacy free-text routing naming the OpenBot side, without an
      // explicit execution_target: needs explicit routing, not a guess.
      blocked.push({ ...item, reason: "legacy-executor_target-openbot-side" });
    } else {
      // G5: specs sem execution_target/destination explícito não devem ser
      // executadas implicitamente pelo canal 1. O bucket "orca" do canal 1
      // é um executor local de canal 1, não o canal 2 (AIO Agent Bridge / ORCA_LOCAL).
      // Roteamento só ocorre com destino explícito; caso contrário, bloqueia.
      blocked.push({ ...item, reason: "no-explicit-destination-route-to-canal-2" });
    }
  }
  localOrcaDispatch.sort((a, b) => a.commitTimeMs - b.commitTimeMs || a.specPath.localeCompare(b.specPath));
  openbotDirect.sort((a, b) => a.commitTimeMs - b.commitTimeMs);
  blocked.sort((a, b) => a.commitTimeMs - b.commitTimeMs);
  return { localOrcaDispatch, openbotDirect, blocked };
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
        // machine-owned (ADR-0006) — reset it, but ONLY when it is proven
        // safe (round-2 review found a data-loss bug in the first cut):
        //  - ZERO commits ahead of origin/main (an ahead commit may be a
        //    done-unpushed result; resetting would DESTROY it);
        //  - no untracked files under results/ (same reason);
        //  - every dirty tracked path under results/.
        // Otherwise surface the failure for operator action, never reset.
        const ahead = Number(execFileSync("git", ["rev-list", "--count", "origin/main..HEAD"], { cwd: EXECUTOR_DIR, encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "pipe"] }).trim() || 0);
        const porcelain = execFileSync("git", ["status", "--porcelain"], { cwd: EXECUTOR_DIR, encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "pipe"] });
        const dirtyPaths = porcelain.split(/\r?\n/).filter(Boolean).map((l) => l.slice(3).trim().split(" -> ").pop());
        const untrackedResults = execFileSync("git", ["ls-files", "--others", "--exclude-standard", "--", "results"], { cwd: EXECUTOR_DIR, encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "pipe"] }).trim();
        const onlyResults = dirtyPaths.every((p) => p.startsWith("results/"));
        if (ahead !== 0 || untrackedResults || !onlyResults) throw pullErr;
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
    `3. Leia a spec canonica com git show origin/main:${repoPrefix}${item.specPath}. Obedeça integralmente execution_authority/constraints/restricoes da spec. Se a spec pedir acao mutante e approved_by_ceo nao for true, grave rejected_needs_approval conforme o contrato e nao execute a parte mutante.`,
    `4. Execute a spec no escopo dela (read-only quando a spec assim exigir). Fonte inacessivel = registrar NAO VERIFICADO com endpoint/status/limitacao. Nunca emita segredos, tokens ou .env. Revalide contagens historicas antes de afirmar qualquer estado atual.`,
    `5. Grave o retorno do contrato v1: results/<basename>-<spec_sha8>.json (schema gpt-openbot-bridge/result@1, status done|failed|rejected_needs_approval, evidence sem segredos) e .md (Resultado/Resumo/Evidencias/Pendencias). Adicione a linha ao results/STATUS.md SOMENTE via helper: node scripts/append-status.mjs --spec-path ${item.specPath} --status <done|failed|rejected_needs_approval> --files results/<basename>-<spec_sha8>.json,results/<basename>-<spec_sha8>.md . Nunca faca append manual no STATUS (exit 3 do helper = par duplicado: pare sem commitar). O arquivo de claim em results/claims/ ja foi commitado e pushed pelo dispatcher antes desta sessao: nao o altere.`,
    `6. Commit SOMENTE do par de results desta spec + linha do STATUS: feat(results): ${item.specId} ${item.sha8}. Push em origin main; se falhar, fetch e tente mais uma vez; persistindo, pare e reporte.`,
    `7. Orçamento operacional: NO MAXIMO 40 chamadas de ferramenta no total; nao releia arquivos ja lidos; nao repita git fetch/pull alem do passo 1. Se estourar o orcamento, pare e responda blocked-orcamento-esgotado com o que ja levantou, sem gravar nada.`,
    `8. Resposta final em ate 10 linhas: spec_id, status, arquivos gravados, sha do commit de retorno (ou bloqueio).`,
  ].join("\n");
}

const EXECUTOR_LOG = path.join(root, ".bridge-dispatch-output.log");

function killTree(child, force) {
  // Windows: child.kill() leaves opencode grandchildren (serve/MCPs)
  // orphaned; taskkill /T terminates the whole tree (review S3).
  if (process.platform === "win32" && child.pid && force) {
    try {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", timeout: 30000 });
    } catch {}
  }
  try {
    child.kill();
  } catch {}
}

async function runExecutor(item) {
  const child = spawn(
    "opencode",
    ["run", "--auto", "--model", MODEL, "--title", `bridge-dispatch ${item.specId} ${item.sha8}`, executorPrompt(item)],
    { cwd: EXECUTOR_DIR },
  );
  // Tee every chunk to a local log file (gitignored): with piped stdout the
  // CLI may buffer output until a graceful exit, so a hard taskkill at the
  // time cap used to destroy ALL evidence (round-2: 90 min, zero bytes).
  let output = "";
  let bytes = 0;
  let chunks = 0;
  let timedOut = false;
  try {
    fs.appendFileSync(EXECUTOR_LOG, `\n===== ${new Date().toISOString()} ${item.specPath}@${item.sha8} =====\n`, "utf8");
  } catch {}
  const onData = (d) => {
    chunks++;
    bytes += d.length;
    const s = d.toString();
    output += s;
    if (output.length > 200000) output = output.slice(-200000);
    try {
      fs.appendFileSync(EXECUTOR_LOG, s, "utf8");
    } catch {}
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  // Soft kill first (lets the CLI flush buffered output / finish a tool
  // call), hard tree-kill only after a grace period (round-2 diagnosis).
  let grace = null;
  const timer = setTimeout(() => {
    timedOut = true;
    killTree(child, false);
    grace = setTimeout(() => killTree(child, true), 30000);
  }, MAX_RUN_MS);
  const exitCode = await new Promise((resolve) => {
    child.on("close", (code) => resolve(code ?? -1));
    child.on("error", () => resolve(-1));
  });
  clearTimeout(timer);
  if (grace) clearTimeout(grace);
  if (timedOut) killTree(child, true);
  return { exitCode, output, bytes, chunks, timedOut };
}

function classify(output) {
  if (/Free usage limit|Insufficient Balance|QuotaExceeded|rate.?limit/i.test(output)) return { kind: "quota", retryMs: 60 * 60 * 1000 };
  if (/database is locked/i.test(output)) return { kind: "lock", retryMs: 15 * 60 * 1000 };
  return { kind: "generic", retryMs: 30 * 60 * 1000 };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
const now = new Date();
const { localOrcaDispatch, openbotDirect, blocked } = collectPending();
const oldestLocalOrcaDispatchAgeMin = localOrcaDispatch.length ? localOrcaDispatch[0].ageMin : null;
const summary = () =>
  `BRIDGE_DISPATCH ${dryRun ? "DRY-RUN " : ""}ok queue_local_orca_dispatch=${localOrcaDispatch.length} queue_openbot_direct=${openbotDirect.length} queue_blocked=${blocked.length} oldest_local_orca_dispatch_age_min=${oldestLocalOrcaDispatchAgeMin ?? "-"} model=${MODEL}`;

for (const item of openbotDirect) console.log(`  queue_openbot_direct: ${item.specPath}@${item.sha8} age_min=${item.ageMin} (nunca local)`);
for (const item of blocked) console.log(`  queue_blocked: ${item.specPath}@${item.sha8} age_min=${item.ageMin} reason=${item.reason} (nunca local sem roteamento explicito)`);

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

// Pick the oldest eligible local-orca-dispatch pending spec.
let pick = null;
let blockedCount = 0; // pick-loop counter (distinct from queue_blocked list)
for (const item of localOrcaDispatch) {
  const key = `${item.specPath}@${item.sha8}`;
  const claim = state.claims[key];
  if (claim && claim.status === "done") continue;
  if (claim && claim.attempts >= MAX_ATTEMPTS) { blockedCount++; continue; }
  if (claim && claim.nextRetryAt && Date.parse(claim.nextRetryAt) > now.getTime()) { blockedCount++; continue; }
  if (item.ageMin * 60000 < MIN_PENDING_AGE_MS) { blockedCount++; continue; }
  pick = { item, key, claim };
  break;
}

if (!pick) {
  const outcome = localOrcaDispatch.length === 0 ? "idle-no-pending" : blockedCount > 0 ? "idle-waiting" : "idle";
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

const { exitCode, output, bytes: execBytes, chunks: execChunks, timedOut } = await runExecutor(pick.item);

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
  // Zero-byte output at the time cap = buffered pipe destroyed by the
  // kill (or a session stuck before first output): back off like quota,
  // and record the telemetry so the next diagnosis starts from evidence.
  const cls = timedOut && execBytes === 0
    ? { kind: "timeout-no-output", retryMs: 60 * 60 * 1000 }
    : exitCode === 0
      ? { kind: "exit0-no-result", retryMs: 30 * 60 * 1000 }
      : classify(output);
  outcome = `failed:${cls.kind}`;
  const attemptsNow = state.claims[pick.key].attempts;
  state.claims[pick.key] = {
    ...state.claims[pick.key],
    status: attemptsNow >= MAX_ATTEMPTS ? "failed-max-attempts" : "failed",
    finishedAt: new Date().toISOString(),
    nextRetryAt: attemptsNow >= MAX_ATTEMPTS ? null : new Date(Date.now() + cls.retryMs).toISOString(),
    lastError: `${cls.kind} exit=${exitCode} bytes=${execBytes} chunks=${execChunks} timedOut=${timedOut} (tee: .bridge-dispatch-output.log) :: ${output.replace(/\s+/g, " ").slice(-300)}`,
  };
}
// Best-effort claim lifecycle update in the ledger (done/abandoned).
try {
  claimLedger(["--spec-path", pick.item.specPath, "--status", outcome.startsWith("done") ? "done" : "abandoned"]);
} catch {}
saveState(state);
console.log(`${summary()} outcome=${outcome} claim=${pick.key} exit=${exitCode}`);
process.exit(outcome.startsWith("failed") ? 1 : 0);
}
