import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  buildGptResult,
  exportGptResult,
  mapReturnStatus,
  renderGptResultMarkdown,
  resolveSpecReference,
} from '../src/adapters/gptOpenbotBridge.js';
import { createReturnEnvelope } from '../src/contracts/returnContract.js';

function tmpDir(prefix = 'aab-gpt-adapter-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

const SPEC_PATH = 'agents/specs/demo-orca-2026-12-16.json';
const SPEC_SHA = 'abcdef1234567890abcdef1234567890abcdef12';

function baseTask(overrides = {}) {
  return {
    id: 'task-canal2-1',
    project_id: 'proj',
    workspace_dir: tmpDir(),
    operation: 'inspect',
    prompt: 'demo',
    executor: 'mock',
    state: 'COMPLETED',
    created_at: '2026-12-16T10:00:00.000Z',
    updated_at: '2026-12-16T10:01:00.000Z',
    correlation_id: 'corr-1',
    destination: 'ORCA_LOCAL',
    idempotency_key: 'idem-1',
    source_spec: { spec_path: SPEC_PATH, spec_sha: SPEC_SHA, spec_id: 'demo-orca-2026-12-16' },
    ...overrides,
  };
}

function baseResult(overrides = {}) {
  return {
    result_version: '1.0',
    task_id: 'task-canal2-1',
    executor: 'mock',
    status: 'succeeded',
    output: 'ok: done',
    error: null,
    exit_code: 0,
    session_id: 'sess-1',
    started_at: '2026-12-16T10:00:01.000Z',
    finished_at: '2026-12-16T10:00:59.000Z',
    ...overrides,
  };
}

// Minimal fixture of the gpt-openbot-bridge single-writer helper contract
// (dry-run/duplicate exit 3/append row). Keeps this repo self-contained; the
// real helper parity is exercised by the bridge repo gate.
const APPEND_STATUS_STUB = `import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const args = process.argv.slice(2);
const val = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const specPath = val('--spec-path');
const status = val('--status');
const files = val('--files');
const specSha = val('--spec-sha') || '';
const finishedAt = val('--finished-at') || '';
const sha8 = specSha.slice(0, 8);
const statusFile = path.join(root, 'results', 'STATUS.md');
const text = fs.readFileSync(statusFile, 'utf8').replace(/\\0/g, '');
const pairRe = new RegExp(specPath.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&') + '\\\\s*[,|]\\\\s*' + sha8 + '(?![0-9a-f])');
if (pairRe.test(text)) { console.error('duplicate pair'); process.exit(3); }
if (args.includes('--dry-run')) { console.log('dry-run ok'); process.exit(0); }
const row = '| ' + path.basename(specPath, '.json') + ' | ' + specPath + ' | ' + sha8 + ' | ' + status + ' | ' + files + ' | ' + finishedAt + ' |';
fs.appendFileSync(statusFile, row + '\\n', 'utf8');
console.log('APPEND_STATUS ok');
`;

function makeBridgeRepo() {
  const dir = tmpDir('aab-bridge-fixture-');
  fs.mkdirSync(path.join(dir, 'agents', 'specs'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'results'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'agents', 'specs', 'demo-orca-2026-12-16.json'), '{"id":"demo-orca-2026-12-16"}\n', 'utf8');
  fs.writeFileSync(
    path.join(dir, 'results', 'STATUS.md'),
    '| spec_id | spec_path | spec_sha8 | status | files | finished_at |\n| --- | --- | --- | --- | --- | --- |\n',
    'utf8',
  );
  fs.writeFileSync(path.join(dir, 'scripts', 'append-status.mjs'), APPEND_STATUS_STUB, 'utf8');
  const git = (args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  git(['init', '-b', 'main']);
  git(['config', 'user.name', 'Adapter Test']);
  git(['config', 'user.email', 'adapter-test@example.invalid']);
  git(['add', '.']);
  git(['commit', '-m', 'fixture']);
  return dir;
}

test('adapter: resolveSpecReference requires explicit source_spec', () => {
  assert.deepEqual(resolveSpecReference({ task: baseTask() }), {
    specPath: SPEC_PATH,
    specSha: SPEC_SHA,
    specId: 'demo-orca-2026-12-16',
  });
  assert.throws(() => resolveSpecReference({ task: baseTask({ source_spec: null }) }), /source_spec\.spec_path/);
  assert.throws(() => resolveSpecReference({ task: baseTask({ source_spec: { spec_path: 'outside.json' } }) }), /agents\/specs/);
});

test('adapter: maps terminal return states and rejects non-terminal states', () => {
  const task = baseTask();
  assert.equal(mapReturnStatus({ task, result: baseResult(), envelope: { status: 'SUCCEEDED' } }), 'done');
  assert.equal(mapReturnStatus({ task: { ...task, state: 'REJECTED' }, result: baseResult(), envelope: { status: 'FAILED' } }), 'rejected_needs_approval');
  assert.equal(mapReturnStatus({ task: { ...task, state: 'FAILED' }, result: baseResult({ status: 'failed' }), envelope: { status: 'FAILED' } }), 'failed');
  assert.equal(mapReturnStatus({ task: { ...task, state: 'TIMEOUT' }, result: baseResult({ status: 'timeout' }), envelope: { status: 'UNKNOWN' } }), 'failed');
  assert.throws(() => mapReturnStatus({ task, result: baseResult(), envelope: { status: 'RUNNING' } }), /non-terminal/);
});

test('adapter: builds result@1 JSON and Markdown with redaction', () => {
  const task = baseTask();
  const result = baseResult({ output: 'token ghp_abcdefghijklmnopqrstuvwxyz0123456789 leaked\nsegunda linha' });
  const envelope = createReturnEnvelope({ task, result, at: '2026-12-16T10:01:00.000Z' });
  const { payload, jsonFile, mdFile, sha8 } = buildGptResult({ task, result, envelope });
  assert.equal(sha8, 'abcdef12');
  assert.equal(jsonFile, 'results/demo-orca-2026-12-16-abcdef12.json');
  assert.equal(mdFile, 'results/demo-orca-2026-12-16-abcdef12.md');
  assert.equal(payload.schema, 'gpt-openbot-bridge/result@1');
  assert.equal(payload.status, 'done');
  assert.equal(payload.spec_path, SPEC_PATH);
  assert.equal(payload.spec_sha, SPEC_SHA);
  assert.equal(payload.delivery_id, 'canal2-idem-1');
  assert.ok(payload.summary.length <= 500);
  assert.doesNotMatch(JSON.stringify(payload), /ghp_[A-Za-z0-9]{20,}/);
  assert.deepEqual(payload.artifacts, [mdFile]);
  assert.equal(payload.evidence.return_status, 'SUCCEEDED');
  assert.equal(payload.evidence.channel, 'orca_local');
  const md = renderGptResultMarkdown({ payload, task, result });
  for (const heading of ['## Resultado', '## Resumo', '## Evidencias', '## Pendencias']) {
    assert.ok(md.includes(heading), `markdown must include ${heading}`);
  }
  assert.doesNotMatch(md, /ghp_[A-Za-z0-9]{20,}/);
});

test('adapter: exports pair + STATUS row via helper and is idempotent', () => {
  const repo = makeBridgeRepo();
  const task = baseTask();
  const result = baseResult();
  const envelope = createReturnEnvelope({ task, result, at: '2026-12-16T10:01:00.000Z' });
  const first = exportGptResult({ bridgeRepoDir: repo, task, result, envelope });
  assert.equal(first.alreadyExported, false);
  assert.equal(first.payload.status, 'done');
  const json = JSON.parse(fs.readFileSync(path.join(repo, first.jsonFile), 'utf8'));
  assert.equal(json.spec_id, 'demo-orca-2026-12-16');
  assert.ok(fs.existsSync(path.join(repo, first.mdFile)));
  const status = fs.readFileSync(path.join(repo, 'results', 'STATUS.md'), 'utf8');
  assert.match(status, /demo-orca-2026-12-16\.json/);
  assert.match(status, /\| done \| results\/demo-orca-2026-12-16-abcdef12\.json,results\/demo-orca-2026-12-16-abcdef12\.md \|/);
  // Second export: idempotent no-op, files not rewritten, row not duplicated.
  const before = fs.readFileSync(path.join(repo, first.jsonFile), 'utf8');
  const second = exportGptResult({ bridgeRepoDir: repo, task, result, envelope });
  assert.equal(second.alreadyExported, true);
  assert.equal(fs.readFileSync(path.join(repo, first.jsonFile), 'utf8'), before);
  assert.equal(fs.readFileSync(path.join(repo, 'results', 'STATUS.md'), 'utf8').split('demo-orca-2026-12-16.json').length - 1, 1);
});

test('adapter: failed and rejected tasks export with mapped status', () => {
  const repo = makeBridgeRepo();
  const failedTask = baseTask({ id: 'task-fail', state: 'FAILED' });
  const failedResult = baseResult({ task_id: 'task-fail', status: 'failed', error: 'boom' });
  const failedEnv = createReturnEnvelope({ task: failedTask, result: failedResult });
  const failed = exportGptResult({ bridgeRepoDir: repo, task: failedTask, result: failedResult, envelope: failedEnv });
  assert.equal(failed.payload.status, 'failed');
  assert.match(failed.payload.summary, /boom/);
  assert.equal(failed.jsonFile, 'results/demo-orca-2026-12-16-abcdef12.json');
});

test('adapter: policy-rejected task without persisted result exports rejected_needs_approval', () => {
  const repo = makeBridgeRepo();
  const rejectedTask = baseTask({ id: 'task-rej', state: 'REJECTED' });
  const rejectedEnv = createReturnEnvelope({ task: rejectedTask, result: null });
  assert.equal(rejectedEnv.status, 'FAILED');
  const rejected = exportGptResult({ bridgeRepoDir: repo, task: rejectedTask, result: null, envelope: rejectedEnv });
  assert.equal(rejected.payload.status, 'rejected_needs_approval');
  assert.equal(rejected.alreadyExported, false);
});
