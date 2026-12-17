#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = process.cwd();
let failed = 0;

function ok(name, cond, detail = '') {
  const status = cond ? 'OK' : 'FAIL';
  console.log(`${status}  ${name}${detail ? ` - ${detail}` : ''}`);
  if (!cond) failed++;
}

function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

// 1) required files
const required = [
  'README.md',
  'package.json',
  'src/cli/bridge.js',
  'src/services/taskService.js',
  'docs/README.md',
  'docs/operations/IMPLEMENTATION-STATUS.md',
  'docs/operations/env-baseline.md',
  'docs/operations/backlog.md',
  'docs/operations/verification.md',
  'docs/operations/aiox-runtime.md',
  'docs/operations/release-policy.md',
  'docs/architecture/ARCHITECTURE.md',
  'docs/architecture/ADR-0001-hmac-relay-transport.md',
  'docs/architecture/ADR-0002-orca-adapter-contract.md',
  'docs/security/SECURITY-MODEL.md',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'LICENSE',
  '.editorconfig',
  '.gitattributes',
  '.gitignore',
  '.nvmrc',
  '.env.example',
  '.github/CODEOWNERS',
  '.github/dependabot.yml',
  '.github/workflows/ci.yml',
];
for (const rel of required) ok(`exists ${rel}`, fs.existsSync(path.join(root, rel)));

// 1b) encoding guard: living docs must not contain literal '?' where an accented
// char was lost (the 2026-12-12 mojibake class). Pattern: letter + '?' + lowercase.
const livingDocs = [
  'README.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'docs/README.md',
  'docs/operations/backlog.md',
  'docs/operations/env-baseline.md',
  'docs/operations/verification.md',
  'docs/operations/aiox-runtime.md',
  'docs/operations/release-policy.md',
  'docs/operations/IMPLEMENTATION-STATUS.md',
  'docs/security/SECURITY-MODEL.md',
  'docs/architecture/ARCHITECTURE.md',
  'docs/architecture/ADR-0001-hmac-relay-transport.md',
  'docs/architecture/ADR-0002-orca-adapter-contract.md',
];
const strictDecoder = new TextDecoder('utf-8', { fatal: true });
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
    const clean = text.replace(/https?:\/\/\S+/g, '');
    ok(`no lost-accent mojibake in ${rel}`, !/[A-Za-z]\?[a-z]/.test(clean));
  }
}

// 1c) EOL guard: own text files must be LF-only on disk (`.gitattributes`:
 // `* text=auto eol=lf`). Git normalizes CRLF on compare, so Windows editors/
// tools writing CRLF stays invisible in `git status` (2026-12-13 A4 drift:
// 12 own files w/crlf with clean status). Vendor dirs (.aiox-core etc.) and
// `*.ps1` (eol=crlf by attribute) are out of scope.
const ownRoots = ['src', 'tests', 'scripts', 'docs'];
const ownRootFiles = [
  'README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md',
  'package.json', 'package-lock.json', '.editorconfig', '.gitattributes',
  '.env.example', '.nvmrc',
  '.github/workflows/ci.yml', '.github/dependabot.yml', '.github/CODEOWNERS',
];
const ownTextFiles = [...ownRootFiles];
function walkOwn(relDir) {
  const base = path.join(root, relDir);
  if (!fs.existsSync(base)) return;
  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    const rel = `${relDir}/${entry.name}`;
    if (entry.isDirectory()) walkOwn(rel);
    else if (entry.isFile()) ownTextFiles.push(rel);
  }
}
for (const dir of ownRoots) walkOwn(dir);
const crlfFiles = ownTextFiles.filter((rel) => {
  const p = path.join(root, rel);
  return fs.existsSync(p) && fs.readFileSync(p, 'utf8').includes('\r\n');
});
ok(
  `own files LF-only (no CRLF drift)`,
  crlfFiles.length === 0,
  crlfFiles.length ? `CRLF in: ${crlfFiles.join(', ')}` : `${ownTextFiles.length} files checked`,
);

