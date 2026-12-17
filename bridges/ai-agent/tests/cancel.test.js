import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { FileStore } from '../src/store/store.js';
import { createPolicy } from '../src/policy/policy.js';
import { MockRunner } from '../src/runners/mockRunner.js';
import { canTransition } from '../src/contracts/stateMachine.js';
import { TaskService, TaskNotFoundError, InvalidStateError } from '../src/services/taskService.js';

function setup(t, { behavior = 'success' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-cancel-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ws = path.join(root, 'ws');
  fs.mkdirSync(ws, { recursive: true });
  const dataDir = path.join(root, 'data');
  const store = new FileStore(dataDir);
  const policy = createPolicy({ allowedDirs: [root], executors: ['mock', 'opencode'] });
  const mock = new MockRunner({ behavior });
  const service = new TaskService({ store, policy, runners: { mock } });
  const baseInput = {
    project_id: 'demo',
    workspace_dir: ws,
    operation: 'inspect',
    prompt: 'say hello',
    executor: 'mock',
    limits: { timeout_ms: 60000 },
    authorization: { decision: 'approved', authorized_by: 'tester', authorized_at: '2026-12-13T00:00:00Z' },
  };
  return { root, ws, dataDir, store, service, mock, policy, baseInput };
}

async function waitFor(cond, timeoutMs = 10000) {
  const started = Date.now();
  while (!cond()) {
    if (Date.now() - started > timeoutMs) throw new Error('waitFor timed out');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

test('state machine: CREATED/AUTHORIZED -> CANCELLED is legal', () => {
  assert.equal(canTransition('CREATED', 'CANCELLED'), true);
  assert.equal(canTransition('AUTHORIZED', 'CANCELLED'), true);
  assert.equal(canTransition('COMPLETED', 'CANCELLED'), false);
  assert.equal(canTransition('REJECTED', 'CANCELLED'), false);
});

test('cancel AUTHORIZED: terminal CANCELLED, result+event persisted, runner never called', async (t) => {
  const { service, mock, baseInput } = setup(t);
  const { task } = service.submit(baseInput);
  const out = service.cancel(task.id);
  assert.equal(out.scope, 'pre_execution');
  assert.equal(out.task.state, 'CANCELLED');
  assert.equal(mock.calls.length, 0);
  const result = service.getResult(task.id);
  assert.equal(result.status, 'cancelled');
  assert.equal(result.exit_code, null);
  assert.deepEqual(
    service.listEvents(task.id).map((e) => e.type),
    ['task.created', 'task.authorized', 'task.cancelled'],
  );
  const last = service.listEvents(task.id).at(-1);
  assert.equal(last.payload.phase, 'pre_execution');
  await assert.rejects(service.execute(task.id), InvalidStateError);
  assert.equal(mock.calls.length, 0);
});

test('cross-process cancel: a second service instance flags a RUNNING task; executor aborts via flag poll', async (t) => {
  const { service, mock, baseInput, root, dataDir, policy } = setup(t, { behavior: 'hang' });
  const { task } = service.submit(baseInput);
  const executing = service.execute(task.id);
  await waitFor(() => mock.calls.length === 1 && service.getTask(task.id).state === 'RUNNING');

  // A different process would build its own service over the same data dir:
  // its controllers map is empty, so only the persistent flag can reach us.
  const otherStore = new FileStore(dataDir);
  const other = new TaskService({ store: otherStore, policy, runners: { mock } });
  const out = other.cancel(task.id);
  assert.equal(out.scope, 'cross-process');
  assert.equal(out.cancel_requested, true);
  assert.equal(otherStore.hasCancelRequest(task.id), true);
  assert.equal(otherStore.getCancelRequest(task.id).task_id, task.id);

  const { task: done, result } = await executing;
  assert.equal(done.state, 'CANCELLED');
  assert.equal(result.status, 'cancelled');
  assert.match(result.error, /persistent flag/);
  assert.equal(mock.calls.length, 1);
  assert.equal(service.getTask(task.id).state, 'CANCELLED');
  assert.equal(service.listEvents(task.id).at(-1).type, 'task.cancelled');
  // Flag is retained as an audit record after the terminal state.
  assert.equal(fs.existsSync(path.join(root, 'data', 'cancel', `${task.id}.json`)), true);
});

test('same-process cancel during RUNNING aborts in-process', async (t) => {
  const { service, mock, baseInput } = setup(t, { behavior: 'hang' });
  const { task } = service.submit(baseInput);
  const executing = service.execute(task.id);
  await waitFor(() => mock.calls.length === 1 && service.getTask(task.id).state === 'RUNNING');
  const out = service.cancel(task.id);
  assert.equal(out.scope, 'in-process');
  const { task: done, result } = await executing;
  assert.equal(done.state, 'CANCELLED');
  assert.equal(result.status, 'cancelled');
  assert.equal(mock.calls.length, 1);
});

test('cancel of a terminal task is rejected; cancel of a missing task is not-found', async (t) => {
  const { service, baseInput } = setup(t);
  const { task } = service.submit(baseInput);
  await service.execute(task.id);
  assert.equal(service.getTask(task.id).state, 'COMPLETED');
  assert.throws(() => service.cancel(task.id), InvalidStateError);
  assert.throws(() => service.cancel('missing-task'), TaskNotFoundError);
});
