import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli', 'bridge.js');

function runCli(cwd, args, env = {}) {
  return new Promise((resolve) => {
    execFile(process.execPath, [CLI, ...args], {
      cwd,
      shell: false,
      windowsHide: true,
      env: { ...process.env, ...env },
    }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout, stderr });
    });
  });
}

function setupProject(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dataDir = path.join(dir, 'data');
  return { dir, dataDir, env: { BRIDGE_DATA_DIR: dataDir } };
}

function writeTask(dir, overrides = {}) {
  const task = {
    project_id: 'demo',
    workspace_dir: dir,
    operation: 'inspect',
    prompt: 'say hello from cli test',
    executor: 'mock',
    limits: { timeout_ms: 60000 },
    authorization: { decision: 'approved', authorized_by: 'cli-tester', authorized_at: '2026-12-11T00:00:00Z' },
    ...overrides,
  };
  const file = path.join(dir, 'task.json');
  fs.writeFileSync(file, JSON.stringify(task, null, 2), 'utf8');
  return file;
}

test('init writes a default policy scoped to cwd', async (t) => {
  const { dir, env } = setupProject(t);
  const res = await runCli(dir, ['init'], env);
  assert.equal(res.code, 0);
  const policy = JSON.parse(fs.readFileSync(path.join(dir, '.bridge-policy.json'), 'utf8'));
  assert.deepEqual(policy.allowedDirs, [dir]);
});

test('submit -> execute -> status/result/events roundtrip with mock executor', async (t) => {
  const { dir, env } = setupProject(t);
  const taskFile = writeTask(dir);

  const submitted = await runCli(dir, ['submit', taskFile], env);
  assert.equal(submitted.code, 0, submitted.stderr);
  const submittedJson = JSON.parse(submitted.stdout);
  assert.equal(submittedJson.state, 'AUTHORIZED');
  const taskId = submittedJson.task_id;
  assert.ok(taskId);

  const executed = await runCli(dir, ['execute', taskId], env);
  assert.equal(executed.code, 0, executed.stderr);
  const executedJson = JSON.parse(executed.stdout);
  assert.equal(executedJson.state, 'COMPLETED');
  assert.equal(executedJson.result_status, 'succeeded');

  const status = await runCli(dir, ['status', taskId], env);
  assert.equal(status.code, 0);
  assert.equal(JSON.parse(status.stdout).state, 'COMPLETED');

  const result = await runCli(dir, ['result', taskId], env);
  assert.equal(result.code, 0);
  assert.equal(JSON.parse(result.stdout).status, 'succeeded');

  const events = await runCli(dir, ['events', taskId], env);
  assert.equal(events.code, 0);
  assert.deepEqual(JSON.parse(events.stdout).map((e) => e.type), [
    'task.created', 'task.authorized', 'task.started', 'task.completed',
  ]);
});

test('submit outside the allowed directory exits 3 and persists REJECTED', async (t) => {
  const { dir, env } = setupProject(t);
  const outside = path.resolve('outside-the-project');
  const taskFile = writeTask(dir, { workspace_dir: outside });
  const submitted = await runCli(dir, ['submit', taskFile], env);
  assert.equal(submitted.code, 3);
  const submittedJson = JSON.parse(submitted.stdout);
  assert.equal(submittedJson.state, 'REJECTED');
  const status = await runCli(dir, ['status', submittedJson.task_id], env);
  assert.equal(JSON.parse(status.stdout).state, 'REJECTED');
});

test('usage errors exit 2 without executing anything', async (t) => {
  const { dir, env } = setupProject(t);
  assert.equal((await runCli(dir, ['execute'], env)).code, 2);
  assert.equal((await runCli(dir, ['bogus-command'], env)).code, 2);
  assert.equal((await runCli(dir, ['status', 'missing-task'], env)).code, 2);
});

test('reconcile with invalid --older-than-ms exits 2 instead of defaulting to 0', async (t) => {
  const { dir, env } = setupProject(t);
  assert.equal((await runCli(dir, ['reconcile', '--older-than-ms', 'abc'], env)).code, 2);
  assert.equal((await runCli(dir, ['reconcile', '--older-than-ms', '-5'], env)).code, 2);
  assert.equal((await runCli(dir, ['reconcile', '--older-than-ms'], env)).code, 2);
  assert.equal((await runCli(dir, ['reconcile', '--older-than-ms', '1000'], env)).code, 0);
});

test('cancel --reason persists the reason in the terminal result', async (t) => {
  const { dir, env } = setupProject(t);
  const submitted = await runCli(dir, ['submit', writeTask(dir)], env);
  assert.equal(submitted.code, 0, submitted.stderr);
  const { task_id } = JSON.parse(submitted.stdout);
  const cancelled = await runCli(dir, ['cancel', task_id, '--reason', 'operator-request'], env);
  assert.equal(cancelled.code, 0, cancelled.stderr);
  assert.equal(JSON.parse(cancelled.stdout).state, 'CANCELLED');
  const result = await runCli(dir, ['result', task_id], env);
  assert.match(JSON.parse(result.stdout).error, /operator-request/);
  assert.equal((await runCli(dir, ['cancel', task_id, '--reason'], env)).code, 2);
});
