#!/usr/bin/env node
// Local gate for gpt-openbot-bridge: structure + spec JSON parse + unit tests.
// Mirrors what the test workflow runs. Zero dependencies (stdlib only).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { specFieldOk, hasLegacyGap } from "./spec-guard.mjs";
import { findChannelMixing } from "./channel-guard.mjs";

const root = process.cwd();
let failed = 0;

function ok(name, cond, detail = "") {
  console.log(`${cond ? "OK" : "FAIL"}  ${name}${detail ? ` - ${detail}` : ""}`);
  if (!cond) failed++;
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", ...opts });
  return { status: r.status ?? 1, stdout: r.stdout || "", stderr: r.stderr || "" };
}

// 1) required files (P1 standard surface)
const required = [
  "README.md",
  "package.json",
  ".nvmrc",
  ".editorconfig",
  "CHANGELOG.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "LICENSE",
  ".env.example",
  "scripts/openbot-webhook.mjs",
  "scripts/openbot-healthcheck.mjs",
  "scripts/openbot-healthcheck.ps1",
  "scripts/notify-openbot.mjs",
  "scripts/verify.mjs",
  "test/openbot-webhook.test.mjs",
  "test/openbot-healthcheck.test.mjs",
  "agents/specs/README.md",
  "results/README.md",
  "results/STATUS.md",
  "docs/README.md",
  "docs/operations/backlog.md",
  "docs/operations/verification.md",
  "docs/operations/env-baseline.md",
  "docs/operations/aiox-runtime.md",
  "docs/operations/return-contract.md",
  "docs/operations/gpt-loop.md",
  "docs/operations/orca-commander.md",
  "docs/architecture/ARCHITECTURE.md",
  "docs/security/README.md",
  "docs/reports/README.md",
  ".github/workflows/openbot-spec.yml",
  ".github/workflows/test-openbot-bridge.yml",
  ".github/dependabot.yml",
  ".github/CODEOWNERS",
  ".gitattributes",
  ".gitignore",
];
for (const rel of required) ok(`exists ${rel}`, fs.existsSync(path.join(root, rel)));

// 2) encoding guard: living docs must not contain literal '?' where an accented
// char was lost (the 2026-12-12 mojibake class seen in sibling repos).
const livingDocs = [
  "README.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "docs/README.md",
  "docs/operations/backlog.md",
  "docs/operations/verification.md",
  "docs/operations/env-baseline.md",
  "docs/operations/aiox-runtime.md",
  "docs/operations/return-contract.md",
  "docs/operations/gpt-loop.md",
  "docs/operations/orca-commander.md",
  "docs/architecture/ARCHITECTURE.md",
  "docs/security/README.md",
  "docs/reports/README.md",
  "agents/specs/README.md",
  "results/README.md",
  "results/STATUS.md",
  "docs/operations/openbot-healthcheck.md",
  ".env.example",
  ".github/workflows/openbot-spec.yml",
  ".github/workflows/test-openbot-bridge.yml",
];
const strictDecoder = new TextDecoder("utf-8", { fatal: true });
for (const rel of livingDocs) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) continue;
  let text = null;
  try {
    text = strictDecoder.decode(fs.readFileSync(p));
  } catch {
    text = null;
  }
  ok(`strict UTF-8 decode ${rel}`, text !== null);
  if (text !== null) {
    const clean = text.replace(/https?:\/\/\S+/g, "");
    ok(`no lost-accent mojibake in ${rel}`, !/[A-Za-z]\?[a-z]/.test(clean));
  }
}

// 3) every agent spec must parse as JSON and satisfy the additive spec
//    contract (Fase 2, 2026-12-13): status is always required; id/version/
//    purpose/created are required for NEW specs. Legacy gaps are allowlisted
//    per file+field below and reported as WARN instead of FAIL. additional
//    properties stay allowed; there is deliberately no status enum and no
//    date-format check (legacy specs use varied values -- survey 2026-12-13).
const specsDir = path.join(root, "agents", "specs");
const specs = fs.existsSync(specsDir)
  ? fs.readdirSync(specsDir).filter((f) => f.endsWith(".json"))
  : [];