// 1d) estate-structure guards (repo-structure-standard P2): reports dir or
// declared exception, docs/README mandatory links, .env never tracked,
// no duplicate ADR ids, no U+FFFD in living docs.
ok('exists docs/reports/', fs.existsSync(path.join(root, 'docs/reports')));
ok('exists docs/reports/README.md (exception declared)', fs.existsSync(path.join(root, 'docs/reports/README.md')));
{
  const idx = fs.existsSync(path.join(root, 'docs/README.md')) ? fs.readFileSync(path.join(root, 'docs/README.md'), 'utf8') : '';
  for (const link of ['operations/backlog.md', 'operations/verification.md', 'SECURITY.md']) {
    ok(`docs/README links ${link}`, idx.includes(link));
  }
  const tracked = run('git', ['ls-files', '--error-unmatch', '.env'], { cwd: root });
  ok('.env not tracked by git', tracked.status !== 0);
  const adrFiles = fs.existsSync(path.join(root, 'docs/architecture'))
    ? fs.readdirSync(path.join(root, 'docs/architecture')).filter((f) => /^ADR-\d+/.test(f))
    : [];
  const adrIds = adrFiles.map((f) => f.match(/^ADR-\d+/)[0]);
  ok('no duplicate ADR ids', new Set(adrIds).size === adrIds.length, adrIds.join(', ') || '(none)');
  for (const rel of livingDocs) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) continue;
    ok(`no U+FFFD in ${rel}`, !fs.readFileSync(p, 'utf8').includes('\uFFFD'));
  }
}

// 1e) syntax gate, called explicitly (not only indirectly via its smoke test)
{
  const syntax = run(process.execPath, ['scripts/check-syntax.mjs'], { cwd: root });
  ok('npm run check equivalent (node --check)', syntax.status === 0, syntax.status === 0 ? String(syntax.stdout).trim() : `exit ${syntax.status}`);
  if (syntax.status !== 0 && syntax.stderr) console.log(String(syntax.stderr).trim().split(/\r?\n/).slice(-10).join('\n'));
}

// 2) unit tests
// NOTE(2026-12-13): pass explicit test files, not the bare directory.
// Node >=22 treats a directory argument as a module path (MODULE_NOT_FOUND
// reproduced on Node 24; CI matrix 22.x legs failed while 20.x passed).
// Explicit files work on every supported version.
const testsDir = path.join(root, 'tests');
const testFiles = fs.existsSync(testsDir)
  ? fs.readdirSync(testsDir)
      .filter((f) => /\.test\.(mjs|cjs|js)$/.test(f))
      .sort()
      .map((f) => path.join('tests', f))
  : [];
ok('test files discovered (non-empty)', testFiles.length > 0, `${testFiles.length} files`);
const test = run(process.execPath, ['--test', ...testFiles], { cwd: root });
ok(`node --test (${testFiles.length} files)`, test.status === 0, test.status === 0 ? 'pass' : `exit ${test.status}`);
if (test.status !== 0 && test.stderr) console.log(String(test.stderr).trim().split(/\r?\n/).slice(-15).join('\n'));
// Surface the runner summary (tests/pass/fail counts) so baseline drift is visible.
for (const line of String(test.stdout || '').split(/\r?\n/)) {
  if (/(tests|pass|fail|skipped|cancelled)\s+\d+/.test(line)) console.log(`  ${line.trim()}`);
}

// 3) CLI help smoke
const help = run(process.execPath, ['src/cli/bridge.js', '--help'], { cwd: root });
ok('cli --help', help.status === 0 && String(help.stdout).includes('ai-agent-bridge'));

// 4) init smoke in temp dir
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-verify-'));
const init = run(process.execPath, [path.join(root, 'src/cli/bridge.js'), 'init'], { cwd: tmp });
const policyExists = fs.existsSync(path.join(tmp, '.bridge-policy.json'));
ok('cli init creates policy (temp dir)', init.status === 0 && policyExists);
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}

if (failed) {
  console.log(`\nFAILED: ${failed} check(s)`);
  process.exit(1);
}
console.log('\nALL OK');
