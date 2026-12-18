#!/usr/bin/env node
// Claim ledger for bridge specs (ADR-0001) — zero-dep.
//
// Before a producer executes a pending spec it must CLAIM the pair
// (spec_path, spec_sha8) by committing results/claims/<basename>-<sha8>.json
// and pushing to origin/main. The push is the distributed lock: if another
// producer claimed first, the push is rejected / the claim file is already
// on origin, and this script exits 4 (already claimed) WITHOUT executing.
// This replaces time-based heuristics as the duplicate-execution guard
// (the dispatcher's 30-min age threshold remains as a courtesy window for
// the primary OpenBot producer, which does not consult the ledger yet).
//
// Run inside the dedicated executor clone (never the shared working tree).
//
//   node scripts/claim-spec.mjs --spec-path agents/specs/<x>.json [--producer <name&gt;] [--dry-run]
//   node scripts/claim-spec.mjs --spec-path agents/specs/<x>.json --status done|abandoned
//
// Exit codes: 0 claimed/updated, 2 usage, 3 already-done (in STATUS),
//             4 already-claimed (by someone else), 5 push failed.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");

function argVal(name) {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
}
function fail(code, msg) {
  console.error(`CLAIM_SPEC ${msg}`);
  process.exit(code);
}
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

const specPath = argVal("--spec-path");
const producer = argVal("--producer") || "local-dispatcher";
const updateStatus = argVal("--status"); // null = create claim; done|abandoned = update
if (!specPath || !/^agents\/specs\/[\w.\-]+\.json$/.test(specPath)) {
  fail(2, "usage: --spec-path agents/specs/<name>.json [--producer <name>] [--status done|abandoned] [--dry-run]");
}
if (updateStatus !== null && !["done", "abandoned"].includes(updateStatus)) {
  fail(2, "--status must be done|abandoned when given");
}
// producer is recorded in a PUBLIC repo file: pin its shape.
if (!/^[\w.\- ]{1,64}$/.test(producer)) {
  fail(2, "--producer must match /^[\\w.\\- ]{1,64}$/ (recorded publicly in the claim file)");
}

const repoPrefix = (gitOk(["rev-parse", "--show-prefix"]) || "").trim();

function readSpecForRouting() {
  // Prefer origin/main: the claim is for the committed spec sha, so routing
  // must be decided from the same authoritative content (never a dirty copy).
  const txt = gitOk(["show", `origin/main:${repoPrefix}${specPath}`]);
  try { if (txt) return JSON.parse(txt); } catch {}
  const local = path.join(root, specPath);
  try { return JSON.parse(fs.readFileSync(local, "utf8")); } catch { return null; }
}

if (!dryRun) git(["fetch", "--quiet", "origin", "main"]);
// --spec-sha is a test override (producers omit it; sha then comes from git).
let shaFull = argVal("--spec-sha") || "";
if (!/^[0-9a-f]{40}$/.test(shaFull)) {
  shaFull = gitOk(["log", "-1", "--follow", "--format=%H", "origin/main", "--", specPath])?.trim() || "";
}
if (!shaFull) shaFull = gitOk(["log", "-1", "--follow", "--format=%H", "HEAD", "--", specPath])?.trim() || "";
if (!/^[0-9a-f]{40}$/.test(shaFull)) fail(2, `could not determine spec sha for ${specPath}`);
const sha8 = shaFull.slice(0, 8);
const basename = path.basename(specPath, ".json");
const claimRel = `results/claims/${basename}-${sha8}.json`;
const claimAbs = path.join(root, claimRel);
const key = `${specPath}@${sha8}`;

// Already done? (STATUS pair present => result already recorded.)
let statusText = "";
try {
  statusText = git(["show", `origin/main:${repoPrefix}results/STATUS.md`]);
} catch {}
const cleanStatus = statusText.replace(/\0/g, "");
const pairRe = new RegExp(`${specPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[,|]\\s*${sha8}(?![0-9a-f])`);
const alreadyDone = pairRe.test(cleanStatus);

function readOriginClaim() {
  const txt = gitOk(["show", `origin/main:${repoPrefix}${claimRel}`]);
  if (!txt) return null;
  try {
    return JSON.parse(txt);
  } catch {
    return { producer: "unknown", status: "unparsable" };
  }
}
const originClaim = readOriginClaim();

// G5 defense-in-depth: ORCA_LOCAL specs belong to canal 2 (AIO Agent Bridge /
// authorized local Orca executor). The canal-1 OpenBot producer must not
// claim/execute them. Controlled canal-2 operators must pass
// --allow-orca-local explicitly; default is fail-closed refusal.
const specForRouting = readSpecForRouting();
const isOrcaLocal = !!(specForRouting && (specForRouting.execution_target === "ORCA_LOCAL" || specForRouting.destination === "ORCA_LOCAL"));
// Override is double-gated: explicit CLI flag AND environment variable from
// the controlled operator shell. A plain flag in a producer prompt is not
// enough, so canal-1 agents cannot accidentally opt into ORCA_LOCAL claims.
const allowOrcaLocal = args.includes("--allow-orca-local") && process.env.CLAIM_ALLOW_ORCA_LOCAL === "1";
if (!updateStatus && !specForRouting) {
  fail(4, `blocked-unknown-routing ${key} spec could not be read for routing check; refusing claim (fail-closed)`);
}
if (!updateStatus && isOrcaLocal && !allowOrcaLocal) {
  fail(4, `blocked-orca-local ${key} execution_target=ORCA_LOCAL belongs to canal 2 (AIO Agent Bridge); do not claim in gpt-openbot-bridge`);
}