const specsByPath = new Map();
ok(`agent specs present (${specs.length})`, specs.length > 0);
// legacySpecGaps + specFieldOk live in scripts/spec-guard.mjs (shared
// with test/spec-guard.test.mjs) so the allowlist rule tested there is
// the same rule applied below.
for (const f of specs) {
  let data = null;
  let good = true;
  try {
    data = JSON.parse(fs.readFileSync(path.join(specsDir, f), "utf8"));
  } catch {
    good = false;
  }
  ok(`spec JSON parses: agents/specs/${f}`, good);
  if (!good) continue;
  const isObject = data !== null && typeof data === "object" && !Array.isArray(data);
  ok(`spec is a JSON object: agents/specs/${f}`, isObject);
  if (!isObject) continue;
  specsByPath.set(`agents/specs/${f}`, data);
  if (specFieldOk(data, "status")) {
    ok(`spec status required: agents/specs/${f}`, true);
  } else if (hasLegacyGap(f, "status")) {
    console.log(`WARN  spec legacy gap status (allowlisted): agents/specs/${f}`);
  } else {
    ok(`spec status required: agents/specs/${f}`, false);
  }
  for (const field of ["id", "purpose"]) {
    if (field in data) ok(`spec ${field} type when present: agents/specs/${f}`, specFieldOk(data, field));
  }
  if ("version" in data) ok(`spec version type when present: agents/specs/${f}`, specFieldOk(data, "version"));
  for (const field of ["created_at", "createdAt"]) {
    if (field in data) ok(`spec ${field} type when present: agents/specs/${f}`, specFieldOk(data, field));
  }
  const requiredNow = [
    ["id", "id" in data],
    ["version", "version" in data],
    ["purpose", "purpose" in data],
    ["created_at", "created_at" in data || "createdAt" in data],
  ];
  for (const [field, present] of requiredNow) {
    if (present) continue;
    if (hasLegacyGap(f, field)) {
      console.log(`WARN  spec legacy gap ${field} (allowlisted): agents/specs/${f}`);
    } else {
      ok(`spec ${field} required for new specs: agents/specs/${f}`, false);
    }
  }
  // execution_target (ADR-0001): mandatory for NEW specs (created on/after
  // 2026-12-15). Absent on legacy specs = ORCA_LOCAL default (survey
  // 2026-12-15: only 3/30 specs carry the field, all OPENBOT_DIRECT);
  // editing legacy specs to add it would change their sha and re-queue
  // execution, so those stay WARN-allowlisted.
  if ("execution_target" in data) {
    ok(
      `spec execution_target value: agents/specs/${f}`,
      ["ORCA_LOCAL", "OPENBOT_DIRECT"].includes(data.execution_target),
    );
  } else if (hasLegacyGap(f, "execution_target")) {
    console.log(`WARN  spec legacy gap execution_target (allowlisted): agents/specs/${f}`);
  } else {
    const createdMs = Date.parse(data.created_at || data.createdAt || "");
    const isNew = !Number.isNaN(createdMs) && createdMs >= Date.parse("2026-12-15T00:00:00Z");
    if (isNew) {
      ok(`spec execution_target required for new specs: agents/specs/${f}`, false);
    } else {
      console.log(`WARN  spec legacy gap execution_target (allowlisted): agents/specs/${f}`);
    }
  }
}

// 4) .env must exist only as an untracked local file, never in git
const trackedEnv = run("git", ["ls-files", "--", ".env"], { cwd: root });
ok(".env not tracked by git", trackedEnv.status === 0 && trackedEnv.stdout.trim() === "");

// 5) return channel: every result JSON parses and is indexed in results/STATUS.md
//    (contract v1: docs/operations/return-contract.md). New-schema results also
//    must carry the required v1 fields with a valid status enum.
const resultsDir = path.join(root, "results");
const resultFiles = fs.existsSync(resultsDir)
  ? fs.readdirSync(resultsDir).filter((f) => f.endsWith(".json")).sort()
  : [];
const statusPath = path.join(resultsDir, "STATUS.md");
const statusText = fs.existsSync(statusPath) ? fs.readFileSync(statusPath, "utf8") : "";
ok(`results present and indexed (${resultFiles.length})`, resultFiles.length > 0 && statusText.length > 0);
for (const f of resultFiles) {
  let data = null;
  let good = true;
  try {
    data = JSON.parse(fs.readFileSync(path.join(resultsDir, f), "utf8"));
  } catch {
    good = false;
  }
  ok(`result JSON parses: results/${f}`, good);
  ok(`result indexed in STATUS.md: results/${f}`, statusText.includes(`results/${f}`));
  if (good && data && data.schema === "gpt-openbot-bridge/result@1") {
    const requiredFields = ["spec_id", "spec_path", "spec_sha", "summary", "finished_at"];
    const fieldsOk = requiredFields.every((k) => typeof data[k] === "string" && data[k].length > 0);
    const statusOk = ["done", "failed", "rejected_needs_approval"].includes(data.status);
    ok(`result@1 fields+status: results/${f}`, fieldsOk && statusOk);
  }
}

