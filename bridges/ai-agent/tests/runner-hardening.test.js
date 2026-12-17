import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { defaultSpawner } from '../src/runners/opencodeRunner.js';
import { FileStore } from '../src/store/store.js';
import { createPolicy } from '../src/policy/policy.js';
import { TaskService } from '../src/services/taskService.js';

// Regression (2026-12-13 E2E): the real default spawner must not leave the
// child's stdin open. A non-interactive runner passes the prompt via argv;
// a child that reads stdin to EOF must see EOF immediately (stdio ignore),
// not hang until timeout.
test('defaultSpawner: child stdin is EOF-immediate (non-interactive)', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-spawn-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const script = path.join(root, 'fake-cli.mjs');
  fs.writeFileSync(script, `
    let data = '';
    process.stdin.on('data', (chunk) => { data += chunk; });
    process.stdin.on('end', () => {
      process.stdout.write(JSON.stringify({ stdin: data }));
    });
  `, 'utf8');
  const res = await defaultSpawner(process.execPath, [script], { cwd: root, timeoutMs: 15000 });
  assert.equal(res.timedOut, false);
  assert.equal(res.exitCode, 0);
  assert.deepEqual(JSON.parse(res.stdout), { stdin: '' });
});

// Regression (2026-12-13 E2E): a runner that RETURNS {status:'cancelled'}
// on abort (instead of throwing) is mapped to TIMEOUT by the service timer;
// the persisted error must say "timed out", not "cancelled by caller".
test('service: timeout-converted result carries a timeout error text', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-svctimeout-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ws = path.join(root, 'ws');
  fs.mkdirSync(ws, { recursive: true });
  const store = new FileStore(path.join(root, 'data'));
  const policy = createPolicy({ allowedDirs: [root], executors: ['mock'] });
  const abortReturningRunner = {
    async run(ctx) {
      if (!ctx.signal.aborted) {
        await new Promise((resolve) => ctx.signal.addEventListener('abort', resolve, { once: true }));
      }
      return { status: 'cancelled', output: '', error: 'cancelled by caller', exitCode: null, sessionId: null };
    },
  };
  const service = new TaskService({ store, policy, runners: { mock: abortReturningRunner } });
  const { task } = service.submit({
    project_id: 'demo',
    workspace_dir: ws,
    operation: 'inspect',
    prompt: 'slow prompt',
    executor: 'mock',
    limits: { timeout_ms: 50 },
    authorization: { decision: 'approved', authorized_by: 'tester', authorized_at: '2026-12-13T00:00:00Z' },
  });
  const { task: done, result } = await service.execute(task.id);
  assert.equal(done.state, 'TIMEOUT');
  assert.equal(result.status, 'timeout');
  assert.match(result.error, /timed out after 50ms/);
});