if (!updateStatus) {
  if (alreadyDone) fail(3, `already-done ${key} (STATUS pair present); nothing claimed`);
  if (originClaim && originClaim.status !== "abandoned") {
    fail(4, `already-claimed ${key} by=${originClaim.producer} status=${originClaim.status} at=${originClaim.claimed_at || originClaim.updated_at}`);
  }
  // An "abandoned" claim is a RELEASED lock: re-claiming is the legitimate
  // retry path (round-2: exit-4-forever looped the dispatcher every 30 min
  // without ever re-executing or counting an attempt).
} else if (!originClaim && !fs.existsSync(claimAbs)) {
  fail(2, `no existing claim to update for ${key}`);
}

const nowIso = new Date().toISOString();
const isReclaim = !updateStatus && originClaim?.status === "abandoned";
const claim = {
  schema: "gpt-openbot-bridge/claim@1",
  spec_path: specPath,
  spec_sha: shaFull,
  spec_sha8: sha8,
  producer: updateStatus ? (originClaim?.producer || producer) : producer,
  status: updateStatus || "claimed",
  // A re-claim after abandonment is a NEW claim: reset claimed_at.
  claimed_at: isReclaim ? nowIso : originClaim?.claimed_at || nowIso,
  updated_at: nowIso,
};

if (dryRun) {
  console.log(`CLAIM_SPEC dry-run ok would-${updateStatus ? "update" : "create"} ${key} file=${claimRel} producer=${claim.producer}`);
  process.exit(0);
}

fs.mkdirSync(path.dirname(claimAbs), { recursive: true });
fs.writeFileSync(claimAbs, JSON.stringify(claim, null, 2) + "\n", "utf8");
git(["add", "--", claimRel]);
if (!(gitOk(["diff", "--cached", "--name-only"]) || "").trim()) {
  // Nothing staged: identical claim already local (same-second retry) or
  // an orphan from a failed push. Never crash on an empty commit.
  if (!updateStatus) {
    fail(4, `claim file unchanged locally for ${key} (orphan or same-second retry); reset the executor clone to origin/main`);
  }
  // Update path with nothing staged: the update commit may exist locally
  // from a previous run whose push failed — push if ahead before saying ok.
  const ahead = Number((gitOk(["rev-list", "--count", "origin/main..HEAD"]) || "0").trim() || 0);
  if (ahead > 0) {
    try {
      git(["push", "--quiet", "origin", "main"]);
    } catch {
      fail(5, `claim update commit exists locally but push failed for ${key} (kept in executor clone)`);
    }
  }
  console.log(`CLAIM_SPEC ok ${claim.status} ${key} producer=${claim.producer} file=${claimRel} (already up to date)`);
  process.exit(0);
}
git(["commit", "--quiet", "-m", `chore(claims): ${basename} ${sha8} ${claim.status}`]);

function tryPush() {
  try {
    git(["push", "--quiet", "origin", "main"]);
    return true;
  } catch {
    return false;
  }
}
if (!tryPush()) {
  gitOk(["fetch", "--quiet", "origin", "main"]);
  const winner = readOriginClaim();
  if (winner && !updateStatus && winner.status !== "abandoned") {
    // Discard our orphan claim commit: keeping it would diverge the
    // executor clone and break every future ff-only sync (review bug).
    // BUT only when it is the SOLE ahead commit — a hard reset with older
    // unpublished commits ahead (e.g. a done-unpushed result) would
    // destroy them (round-2 data-loss guard, same class as dispatcher).
    const ahead = Number((gitOk(["rev-list", "--count", "origin/main..HEAD"]) || "0").trim() || 0);
    if (ahead === 1) gitOk(["reset", "--hard", "--quiet", "origin/main"]);
    fail(4, `already-claimed ${key} by=${winner.producer} status=${winner.status} at=${winner.claimed_at || winner.updated_at} (push race lost${ahead === 1 ? "" : `; ${ahead} local commits preserved, operator action needed`})`);
  }
  if (!gitOk(["pull", "--rebase", "--quiet", "origin", "main"])) {
    fail(5, `rebase onto origin/main failed for ${key} (claim commit kept locally in executor clone for inspection)`);
  }
  if (!tryPush()) fail(5, `push failed for ${key} (claim commit kept locally in executor clone for inspection)`);
}
console.log(`CLAIM_SPEC ok ${claim.status} ${key} producer=${claim.producer} file=${claimRel}`);