// 5a) channel separation hard gate: no NEW canal-1 (gpt-spec-watch)
//     claim/result for an ORCA_LOCAL spec (canal 2 / AIO Agent Bridge).
//     Pre-split history is allowlisted explicitly by filename in
//     scripts/channel-guard.mjs.
const claimsDir = path.join(resultsDir, "claims");
const claimFiles = fs.existsSync(claimsDir)
  ? fs.readdirSync(claimsDir).filter((f) => f.endsWith(".json")).sort()
  : [];
const claimRecords = [];
for (const f of claimFiles) {
  try {
    claimRecords.push({ file: `results/claims/${f}`, data: JSON.parse(fs.readFileSync(path.join(claimsDir, f), "utf8")) });
  } catch {
    // unparsable claim is ignored here; claim files are evidence, not gates
  }
}
const resultRecords = [];
for (const f of resultFiles) {
  try {
    resultRecords.push({ file: `results/${f}`, data: JSON.parse(fs.readFileSync(path.join(resultsDir, f), "utf8")) });
  } catch {
    // result parse failure already reported above
  }
}
const mixing = findChannelMixing({ specs: specsByPath, claims: claimRecords, results: resultRecords });
const newMixing = mixing.filter((v) => !v.allowlisted);
const historicalMixing = mixing.filter((v) => v.allowlisted);
ok(
  "channel separation: no new canal-1 ORCA_LOCAL claim/result",
  newMixing.length === 0,
  `${historicalMixing.length} historical allowlisted, ${newMixing.length} new`,
);
for (const v of newMixing) {
  ok(
    `channel separation ${v.kind} ${v.file}`,
    false,
    `canal 1 (${v.actor}) touched ORCA_LOCAL spec ${v.spec_path}; add to channel-guard allowlist only for pre-split history`,
  );
}

// 5b) docs index integrity (estate P2): docs/README.md must link the living
//     operations docs + SECURITY.md, and every relative link in it must
//     resolve on disk (the 2026-12-12 reports link rotted silently). ADR
//     numbers under docs/ must be unique (vacuous until the first ADR lands).
const docsIndexPath = path.join(root, "docs", "README.md");
const docsIndex = fs.existsSync(docsIndexPath) ? fs.readFileSync(docsIndexPath, "utf8") : "";
for (const needle of ["operations/backlog.md", "operations/verification.md", "SECURITY.md"]) {
  ok(`docs/README.md links ${needle}`, docsIndex.includes(needle));
}
const adrNumbers = new Map();
function walkDocs(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkDocs(full);
    else {
      const m = entry.name.match(/^ADR-(\d+)/i);
      if (m) adrNumbers.set(m[1], (adrNumbers.get(m[1]) || 0) + 1);
    }
  }
}
if (fs.existsSync(path.join(root, "docs"))) walkDocs(path.join(root, "docs"));
for (const [num, count] of adrNumbers) ok(`ADR number ${num} unique`, count === 1, `${count} files`);
{
  const linkRe = /\]\(([^)\s]+)\)/g;
  let match;
  while ((match = linkRe.exec(docsIndex)) !== null) {
    const target = match[1].split("#")[0];
    if (!target || /^(https?:|mailto:)/.test(target)) continue;
    ok(`docs/README.md link resolves: ${target}`, fs.existsSync(path.join(root, "docs", target)));
  }
}

// 6) unit tests (isolated: injected fetch/sleep/now, no network, no FS writes)
// NOTE(2026-12-13): pass explicit test files, not the bare directory.
// Node >=22 treats a directory argument as a module path (MODULE_NOT_FOUND
// on Node 24 CI, reproduced); newer Node accepts directories, which masked
// the bug locally. Explicit files work on every supported version.
const testDir = path.join(root, "test");
const testFiles = fs.existsSync(testDir)
  ? fs.readdirSync(testDir)
      .filter((f) => /\.test\.(mjs|cjs|js)$/.test(f))
      .sort()
      .map((f) => path.join("test", f))
  : [];
const test = run(process.execPath, ["--test", ...testFiles], { cwd: root });
ok(`node --test (${testFiles.length} files)`, test.status === 0, test.status === 0 ? "pass" : `exit ${test.status}`);
if (test.status !== 0 && test.stderr) console.log(String(test.stderr).trim().split(/\r?\n/).slice(-15).join("\n"));
for (const line of String(test.stdout || "").split(/\r?\n/)) {
  if (/(tests|pass|fail|skipped|cancelled)\s+\d+/.test(line)) console.log(`  ${line.trim()}`);
}

console.log(failed === 0 ? "\nALL OK" : `\n${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
