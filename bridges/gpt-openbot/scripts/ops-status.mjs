#!/usr/bin/env node
// Operational panel for the bridge (ADR-0004) — zero-dep, read-only.
//
// Answers in one screen what used to require manual log archaeology:
// pending specs by queue with ages, indexed results, recent scheduler /
// DB-lock / quota failures from the OpenCode log, and live opencode
// process count. Exit 2 only when an alert TRANSITIONS (pending ORCA spec
// older than 30 min, or a pair last recorded as `failed` within 7 days)
// so the hourly scheduler surfaces it once, not every hour for 7 days
// (dedupe state: .bridge-ops-state.json; BRIDGE_OPS_NO_STATE=1 skips it).
//
//   node scripts/ops-status.mjs [--offline] [--json]
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parsePairStatuses, parseSpecCommitLog, orcaPendingAlertKey, failedPairAlertKey } from "./status-lib.mjs";
import { findChannelMixing } from "./channel-guard.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const offline = process.argv.includes("--offline");
const asJson = process.argv.includes("--json");

function git(args2) {
  return execFileSync("git", args2, { cwd: root, encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "pipe"] });
}
function gitOk(args2) {
  try {
    return git(args2);
  } catch {
    return null;
  }
}

if (!offline) gitOk(["fetch", "--quiet", "origin", "main"]);
const repoPrefix = (gitOk(["rev-parse", "--show-prefix"]) || "").trim();
const statusText = gitOk(["show", `origin/main:${repoPrefix}results/STATUS.md`]) || "";
const clean = statusText.replace(/\0/g, "");

// Tolerant pair extraction via shared parser (status-lib.mjs, S2):
// key -> { statuses: [...] in file order, lastDate: ISO string|null }
const pairStatuses = parsePairStatuses(clean);

const specPaths = (gitOk(["ls-tree", "-r", "--name-only", "origin/main", "agents/specs"]) || "")
  .split(/\r?\n/)
  .filter((p) => p.endsWith(".json") && path.basename(p) !== "exemplo.json")
  .sort();

