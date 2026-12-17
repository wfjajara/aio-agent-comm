#!/usr/bin/env node
// Zero-dependency syntax gate: `node --check` over every own JS file
// (src/, tests/, scripts/). The test suite already parses every module it
// imports, but this gate is standalone (`npm run check`), covers files no
// test imports, and gives a fast fail signal without running the suite.
// Type checking via `tsc --checkJs` was evaluated and deferred: it would add
// a typescript devDependency to a deliberately zero-dep project (see
// docs/operations/backlog.md, 2026-12-13).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const ownDirs = ['src', 'tests', 'scripts'];
const files = [];

function walk(relDir) {
  const base = path.join(root, relDir);
  if (!fs.existsSync(base)) return;
  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    const rel = `${relDir}/${entry.name}`;
    if (entry.isDirectory()) walk(rel);
    else if (entry.isFile() && /\.(js|mjs|cjs)$/.test(entry.name)) files.push(rel);
  }
}
for (const dir of ownDirs) walk(dir);
files.sort();

let failed = 0;
for (const rel of files) {
  const res = spawnSync(process.execPath, ['--check', path.join(root, rel)], { encoding: 'utf8' });
  if (res.status !== 0) {
    failed++;
    console.log(`FAIL ${rel}`);
    const detail = String(res.stderr || res.stdout || '').trim().split(/\r?\n/).slice(0, 5).join('\n');
    if (detail) console.log(detail);
  }
}

if (files.length === 0) {
  console.log('\nFAILED: no JS files found (vacuous pass refused)');
  process.exit(1);
}
if (failed) {
  console.log(`\nFAILED: ${failed}/${files.length} file(s) with syntax errors`);
  process.exit(1);
}
console.log(`syntax OK (${files.length} files)`);
