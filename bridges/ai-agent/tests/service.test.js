import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { FileStore } from '../src/store/store.js';
import { createPolicy } from '../src/policy/policy.js';
import { MockRunner } from '../src/runners/mockRunner.js';
import { TaskService, ValidationError, TaskNotFoundError, InvalidStateError } from '../src/services/taskService.js';

function setup(t, { behavior = 'success', runners, policyOverrides = {} } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-svc-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ws = path.join(root, 'ws');
  fs.mkdirSync(ws, { recursive: true });
  const store = new FileStore(path.join(root, 'data'));
  const policy = createPolicy({ allowedDirs: [root], executors: ['mock', 'opencode'], ...policyOverrides });
  const mock = new MockRunner({ behavior });
  const service = new TaskService({ store, policy, runners: runners || { mock } });
  const baseInput = {
    project_id: 'demo',
    workspace_dir: ws,
    operation: 'inspect',
    prompt: 'say hello',
    executor: 'mock',
    limits: { timeout_ms: 60000 },
    authorization: { decision: 'approved', authorized_by: 'tester', authorized_at: '2026-12-11T00:00:00Z' },
  };
  return { root, ws, store, service, mock, baseInput };
}

test('invalid contract is rejected before persistence', (t) => {
  const { service, baseInput } = setup(t);
  assert.throws(() => service.submit({ ...baseInput, authorization: null }), ValidationError);
  assert.equal(service.listTasks().length, 0);
});

test('policy-denied task persists as REJECTED and never calls the runner', (t) => {
  const { service, mock, baseInput, root } = setup(t);
  const { task, verdict } = service.submit({ ...baseInput, workspace_dir: path.resolve('outside') });
  assert.equal(verdict.allowed, false);
  assert.equal(task.state, 'REJECTED');
  assert.equal(mock.calls.length, 0);
  assert.deepEqual(service.listEvents(task.id).map((e) => e.type), ['task.created', 'task.rejected']);
  assert.equal(service.getTask(task.id).state, 'REJECTED');
  void root;
});

test('happy path: authorized -> running -> completed, result and session persisted', async (t) => {
  const { service, mock, baseInput, store } = setup(t);
  const { task } = service.submit(baseInput);
  const { task: done, result } = await service.execute(task.id);
  assert.equal(done.state, 'COMPLETED');
  assert.equal(result.status, 'succeeded');
  assert.equal(mock.calls.length, 1);
  assert.equal(service.getResult(task.id).status, 'succeeded');
  assert.equal(store.getSession(task.id).session_id, `mock-session-${task.id}`);
  assert.deepEqual(
    service.listEvents(task.id).map((e) => e.type),
    ['task.created', 'task.authorized', 'task.started', 'task.completed'],
  );
});

test('executing a non-authorized task is an InvalidStateError', async (t) => {
  const { service, baseInput } = setup(t);
  const { task } = service.submit({ ...baseInput, workspace_dir: path.resolve('outside') });
  await assert.rejects(service.execute(task.id), InvalidStateError);
});

test('mock failure terminates FAILED with exactly one runner call (no retry)', async (t) => {
  const { service, mock, baseInput } = setup(t, { behavior: 'fail' });
  const { task } = service.submit(baseInput);
  const { task: done, result } = await service.execute(task.id);
  assert.equal(done.state, 'FAILED');
  assert.equal(result.status, 'failed');
  assert.equal(mock.calls.length, 1);
});

test('hanging runner hits the task timeout and lands in TIMEOUT', async (t) => {
  const { service, mock, baseInput } = setup(t, { behavior: 'hang' });
  const { task } = service.submit({ ...baseInput, limits: { timeout_ms: 50 } });
  const { task: done, result } = await service.execute(task.id);
  assert.equal(done.state, 'TIMEOUT');
  assert.equal(result.status, 'timeout');
  assert.equal(mock.calls.length, 1);
});

test('unknown runner outcome lands in UNKNOWN without retry', async (t) => {
  const { service, mock, baseInput } = setup(t, { behavior: 'unknown' });
  const { task } = service.submit(baseInput);
  const { task: done, result } = await service.execute(task.id);
  assert.equal(done.state, 'UNKNOWN');
  assert.equal(result.status, 'unknown');
  assert.equal(mock.calls.length, 1);
});

test('unregistered executor fails terminally without throwing', async (t) => {
  const { service, baseInput } = setup(t);
  const { task } = service.submit({ ...baseInput, executor: 'opencode' });
  const { task: done, result } = await service.execute(task.id);
  assert.equal(done.state, 'FAILED');
  assert.match(result.error, /executor not registered/);
});

test('read_write without specific capability approval persists REJECTED and never calls the runner', async (t) => {
  const { service, mock, baseInput } = setup(t);
  const { task, verdict } = service.submit({
    ...baseInput,
    operation: 'edit',
    filesystem: { access: 'read_write' },
  });
  assert.equal(verdict.allowed, false);
  assert.equal(task.state, 'REJECTED');
  assert.match(verdict.reasons.join('; '), /approved_capabilities/);
  await assert.rejects(service.execute(task.id), InvalidStateError);
  assert.equal(mock.calls.length, 0);
});

test('legacy AUTHORIZED edit task without read_write capability is blocked at execution, runner never called', async (t) => {
  const { service, mock, baseInput, store } = setup(t);
  // Simulate a task persisted AUTHORIZED before filesystem capabilities
  // existed (no filesystem field => effective "read").
  const legacy = {
    contract_version: '1.0',
    id: 'legacy-edit-1',
    project_id: 'demo',
    workspace_dir: baseInput.workspace_dir,
    operation: 'edit',
    prompt: 'edit something',
    executor: 'mock',
    limits: { timeout_ms: 60000, max_output_bytes: 1048576 },
    authorization: { decision: 'approved', authorized_by: 'tester', authorized_at: '2026-12-11T00:00:00Z' },
    executor_options: {},
    state: 'AUTHORIZED',
    created_at: '2026-12-11T00:00:00Z',
  };
  store.saveTask(legacy);
  const { task: done, result } = await service.execute(legacy.id);
  assert.equal(done.state, 'FAILED');
  assert.match(result.error, /requires filesystem\.access "read_write"/);
  assert.equal(mock.calls.length, 0);
});

test('read_write with specific approval executes once through the mock runner', async (t) => {
  const { service, mock, baseInput } = setup(t);
  const { task } = service.submit({
    ...baseInput,
    operation: 'edit',
    filesystem: { access: 'read_write' },
    authorization: {
      decision: 'approved', authorized_by: 'tester', authorized_at: '2026-12-11T00:00:00Z',
      approved_capabilities: ['filesystem.read_write'],
    },
  });
  assert.equal(task.state, 'AUTHORIZED');
  const { task: done, result } = await service.execute(task.id);
  assert.equal(done.state, 'COMPLETED');
  assert.equal(result.status, 'succeeded');
  assert.equal(mock.calls.length, 1);
  assert.equal(mock.calls[0].filesystemAccess, 'read_write');
});

test('missing task raises TaskNotFoundError', async (t) => {
  const { service } = setup(t);
  assert.throws(() => service.getTask('no-such-task'), TaskNotFoundError);
  await assert.rejects(service.execute('no-such-task'), TaskNotFoundError);
});