const now = Date.now();
// Three explicit buckets (channel separation): canal 1 OPENBOT_DIRECT,
// canal 2 ORCA_LOCAL, and legacy specs without explicit routing. Never
// infer canal 2 from "not OPENBOT_DIRECT".
const queues = { canal1_openbot_direct: [], canal2_orca_local: [], legacy_no_target: [] };
// Batched lookups (ADR-0004): ONE git log for every spec's newest commit
// (log is newest-first, so the first occurrence of a path wins) + git grep
// for explicit routing. Per-spec git spawns (~3/spec) made this panel take
// >90s on this host.
const specCommit = parseSpecCommitLog(
  gitOk(["log", "--pretty=format:%H|%ct", "--name-only", "origin/main", "--", "agents/specs", ...(repoPrefix ? [":/agents/specs"] : [])]) || "",
  repoPrefix,
);
function grepSpecRouting(value) {
  const set = new Set();
  const pattern = `"execution_target"[[:space:]]*:[[:space:]]*"${value}"|"destination"[[:space:]]*:[[:space:]]*"${value}"`;
  const r = spawnSync("git", ["grep", "-l", "-E", pattern, "origin/main", "--", "agents/specs"], {
    cwd: root,
    encoding: "utf8",
    timeout: 60000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const l of (r.stdout || "").split(/\r?\n/)) {
    const t = l.trim().replace(/^origin\/main:/, "");
    if (t) set.add(t);
  }
  return set;
}
const openbotSet = grepSpecRouting("OPENBOT_DIRECT");
const orcaLocalSet = grepSpecRouting("ORCA_LOCAL");
for (const specPath of specPaths) {
  const commit = specCommit.get(specPath);
  if (!commit) continue;
  const sha8 = commit.shaFull.slice(0, 8);
  if (pairStatuses.has(`${specPath}@${sha8}`)) continue;
  const target = orcaLocalSet.has(specPath)
    ? "canal2_orca_local"
    : openbotSet.has(specPath)
      ? "canal1_openbot_direct"
      : "legacy_no_target";
  queues[target].push({ specPath, sha8, ageMin: Math.round((now - (commit.commitSec || 0) * 1000) / 60000) });
}
for (const q of Object.values(queues)) q.sort((a, b) => b.ageMin - a.ageMin);

// Channel-mixing detection on origin/main: canal-1 (gpt-spec-watch)
// claim/result for an ORCA_LOCAL spec. Pre-split history is allowlisted
// in scripts/channel-guard.mjs; only NEW mixing raises an alert.
const orcaBasenames = new Set([...orcaLocalSet].map((p) => path.basename(p, ".json")));
const mixing = [];
{
  const tree = (gitOk(["ls-tree", "-r", "--name-only", "origin/main", "results"]) || "").split(/\r?\n/).filter(Boolean);
  const candidateRe = /^results\/(claims\/)?(.+)-[0-9a-f]{8}\.json$/;
  const orcaSpecMap = new Map([...orcaLocalSet].map((p) => [p, { execution_target: "ORCA_LOCAL" }]));
  const claims = [];
  const results = [];
  for (const rel of tree) {
    const m = rel.match(candidateRe);
    if (!m || !orcaBasenames.has(m[2])) continue;
    const raw = gitOk(["show", `origin/main:${repoPrefix}${rel}`]);
    if (!raw) continue;
    let data;
    try { data = JSON.parse(raw); } catch { continue; }
    if (rel.startsWith("results/claims/")) claims.push({ file: rel, data });
    else results.push({ file: rel, data });
  }
  mixing.push(...findChannelMixing({ specs: orcaSpecMap, claims, results }));
}
const newMixing = mixing.filter((v) => !v.allowlisted);
const historicalMixing = mixing.filter((v) => v.allowlisted);

// Log counters (last 8MB of the log, last 60 min for lock/quota rates).
const logPath = path.join(os.homedir(), ".local", "share", "opencode", "log", "opencode.log");
let logTail = "";
try {
  const buf = fs.readFileSync(logPath);
  logTail = buf.subarray(Math.max(0, buf.length - 8 * 1024 * 1024)).toString("utf8");
} catch {}
const hourAgo = now - 60 * 60000;
function countInLastHour(re) {
  let n = 0;
  let last = null;
  for (const line of logTail.split(/\r?\n/)) {
    if (!re.test(line)) continue;
    const t = Date.parse((line.match(/^timestamp=(\S+)/) || [])[1] || "");
    if (!Number.isNaN(t) && t >= hourAgo) {
      n++;
      last = new Date(t).toISOString();
    }
  }
  return { n, last };
}
const sched = countInLastHour(/automation scheduler failed/);
const locks = countInLastHour(/database is locked/);
const quota = countInLastHour(/Free usage limit reached|Insufficient Balance/);

let procCount = null;
if (process.platform === "win32") {
  const r = spawnSync("powershell", ["-NoProfile", "-Command", "(Get-Process opencode -ErrorAction SilentlyContinue).Count"], {
    encoding: "utf8",
    timeout: 30000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const n = Number((r.stdout || "").trim());
  procCount = Number.isFinite(n) ? n : null;
}

const alerts = []; // { key, msg } — key is STABLE (no volatile values; round-2 review)
const failedPairs = [];
const oldestOrca = queues.canal2_orca_local[0] || null;
if (oldestOrca && oldestOrca.ageMin > 30) {
  alerts.push({
    key: orcaPendingAlertKey(oldestOrca.specPath, oldestOrca.sha8),
    msg: `canal 2 ORCA_LOCAL pending older than 30min: ${oldestOrca.specPath}@${oldestOrca.sha8} age=${oldestOrca.ageMin}min`,
  });
}
for (const v of newMixing) {
  alerts.push({
    key: `channel-mixing:${v.file}`,
    msg: `channel mixing: canal 1 (${v.actor}) ${v.kind} for ORCA_LOCAL spec ${v.spec_path} at ${v.file}`,
  });
}
for (const [key, rec] of pairStatuses) {
  const sts = rec.statuses;
  if (sts.length && sts[sts.length - 1] === "failed") {
    failedPairs.push(key);
    const ageMs = rec.lastDate ? now - Date.parse(rec.lastDate) : 0;
    if (!rec.lastDate || ageMs < 7 * 24 * 3600 * 1000) {
      alerts.push({
        key: failedPairAlertKey(key),
        msg: `pair last recorded as failed (needs new spec sha or manual retry): ${key}`,
      });
    }
  }
}

// Alert dedupe (review S4): an hourly exit-2 for a 7-day failed pair is
// noise. Alert ONLY on transitions (new/resolved) vs the previous run's
// persisted alert-key set (.bridge-ops-state.json, gitignored). Manual
// runs set BRIDGE_OPS_NO_STATE=1 to avoid consuming a transition.
// The full current alert set is always reported as panel.allAlerts.
const statePath = path.join(root, ".bridge-ops-state.json");
let prevAlerts = null; // Map key -> msg (null = no usable previous state)
try {
  const prev = JSON.parse(fs.readFileSync(statePath, "utf8"));
  prevAlerts = new Map();
  if (Array.isArray(prev.alerts)) {
    for (const a of prev.alerts) if (a && a.key) prevAlerts.set(a.key, a.msg || a.key);
  } else if (Array.isArray(prev.alertKeys)) {
    // Legacy format (round-1 S4): keys only, msg unknown.
    for (const k of prev.alertKeys) prevAlerts.set(k, k);
  } else {
    prevAlerts = null;
  }
} catch {}
const currentAlertKeys = new Set(alerts.map((a) => a.key));
const newAlerts = prevAlerts === null
  ? alerts
  : alerts.filter((a) => !prevAlerts.has(a.key));
const resolvedAlerts = prevAlerts === null
  ? []
  : [...prevAlerts.entries()].filter(([k]) => !currentAlertKeys.has(k)).map(([, msg]) => msg);
// Persist in BOTH text and --json modes (round-2 fix: json mode used to
// never learn, so it would re-alert on every run).
if (!process.env.BRIDGE_OPS_NO_STATE) {
  try {
    fs.writeFileSync(statePath, JSON.stringify({ alerts, updatedAt: new Date().toISOString() }, null, 2) + "\n", "utf8");
  } catch {}
}

const originMainShort = (gitOk(["rev-parse", "--short", "origin/main"]) || "").trim() || "-";
const panel = {
  generatedAt: new Date().toISOString(),
  originMain: originMainShort,
  queues: {
    canal1_openbot_direct: queues.canal1_openbot_direct,
    canal2_orca_local: queues.canal2_orca_local,
    legacy_no_target: queues.legacy_no_target,
  },
  channelMixing: {
    historicalAllowlisted: historicalMixing.length,
    new: newMixing.map((v) => ({ kind: v.kind, file: v.file, spec_path: v.spec_path, actor: v.actor })),
  },
  indexedPairs: pairStatuses.size,
  failedPairs,
  logLast60m: { schedulerFailed: sched, databaseLocked: locks, quota: quota },
  opencodeProcesses: procCount,
  alerts: newAlerts.map((a) => a.msg),
  allAlerts: alerts.map((a) => a.msg),
  resolvedAlerts,
};

if (asJson) {
  console.log(JSON.stringify(panel, null, 2));
} else {
  console.log("BRIDGE_OPS generated_at=" + panel.generatedAt + " origin_main=" + originMainShort);
  console.log(
    `  queue_canal1_openbot_direct=${queues.canal1_openbot_direct.length} queue_canal2_orca_local=${queues.canal2_orca_local.length} ` +
      `queue_legacy_no_target=${queues.legacy_no_target.length} indexed_pairs=${pairStatuses.size} failed_pairs=${failedPairs.length} ` +
      `opencode_processes=${procCount ?? "-"}`,
  );
  for (const q of ["canal1_openbot_direct", "canal2_orca_local", "legacy_no_target"]) {
    for (const it of queues[q]) console.log(`  pending[${q}]: ${it.specPath}@${it.sha8} age=${it.ageMin}min`);
  }
  console.log(`  channel_mixing: historical_allowlisted=${historicalMixing.length} new=${newMixing.length}`);
  console.log(`  log60m: scheduler_failed=${sched.n} (last ${sched.last || "-"}) database_locked=${locks.n} quota=${quota.n} (last ${quota.last || "-"})`);
  for (const a of newAlerts) console.log(`  ALERT: ${a.msg}`);
  for (const a of resolvedAlerts) console.log(`  RESOLVED: ${a}`);
  if (!newAlerts.length && alerts.length) console.log(`  alerts: none new (${alerts.length} persistent, deduped by transition)`);
  if (!alerts.length) console.log("  alerts: none");
}
process.exit(newAlerts.length ? 2 : 0);
