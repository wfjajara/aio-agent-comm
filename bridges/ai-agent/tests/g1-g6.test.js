import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTask, validateTask } from '../src/contracts/task.js';
import { createReturnEnvelope, stateToReturnState, RETURN_STATES } from '../src/contracts/returnContract.js';
import { verifySignature, handleTaskPayload } from '../scripts/receive-gpt-task.mjs';
import { appendChannelEvent } from '../scripts/return-result.mjs';
import { OrcaRunner } from '../src/runners/orcaRunner.js';
import { FileStore } from '../src/store/store.js';
import { createPolicy } from '../src/policy/policy.js';
import { TaskService } from '../src/services/taskService.js';
import { MockRunner } from '../src/runners/mockRunner.js';
import { createHmac } from 'node:crypto';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'aab-g1-'));
}

const AUTH = { decision: 'approved', authorized_by: 'ceo', authorized_at: new Date().toISOString() };

test('G1: createTask accepts routing fields and validates destination', () => {
  const task = createTask({
    id: 'task-g1-1',
    project_id: 'proj',
    workspace_dir: tmpDir(),
    operation: 'inspect',
    prompt: 'hello',
    executor: 'mock',
    authorization: AUTH,
    correlation_id: 'corr-1',
    destination: 'ORCA_LOCAL',
    scope: 'read-only',
    approval_ref: 'approval-1',
    idempotency_key: 'idem-1',
  });
  assert.equal(task.correlation_id, 'corr-1');
  assert.equal(task.destination, 'ORCA_LOCAL');
  assert.equal(task.idempotency_key, 'idem-1');
  assert.equal(validateTask(task).ok, true);
  const bad = { ...task, destination: 'OPENBOT' };
  assert.equal(validateTask(bad).ok, true);
  assert.equal(validateTask({ ...task, destination: 'BOGUS' }).ok, false);
});

test('G3: return contract maps states and builds envelope', () => {
  assert.deepEqual(RETURN_STATES, ['RECEIVED', 'CLAIMED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'UNKNOWN', 'VERIFIED']);
  assert.equal(stateToReturnState('CREATED'), 'RECEIVED');
  assert.equal(stateToReturnState('COMPLETED'), 'SUCCEEDED');
  assert.equal(stateToReturnState('TIMEOUT'), 'UNKNOWN');
  const env = createReturnEnvelope({
    task: { id: 't1', state: 'COMPLETED', correlation_id: 'c1', destination: 'ORCA_LOCAL', idempotency_key: 'k1' },
    result: { status: 'succeeded', exit_code: 0, output: 'ok', started_at: 'a', finished_at: 'b' },
    at: '2026-12-16T00:00:00.000Z',
  });
  assert.equal(env.status, 'SUCCEEDED');
  assert.equal(env.correlation_id, 'c1');
  assert.equal(env.result.output, 'ok');
});

test('G2: verifySignature accepts valid HMAC and rejects tamper/timestamp', () => {
  const body = JSON.stringify({ a: 1 });
  const ts = '1700000000';
  const id = 'delivery-1';
  const secret = 'test-secret';
  const sig = createHmac('sha256', secret).update(`${ts}.${id}.${body}`).digest('hex');
  assert.equal(verifySignature({ secret, timestamp: ts, deliveryId: id, body, signature: `sha256=${sig}`, nowSec: 1700000000 }).ok, true);
  assert.equal(verifySignature({ secret, timestamp: ts, deliveryId: id, body: body + ' ', signature: `sha256=${sig}`, nowSec: 1700000000 }).ok, false);
  assert.equal(verifySignature({ secret, timestamp: ts, deliveryId: id, body, signature: `sha256=${sig}`, nowSec: 1700009999 }).ok, false);
});

test('G2: handleTaskPayload submits ORCA_LOCAL and is idempotent by key', () => {
  const dir = tmpDir();
  const store = new FileStore(path.join(dir, 'data'));
  const service = new TaskService({ store, policy: createPolicy({ allowedDirs: [dir] }), runners: { mock: new MockRunner() } });
  const payload = {
    task: {
      id: 'task-recv-1',
      project_id: 'proj',
      workspace_dir: dir,
      operation: 'inspect',
      prompt: 'hello',
      executor: 'mock',
      authorization: AUTH,
      destination: 'ORCA_LOCAL',
      idempotency_key: 'idem-recv-1',
    },
  };
  const first = handleTaskPayload({ service, payload });
  assert.equal(first.httpStatus, 202);
  assert.equal(first.body.state, 'AUTHORIZED');
  const second = handleTaskPayload({ service, payload });
  assert.equal(second.httpStatus, 200);
  assert.equal(second.body.idempotent, true);
  assert.equal(second.body.task_id, first.body.task_id);
  const wrong = handleTaskPayload({ service, payload: { task: { ...payload.task, destination: 'OPENBOT', idempotency_key: 'x' } } });
  assert.equal(wrong.httpStatus, 422);
});

test('G2: OrcaRunner refuses read_write/edit (v1 read-only)', async () => {
  const runner = new OrcaRunner({ spawner: async () => ({ exitCode: 0, stdout: '{}', stderr: '' }) });
  const ctx = {
    task: {
      id: 't-orca-1',
      operation: 'edit',
      filesystem: { access: 'read_write' },
      limits: { timeout_ms: 1000 },
      prompt: 'x',
      workspace_dir: tmpDir(),
    },
    workspaceDir: tmpDir(),
    timeoutMs: 1000,
  };
  const res = await runner.run(ctx);
  assert.equal(res.status, 'failed');
  assert.match(res.error, /read-only/);
});

test('G6: channel event append writes orca_local JSONL', () => {
  const dir = tmpDir();
  const ev = appendChannelEvent(dir, { event: 'test.event', task_id: 't1', correlation_id: 'c1', state: 'RECEIVED' });
  assert.equal(ev.channel, 'orca_local');
  const lines = fs.readFileSync(path.join(dir, 'channel-events.jsonl'), 'utf8').trim().split('\n');
  assert.equal(JSON.parse(lines[0]).event, 'test.event');
});
