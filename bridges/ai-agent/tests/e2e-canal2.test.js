import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { createReceiver, handleTaskPayload } from '../scripts/receive-gpt-task.mjs';
import { emitReturn } from '../scripts/return-result.mjs';
import { OrcaRunner } from '../src/runners/orcaRunner.js';
import { FileStore } from '../src/store/store.js';
import { createPolicy } from '../src/policy/policy.js';
import { TaskService } from '../src/services/taskService.js';
import { MockRunner } from '../src/runners/mockRunner.js';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'aab-e2e-'));
}

const SECRET = 'e2e-test-secret';
const AUTH = { decision: 'approved', authorized_by: 'ceo', authorized_at: new Date().toISOString() };

function signedHeaders(body, { timestamp = Math.floor(Date.now() / 1000), deliveryId = 'delivery-e2e-1', secret = SECRET } = {}) {
  const sig = createHmac('sha256', secret).update(`${timestamp}.${deliveryId}.${body}`).digest('hex');
  return {
    'Content-Type': 'application/json',
    'X-Bridge-Timestamp': String(timestamp),
    'X-Bridge-Delivery-Id': deliveryId,
    'X-Bridge-Signature': `sha256=${sig}`,
  };
}

function makeService(dir) {
  const store = new FileStore(path.join(dir, 'data'));
  const service = new TaskService({
    store,
    policy: createPolicy({ allowedDirs: [dir], executors: ['opencode', 'mock', 'orca'] }),
    runners: { mock: new MockRunner() },
  });
  return { store, service };
}

function taskPayload(dir, overrides = {}) {
  return {
    id: 'task-e2e-1',
    project_id: 'proj-e2e',
    workspace_dir: dir,
    operation: 'inspect',
    prompt: 'e2e task',
    executor: 'mock',
    authorization: AUTH,
    destination: 'ORCA_LOCAL',
    idempotency_key: 'idem-e2e-1',
    ...overrides,
  };
}

test('E2E canal 2: receiver accepts signed task, rejects tampered, replays idempotently, returns envelope', async () => {
  const dir = tmpDir();
  const { store, service } = makeService(dir);
  const server = createReceiver({ service, secret: SECRET });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/tasks`;
  try {
    const payload = JSON.stringify({ task: taskPayload(dir) });

    // 1) valid signed task -> 202 AUTHORIZED
    const res1 = await fetch(url, { method: 'POST', headers: signedHeaders(payload), body: payload });
    assert.equal(res1.status, 202);
    const body1 = await res1.json();
    assert.equal(body1.ok, true);
    assert.equal(body1.task_id, 'task-e2e-1');
    assert.equal(body1.state, 'AUTHORIZED');

    // 2) same idempotency key -> 200 idempotent, no new task
    const res2 = await fetch(url, {
      method: 'POST',
      headers: signedHeaders(payload, { deliveryId: 'delivery-e2e-2' }),
      body: payload,
    });
    assert.equal(res2.status, 200);
    const body2 = await res2.json();
    assert.equal(body2.idempotent, true);
    assert.equal(body2.task_id, 'task-e2e-1');

    // 3) tampered body -> 401, nothing new persisted
    const tampered = JSON.stringify({ task: taskPayload(dir, { id: 'task-e2e-bad', idempotency_key: 'idem-bad' }) });
    const res3 = await fetch(url, { method: 'POST', headers: signedHeaders(payload), body: tampered });
    assert.equal(res3.status, 401);
    assert.equal(store.listTasks().length, 1);

    // 4) execute -> return envelope with correlation + channel event
    const task = store.getTask('task-e2e-1');
    const controller = new AbortController();
    await service.execute('task-e2e-1', { signal: controller.signal });
    const dataDir = path.join(dir, 'data');
    const envelope = await emitReturn({ dataDir, taskId: 'task-e2e-1', env: {} });
    assert.equal(envelope.status, 'SUCCEEDED');
    assert.equal(envelope.task_id, 'task-e2e-1');
    assert.equal(envelope.correlation_id, task.id || 'task-e2e-1');
    const events = fs.readFileSync(path.join(dataDir, 'channel-events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(events.at(-1).event, 'return.emitted');
    assert.equal(events.at(-1).channel, 'orca_local');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('E2E canal 2: return callback is signed and delivered to BRIDGE_RETURN_URL', async () => {
  const dir = tmpDir();
  const { store, service } = makeService(dir);
  handleTaskPayload({ service, payload: { task: taskPayload(dir, { id: 'task-e2e-cb', idempotency_key: 'idem-cb' }) } });
  await service.execute('task-e2e-cb', { signal: new AbortController().signal });

  const received = [];
  const fetchImpl = async (url, init) => {
    received.push({ url, init });
    return { ok: true, status: 202 };
  };
  const dataDir = path.join(dir, 'data');
  const envelope = await emitReturn({
    dataDir,
    taskId: 'task-e2e-cb',
    fetchImpl,
    env: { BRIDGE_RETURN_URL: 'https://gpt.example.test/return', BRIDGE_RETURN_SECRET: 'return-secret' },
  });
  assert.equal(envelope.status, 'SUCCEEDED');
  assert.equal(received.length, 1);
  const { init } = received[0];
  assert.match(init.headers['X-Bridge-Signature'], /^sha256=[0-9a-f]{64}$/);
  const expected = createHmac('sha256', 'return-secret')
    .update(`${init.headers['X-Bridge-Timestamp']}.${init.headers['X-Bridge-Delivery-Id']}.${init.body}`)
    .digest('hex');
  assert.equal(init.headers['X-Bridge-Signature'], `sha256=${expected}`);
  assert.equal(store.getTask('task-e2e-cb').state, 'COMPLETED');
});

test('G2: OrcaRunner happy path runs worker-start/show/read/release with replay request id', async () => {
  const calls = [];
  const spawner = async (binary, args) => {
    calls.push({ binary, args });
    if (args[1] === 'worker-start') {
      assert.ok(args.includes('--retry-request'));
      assert.ok(args.includes('bridge:t-orca-ok'));
      return { exitCode: 0, stdout: JSON.stringify({ dispatch_id: 'disp-1' }), stderr: '' };
    }
    if (args[1] === 'worker-show') {
      return { exitCode: 0, stdout: JSON.stringify({ status: 'succeeded' }), stderr: '' };
    }
    if (args[1] === 'worker-read') {
      return { exitCode: 0, stdout: 'worker output', stderr: '' };
    }
    return { exitCode: 0, stdout: '', stderr: '' };
  };
  const runner = new OrcaRunner({ spawner });
  const ctx = {
    task: {
      id: 't-orca-ok',
      project_id: 'proj',
      workspace_dir: tmpDir(),
      operation: 'inspect',
      prompt: 'read only task',
      executor: 'orca',
      filesystem: { access: 'read' },
      limits: { timeout_ms: 5000 },
      correlation_id: 'corr-ok',
    },
    workspaceDir: tmpDir(),
    timeoutMs: 5000,
  };
  const res = await runner.run(ctx);
  assert.equal(res.status, 'succeeded');
  assert.equal(res.sessionId, 'disp-1');
  assert.equal(res.output, 'worker output');
  const cmds = calls.map((c) => c.args[1]);
  assert.deepEqual(cmds, ['worker-start', 'worker-show', 'worker-read', 'worker-release']);
});
