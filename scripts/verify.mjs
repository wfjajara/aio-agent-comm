#!/usr/bin/env node
// Local gate for gpt-openbot-bridge: structure + spec JSON parse + unit tests.
// Mirrors what the test workflow runs. Zero dependencies (stdlib only).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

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
  "scripts/notify-openbot.mjs",
  "scripts/verify.mjs",
  "test/openbot-webhook.test.mjs",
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
  "agents/specs/README.md",
  "results/README.md",
  "results/STATUS.md",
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

// 3) every agent spec must parse as JSON (syntax only — no schema validation yet)
const specsDir = path.join(root, "agents", "specs");
const specs = fs.existsSync(specsDir)
  ? fs.readdirSync(specsDir).filter((f) => f.endsWith(".json"))
  : [];
ok(`agent specs present (${specs.length})`, specs.length > 0);
for (const f of specs) {
  let good = true;
  try {
    JSON.parse(fs.readFileSync(path.join(specsDir, f), "utf8"));
  } catch {
    good = false;
  }
  ok(`spec JSON parses: agents/specs/${f}`, good);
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
