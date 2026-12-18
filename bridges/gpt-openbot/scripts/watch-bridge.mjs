#!/usr/bin/env node
// Local bridge watcher (Option B): zero-dep, read-only w.r.t. the repo.
//
// Each run fetches origin/main (remote-tracking only; never touches the
// working tree), compares agents/specs/*.json against results/STATUS.md,
// and appends a line to the notification log ONLY when something changed:
// a new result row, a newly-seen pending spec, or a pending spec that has
// been waiting over the reminder threshold. State is local and ignored
// (.bridge-watch-state.json). Designed to be scheduled every minute by
// Orca automation; safe to run by hand:
//
//   node scripts/watch-bridge.mjs [--dry-run]
//
// Log destination: $BRIDGE_WATCH_LOG or the Dropbox operations folder.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadApiConfig, summarizeResult } from "./openai-bridge.mjs";
import { parseDoneKeys, parseSpecCommitLog } from "./status-lib.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dryRun = process.argv.includes("--dry-run");
const REMIND_MS = 30 * 60 * 1000;
const statePath = path.join(root, ".bridge-watch-state.json");
const defaultLog = path.join(
  process.env.USERPROFILE || root,
  "Dropbox",
  "04 — AIO — Operação & Sistemas",
  "05 — Governança Operacional",
  "bridge-watch-notifications.md",
);
const logPath = process.env.BRIDGE_WATCH_LOG || defaultLog;

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", timeout: 30000 });
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(statePath, "utf8"));
  } catch {
    return { seenResults: {}, pendingNotified: {} };
  }
}

