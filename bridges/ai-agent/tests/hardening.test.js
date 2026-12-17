import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FileStore } from '../src/store/store.js';
import { createTask } from '../src/contracts/task.js';
import { createPolicy, evaluateTask } from '../src/policy/policy.js';
import { TaskService } from '../src/services/taskService.js';
import { MockRunner } from '../src/runners/mockRunner.js';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-hardening-'));
}

function baseTask(overrides = {}) {
  return {
    project_id: 'p',
    workspace_dir: process.cwd(),
    operation: 'inspect',
    prompt: 'hello',
    executor: 'mock',
    limits: { timeout_ms: 1000 },
    authorization: { decision: 'approved', authorized_by: 'tester', authorized_at: new Date().toISOString() },
    ...overrides,
  };
}

test('store lock serializes same-task writes (no tmp residue, last write wins)', () => {
  const dir = tmpDir();
  const store = new FileStore(dir);
  const task = createTask(baseTask());
  store.saveTask(task);
  for (let i = 0; i < 20; i++) {
    store.saveTask({ ...task, updated_at: new Date(Date.now() + i).toISOString(), note: i });
  }
  const loaded = store.getTask(task.id);
  assert.equal(loaded.id, task.id);
  assert.equal(loaded.note, 19);
  const locks = fs.existsSync(path.join(dir, '.locks')) ? fs.readdirSync(path.join(dir, '.locks')) : [];
  assert.deepEqual(locks, []);
});

test('reconcile marks orphaned RUNNING tasks as UNKNOWN with event/result', () => {
  const dir = tmpDir();
  const store = new FileStore(dir);
  const service = new TaskService({ store, policy: createPolicy({ allowedDirs: [process.cwd()] }), runners: { mock: new MockRunner() } });

  const { task } = service.submit(baseTask());
  // force into RUNNING (simulate dead process mid-run)
  const running = { ...task, state: 'RUNNING', updated_at: new Date().toISOString() };
  store.saveTask(running);

  const out = service.reconcile();
  assert.equal(out.reconciled.length, 1);
  const after = store.getTask(task.id);
  assert.equal(after.state, 'UNKNOWN');
  const result = store.getResult(task.id);
  assert.equal(result.status, 'unknown');
  assert.match(result.error, /reconciled/);
  const events = store.listEvents(task.id);
  assert.ok(events.some((e) => e.type === 'task.reconciled'));
  assert.ok(events.some((e) => e.type === 'task.unknown'));
});

test('reconcile skips recent RUNNING tasks when olderThanMs is set', () => {
  const dir = tmpDir();
  const store = new FileStore(dir);
  const service = new TaskService({ store, policy: createPolicy({ allowedDirs: [process.cwd()] }), runners: { mock: new MockRunner() } });
  const { task } = service.submit(baseTask());
  store.saveTask({ ...task, state: 'RUNNING', updated_at: new Date().toISOString() });
  const out = service.reconcile({ olderThanMs: 60_000 });
  assert.equal(out.reconciled.length, 0);
  assert.equal(store.getTask(task.id).state, 'RUNNING');
});

test('reconcile honors injected now for age (not wall clock)', () => {
  const dir = tmpDir();
  const store = new FileStore(dir);
  const service = new TaskService({ store, policy: createPolicy({ allowedDirs: [process.cwd()] }), runners: { mock: new MockRunner() } });
  const { task } = service.submit(baseTask());
  const t0 = new Date('2026-12-13T00:00:00Z');
  store.saveTask({ ...task, state: 'RUNNING', updated_at: t0.toISOString() });
  // 30s after update with 60s threshold: skip, even though wall clock is far later
  const out = service.reconcile({ olderThanMs: 60_000, now: new Date(t0.getTime() + 30_000) });
  assert.equal(out.reconciled.length, 0);
  assert.equal(store.getTask(task.id).state, 'RUNNING');
});

test('reconcile skips RUNNING tasks with unparseable updated_at instead of guessing age', () => {
  const dir = tmpDir();
  const store = new FileStore(dir);
  const service = new TaskService({ store, policy: createPolicy({ allowedDirs: [process.cwd()] }), runners: { mock: new MockRunner() } });
  const { task } = service.submit(baseTask());
  store.saveTask({ ...task, state: 'RUNNING', updated_at: 'not-a-date', created_at: 'also-not-a-date' });
  const out = service.reconcile();
  assert.equal(out.reconciled.length, 0);
  assert.equal(store.getTask(task.id).state, 'RUNNING');
});

test('auth expiry: expired authorization is denied when maxAuthAgeMs is set', () => {
  const policy = createPolicy({ allowedDirs: [process.cwd()], maxAuthAgeMs: 1000 });
  const task = createTask(baseTask({ authorization: { decision: 'approved', authorized_by: 'tester', authorized_at: new Date(Date.now() - 10_000).toISOString() } }));
  const verdict = evaluateTask(task, policy);
  assert.equal(verdict.allowed, false);
  assert.ok(verdict.reasons.some((r) => r.includes('expired')));
});

test('auth expiry: fresh authorization passes when maxAuthAgeMs is set', () => {
  const policy = createPolicy({ allowedDirs: [process.cwd()], maxAuthAgeMs: 60_000 });
  const task = createTask(baseTask({ authorization: { decision: 'approved', authorized_by: 'tester', authorized_at: new Date().toISOString() } }));
  const verdict = evaluateTask(task, policy);
  assert.equal(verdict.allowed, true);
});

test('auth expiry: no maxAuthAgeMs keeps backward compat (no expiry enforcement)', () => {
  const policy = createPolicy({ allowedDirs: [process.cwd()] });
  const task = createTask(baseTask({ authorization: { decision: 'approved', authorized_by: 'tester', authorized_at: new Date(Date.now() - 999_999_999).toISOString() } }));
  const verdict = evaluateTask(task, policy);
  assert.equal(verdict.allowed, true);
});
