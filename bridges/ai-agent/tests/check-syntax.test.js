import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('npm syntax gate: node scripts/check-syntax.mjs passes over own JS files', () => {
  const res = spawnSync(process.execPath, ['scripts/check-syntax.mjs'], { cwd: root, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.match(res.stdout, /syntax OK \(\d+ files\)/);
});