function saveState(state) {
  const tmp = `${statePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, statePath);
}

function appendLog(lines) {
  if (dryRun || lines.length === 0) return;
  const dir = path.dirname(logPath);
  fs.mkdirSync(dir, { recursive: true });
  const header = fs.existsSync(logPath)
    ? ""
    : "# Bridge watch — notificações locais (gpt-openbot-bridge)\n\n" +
      "Gerado por scripts/watch-bridge.mjs (vigia local, Opção B). Append-only.\n\n";
  fs.appendFileSync(logPath, header + lines.join("\n") + "\n", "utf8");
}

if (!dryRun) git(["fetch", "--quiet", "origin", "main"]);

// Dry-run on a never-fetched clone has no origin/main ref: fall back to
// HEAD so --dry-run stays usable offline (review 2026-12-15).
const REF = (() => {
  try {
    git(["rev-parse", "--verify", "--quiet", "origin/main"]);
    return "origin/main";
  } catch {
    return "HEAD";
  }
})();

let repoPrefix = "";
try {
  repoPrefix = git(["rev-parse", "--show-prefix"]).trim();
} catch {}

const statusText = git(["show", `${REF}:${repoPrefix}results/STATUS.md`]);
const rows = [];
for (const line of statusText.split(/\r?\n/)) {
  const m = line.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/);
  if (m && m[1] !== "spec_id" && !m[1].startsWith("---")) {
    rows.push({
      specId: m[1],
      specPath: m[2],
      specSha: m[3],
      status: m[4],
      files: m[5].split(",").map((s) => s.trim()).filter(Boolean),
    });
  }
}
// Done keys via shared tolerant parser (status-lib.mjs): strict pipe rows
// plus comma/UTF-16LE-garbled appends, so an already-returned spec is not
// reported pending forever.
const doneKeys = parseDoneKeys(statusText);
for (const r of rows) doneKeys.add(`${r.specPath}@${r.specSha}`);

const specPaths = git(["ls-tree", "-r", "--name-only", REF, "agents/specs"])
  .split(/\r?\n/)
  .filter((p) => p.endsWith(".json"))
  .sort();

// Batched sha lookup: ONE git log (--name-only, newest first) instead of
// one git spawn per spec — per-spec spawns made each 1-min tick take >60s
// on this host and pile up behind the scheduler (ADR-0004). The webhook
// (agent.spec.updated) remains the ack-primary channel; this polling is
// reconciliation/notification only (ADR-0006).
const specCommit = parseSpecCommitLog(
  git(["log", "--pretty=format:%H", "--name-only", REF, "--", "agents/specs", ...(repoPrefix ? [":/agents/specs"] : [])]),
  repoPrefix,
);
function specOrcaLocal(specPath) {
  // G5: ORCA_LOCAL specs belong to canal 2 (ai-agent-bridge) and must not be
  // reported as pending on canal 1 (they are never sent to OpenBot).
  try {
    const spec = JSON.parse(git(["show", `${REF}:${repoPrefix}${specPath}`]));
    return spec?.execution_target === "ORCA_LOCAL" || spec?.destination === "ORCA_LOCAL";
  } catch {
    return false;
  }
}

const pending = [];
for (const specPath of specPaths) {
  const sha8 = (specCommit.get(specPath)?.shaFull || "").slice(0, 8);
  if (sha8 && !doneKeys.has(`${specPath}@${sha8}`) && !specOrcaLocal(specPath)) {
    pending.push({ specPath, sha8 });
  }
}

const state = loadState();
const now = new Date();
const lines = [];
const apiConfig = loadApiConfig({ root });

for (const row of rows) {
  const key = `${row.specPath}@${row.specSha}`;
  if (!state.seenResults[key]) {
    state.seenResults[key] = now.toISOString();
    lines.push(
      `- [${now.toISOString()}] RESULT ${row.specId} status=${row.status} spec=${row.specPath}@${row.specSha}`,
    );
    // Option C (primary when funded): one bounded API summary per new
    // result. Missing key / exhausted balance / any failure falls back to
    // the plain RESULT line above — the GitHub loop keeps working.
    if (!dryRun && apiConfig.key) {
      try {
        const res = await summarizeResult({ root, row, config: apiConfig });
        if (res.ok) {
          const text = res.text.replace(/\s+/g, " ").slice(0, 500);
          lines.push(
            `- [${now.toISOString()}] API_SUMMARY ${row.specId} model=${res.model} in=${res.usage.inputTokens} out=${res.usage.outputTokens} :: ${text}`,
          );
        } else {
          lines.push(
            `- [${now.toISOString()}] API_FALLBACK ${row.specId} reason=${res.error} (loop GitHub atual segue)`,
          );
        }
      } catch {
        lines.push(
          `- [${now.toISOString()}] API_FALLBACK ${row.specId} reason=exception (loop GitHub atual segue)`,
        );
      }
    }
  }
}

for (const item of pending) {
  const key = `${item.specPath}@${item.sha8}`;
  const last = state.pendingNotified[key] ? Date.parse(state.pendingNotified[key]) : NaN;
  if (Number.isNaN(last) || now.getTime() - last >= REMIND_MS) {
    state.pendingNotified[key] = now.toISOString();
    lines.push(
      `- [${now.toISOString()}] PENDING ${item.specPath}@${item.sha8} aguardando retorno do OpenBot (gpt-spec-watch)`,
    );
  }
}

// Forget pending entries that are no longer pending.
for (const key of Object.keys(state.pendingNotified)) {
  if (!pending.some((p) => `${p.specPath}@${p.sha8}` === key)) delete state.pendingNotified[key];
}

appendLog(lines);
if (!dryRun) saveState(state);

const statusHash = crypto.createHash("sha256").update(statusText).digest("hex").slice(0, 12);
console.log(
  `BRIDGE_WATCH ${dryRun ? "DRY-RUN " : ""}ok results=${rows.length} pending=${pending.length} ` +
    `new=${lines.length} statusHash=${statusHash} log=${logPath}`,
);
for (const item of pending) console.log(`  pending: ${item.specPath}@${item.sha8}`);
for (const line of lines) console.log(`  ${line}`);
