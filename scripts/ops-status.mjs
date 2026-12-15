#!/usr/bin/env node
// Operational panel for the bridge (ADR-0004) — zero-dep, read-only.
//
// Answers in one screen what used to require manual log archaeology:
// pending specs by queue with ages, indexed results, recent scheduler /
// DB-lock / quota failures from the OpenCode log, and live opencode
// process count. Exit 2 when an alert threshold trips (pending ORCA spec
// older than 30 min, or a pair last recorded as `failed` within 7 days)
// so schedulers surface it as a failed run.
//
//   node scripts/ops-status.mjs [--offline] [--json]
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
const statusText = gitOk(["show", "origin/main:results/STATUS.md"]) || "";
const clean = statusText.replace(/\0/g, "");

// Tolerant pair extraction (pipe rows + comma rows + garbled appends).
// key -> { statuses: [...] in file order, lastDate: ISO string|null }
const pairStatuses = new Map();
for (const line of clean.split(/\r?\n/)) {
  const m = line.match(/(agents\/specs\/[\w.\-]+\.json)\s*[,|]\s*([0-9a-f]{8})(?![0-9a-f])\s*[,|]?\s*(done|failed|rejected_needs_approval)?/);
  if (!m) continue;
  const key = `${m[1]}@${m[2]}`;
  if (!pairStatuses.has(key)) pairStatuses.set(key, { statuses: [], lastDate: null });
  const rec = pairStatuses.get(key);
  if (m[3]) rec.statuses.push(m[3]);
  const dates = line.match(/\d{4}-\d{2}-\d{2}T[\d:\.Z+-]+/g);
  if (dates && dates.length) rec.lastDate = dates[dates.length - 1];
}

const specPaths = (gitOk(["ls-tree", "-r", "--name-only", "origin/main", "agents/specs"]) || "")
  .split(/\r?\n/)
  .filter((p) => p.endsWith(".json") && path.basename(p) !== "exemplo.json")
  .sort();

const now = Date.now();
const queues = { orca_local: [], openbot_direct: [] };
// Batched lookups (ADR-0004): ONE git log for every spec's newest commit
// (log is newest-first, so the first occurrence of a path wins) + ONE
// git grep for OPENBOT_DIRECT specs. Per-spec git spawns (~3/spec) made
// this panel take >90s on this host.
const specCommit = new Map();
let curCommit = null;
for (const line of (gitOk(["log", "--pretty=format:%H|%ct", "--name-only", "origin/main", "--", "agents/specs"]) || "").split(/\r?\n/)) {
  const h = line.match(/^([0-9a-f]{40})\|(\d+)$/);
  if (h) {
    curCommit = { sha: h[1], sec: Number(h[2]) };
    continue;
  }
  const p = line.trim();
  if (p && curCommit && !specCommit.has(p)) specCommit.set(p, curCommit);
}
const openbotSet = new Set();
{
  const r = spawnSync("git", ["grep", "-l", "execution_target.*OPENBOT_DIRECT", "origin/main", "--", "agents/specs"], {
    cwd: root,
    encoding: "utf8",
    timeout: 60000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const l of (r.stdout || "").split(/\r?\n/)) {
    const t = l.trim().replace(/^origin\/main:/, "");
    if (t) openbotSet.add(t);
  }
}
for (const specPath of specPaths) {
  const commit = specCommit.get(specPath);
  if (!commit) continue;
  const sha8 = commit.sha.slice(0, 8);
  if (pairStatuses.has(`${specPath}@${sha8}`)) continue;
  const target = openbotSet.has(specPath) ? "openbot_direct" : "orca_local";
  queues[target].push({ specPath, sha8, ageMin: Math.round((now - commit.sec * 1000) / 60000) });
}
queues.orca_local.sort((a, b) => b.ageMin - a.ageMin);
queues.openbot_direct.sort((a, b) => b.ageMin - a.ageMin);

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

const alerts = [];
const failedPairs = [];
const oldestOrca = queues.orca_local[0] || null;
if (oldestOrca && oldestOrca.ageMin > 30) {
  alerts.push(`ORCA pending older than 30min: ${oldestOrca.specPath}@${oldestOrca.sha8} age=${oldestOrca.ageMin}min`);
}
for (const [key, rec] of pairStatuses) {
  const sts = rec.statuses;
  if (sts.length && sts[sts.length - 1] === "failed") {
    failedPairs.push(key);
    const ageMs = rec.lastDate ? now - Date.parse(rec.lastDate) : 0;
    if (!rec.lastDate || ageMs < 7 * 24 * 3600 * 1000) {
      alerts.push(`pair last recorded as failed (needs new spec sha or manual retry): ${key}`);
    }
  }
}

const originMainShort = (gitOk(["rev-parse", "--short", "origin/main"]) || "").trim() || "-";
const panel = {
  generatedAt: new Date().toISOString(),
  originMain: originMainShort,
  queues: { orca_local: queues.orca_local, openbot_direct: queues.openbot_direct },
  indexedPairs: pairStatuses.size,
  failedPairs,
  logLast60m: { schedulerFailed: sched, databaseLocked: locks, quota: quota },
  opencodeProcesses: procCount,
  alerts,
};

if (asJson) {
  console.log(JSON.stringify(panel, null, 2));
} else {
  console.log("BRIDGE_OPS generated_at=" + panel.generatedAt + " origin_main=" + originMainShort);
  console.log(`  queue_orca_local=${queues.orca_local.length} queue_openbot_direct=${queues.openbot_direct.length} indexed_pairs=${pairStatuses.size} failed_pairs=${failedPairs.length} opencode_processes=${procCount ?? "-"}`);
  for (const q of ["orca_local", "openbot_direct"]) {
    for (const it of queues[q]) console.log(`  pending[${q}]: ${it.specPath}@${it.sha8} age=${it.ageMin}min`);
  }
  console.log(`  log60m: scheduler_failed=${sched.n} (last ${sched.last || "-"}) database_locked=${locks.n} quota=${quota.n} (last ${quota.last || "-"})`);
  for (const a of alerts) console.log(`  ALERT: ${a}`);
  if (!alerts.length) console.log("  alerts: none");
}
process.exit(alerts.length ? 2 : 0);
