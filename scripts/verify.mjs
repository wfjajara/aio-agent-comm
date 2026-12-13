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
  "scripts/verify.mjs",
  "test/openbot-webhook.test.mjs",
  "agents/specs/README.md",
  "results/README.md",
  "docs/README.md",
  "docs/operations/backlog.md",
  "docs/operations/verification.md",
  "docs/operations/env-baseline.md",
  "docs/operations/aiox-runtime.md",
  "docs/architecture/ARCHITECTURE.md",
  ".github/workflows/openbot-spec.yml",
  ".github/workflows/test-openbot-bridge.yml",
  ".github/dependabot.yml",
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
  "docs/architecture/ARCHITECTURE.md",
  "agents/specs/README.md",
  "results/README.md",
];
for (const rel of livingDocs) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, "utf8");
  ok(`no lost-accent mojibake in ${rel}`, !/[A-Za-z]\?[a-z]/.test(text));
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

// 5) unit tests (isolated: injected fetch/sleep/now, no network, no FS writes)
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
