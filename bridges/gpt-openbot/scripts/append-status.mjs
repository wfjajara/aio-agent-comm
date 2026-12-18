#!/usr/bin/env node
// Single writer for results/STATUS.md (ADR-0002) — zero-dep.
//
// Every producer (OpenBot gpt-spec-watch, local fallback dispatcher,
// manual executor sessions) MUST append the STATUS row through this
// helper instead of hand-appending lines. Hand appends in the wild
// produced comma rows and one UTF-16LE-garbled line, which silently
// broke the strict pipe-table readers (watcher pending miscounts).
//
// The helper guarantees:
//  - pipe-table row in the exact STATUS.md header format, UTF-8;
//  - spec_sha8 derived from git (last commit touching the spec on
//    origin/main) unless --spec-sha is given explicitly;
//  - duplicate (spec_path, spec_sha8) pairs are rejected (exit 3);
//  - obvious secret shapes in any argument are rejected (exit 4);
//  - append-only: existing bytes are never rewritten.
//
//   node scripts/append-status.mjs --spec-path agents/specs/<x>.json \
//     --status done|failed|rejected_needs_approval \
//     --files results/<x>-<sha8>.json,results/<x>-<sha8>.md [--dry-run]
//
// Exit codes: 0 appended (or dry-run ok), 2 usage, 3 duplicate, 4 secret-shape.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const statusPath = path.join(root, "results", "STATUS.md");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");

function argVal(name) {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
}
function fail(code, msg) {
  console.error(`APPEND_STATUS refused: ${msg}`);
  process.exit(code);
}

const specPath = argVal("--spec-path");
const status = argVal("--status");
const files = argVal("--files") || "";
if (!specPath || !/^agents\/specs\/[\w.\-]+\.json$/.test(specPath)) {
  fail(2, "--spec-path must look like agents/specs/<name>.json");
}
if (!["done", "failed", "rejected_needs_approval"].includes(status || "")) {
  fail(2, "--status must be done|failed|rejected_needs_approval");
}
const secretShape = /(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY|(^|[;\s])(token|secret|password|api[_-]?key)\s*[:=])/i;
if (secretShape.test(`${specPath} ${status} ${files} ${argVal("--finished-at") || ""}`)) {
  fail(4, "argument matches a secret shape (never record credentials in STATUS)");
}

function git(args2) {
  return execFileSync("git", args2, { cwd: root, encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "pipe"] });
}

let repoPrefix = "";
try {
  repoPrefix = git(["rev-parse", "--show-prefix"]).trim();
} catch {}

let specSha = argVal("--spec-sha") || "";
if (!specSha) {
  try {
    git(["fetch", "--quiet", "origin", "main"]);
    specSha = git(["log", "-1", "--follow", "--format=%H", "origin/main", "--", specPath]).trim();
  } catch {}
}
if (!specSha) {
  try {
    specSha = git(["log", "-1", "--follow", "--format=%H", "HEAD", "--", specPath]).trim();
  } catch {}
}
if (!/^[0-9a-f]{8,40}$/.test(specSha)) fail(2, "could not determine spec sha (git log failed)");
const sha8 = specSha.slice(0, 8);

let specId = path.basename(specPath, ".json");
try {
  const spec = JSON.parse(fs.readFileSync(path.join(root, specPath), "utf8"));
  specId = spec.spec_id || spec.id || specId;
} catch {}

if (/[|\r\n]/.test(files)) {
  fail(2, "--files must not contain '|' or newlines (it becomes a STATUS pipe-table cell)");
}
const finishedAtArg = argVal("--finished-at") || "";
if (/[|\r\n]/.test(finishedAtArg)) {
  fail(2, "--finished-at must not contain '|' or newlines");
}
specId = String(specId).replace(/[|\r\n]+/g, "-");

const statusText = fs.existsSync(statusPath) ? fs.readFileSync(statusPath, "utf8") : "";
const clean = statusText.replace(/\0/g, "");
const pairRe = new RegExp(
  `${specPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[,|]\\s*${sha8}(?![0-9a-f])`,
);
if (pairRe.test(clean)) {
  fail(3, `duplicate pair already in STATUS: ${specPath}@${sha8}`);
}
// Also refuse pairs already on origin/main: a stale local STATUS must not
// re-add a row another producer already pushed (review 2026-12-15).
// Refresh the ref first (best-effort): with --spec-sha given, no fetch has
// happened yet and origin/main could be stale (round-2 review).
if (!dryRun) {
  try {
    git(["fetch", "--quiet", "origin", "main"]);
  } catch {}
}
try {
  const originClean = git(["show", `origin/main:${repoPrefix}results/STATUS.md`]).replace(/\0/g, "");
  if (pairRe.test(originClean)) {
    fail(3, `duplicate pair already in origin/main STATUS: ${specPath}@${sha8}`);
  }
} catch {
  // origin/main ref unavailable locally: local check above already ran.
  // (fail(3) above exits the process directly, so it never lands here.)
}

const finishedAt = finishedAtArg || new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const row = `| ${specId} | ${specPath} | ${sha8} | ${status} | ${files} | ${finishedAt} |`;
if (dryRun) {
  console.log(`APPEND_STATUS dry-run ok row=${row}`);
  process.exit(0);
}
const prefix = statusText.length && !statusText.endsWith("\n") ? "\n" : "";
fs.appendFileSync(statusPath, `${prefix}${row}\n`, "utf8");
console.log(`APPEND_STATUS ok pair=${specPath}@${sha8} status=${status} row=${row}`);
