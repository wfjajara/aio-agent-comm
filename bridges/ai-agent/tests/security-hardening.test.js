import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { redactSecrets } from '../src/runners/runner.js';
import {
  OpenCodeRunner, buildChildEnv, buildBridgePermissions, evaluatePermission,
} from '../src/runners/opencodeRunner.js';
import { FileStore } from '../src/store/store.js';
import { createPolicy } from '../src/policy/policy.js';
import { TaskService } from '../src/services/taskService.js';
import { MockRunner } from '../src/runners/mockRunner.js';

test('redactSecrets masks JWT/AWS/Google/Slack/private-key/assignment/URL-password shapes', () => {
  const cases = [
    ['jwt', 'tok eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c end'],
    ['aws', 'key AKIAIOSFODNN7EXAMPLE end'],
    ['google', 'key AIzaSyA1234567890abcdefghijklmnopqrstu end'],
    ['slack', 'tok xoxb-123456789012-abcdefghij end'],
    ['keyblock', '-----BEGIN PRIVATE KEY-----\nMIIabc\n-----END PRIVATE KEY-----'],
    ['assign', 'api_key=supersecretvalue123 end'],
    ['urlpw', 'postgres://user:s3cretpass@db.example.com:5432/app end'],
  ];
  for (const [name, input] of cases) {
    const out = redactSecrets(input);
    assert.equal(out.includes('supersecretvalue123'), false, name);
    assert.equal(out.includes('AKIAIOSFODNN7EXAMPLE'), false, name);
    assert.equal(out.includes('s3cretpass'), false, name);
    assert.equal(out.includes('MIIabc'), false, name);
    assert.equal(out.includes('eyJhbGci'), false, name);
  }
});

test('child env allowlist strips unrelated secrets, keeps OS essentials + provider keys', () => {
  const env = buildChildEnv({
    access: 'read', workspaceDir: process.cwd(), agent: 'build',
    baseEnv: {
      PATH: '/usr/bin', ANTHROPIC_API_KEY: 'sk-ant-x', GITHUB_TOKEN: 'ghp_x',
      SUPABASE_SERVICE_ROLE_KEY: 'sbp_x', CLICKUP_API_KEY: 'pk_x', FOO_BAR: 'x',
      OPENCODE_CONFIG_CONTENT: 'attacker',
    },
  });
  assert.equal(env.PATH, '/usr/bin');
  assert.equal(env.ANTHROPIC_API_KEY, 'sk-ant-x');
  assert.equal(env.GITHUB_TOKEN, undefined);
  assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, undefined);
  assert.equal(env.CLICKUP_API_KEY, undefined);
  assert.equal(env.FOO_BAR, undefined);
  assert.notEqual(env.OPENCODE_CONFIG_CONTENT, 'attacker');
  assert.equal(env.OPENCODE_DISABLE_PROJECT_CONFIG, '1');
});

test('grep .env is denied by the bridge envelope in both capabilities', () => {
  for (const access of ['read', 'read_write']) {
    const rules = buildBridgePermissions({ access, workspaceDir: process.cwd() });
    assert.equal(evaluatePermission(rules, 'grep', '.env'), 'deny', access);
    assert.equal(evaluatePermission(rules, 'grep', 'needle'), 'allow', access);
  }
});

test('runner refuses option-shaped agent/model/session without spawning', async () => {
  let spawned = 0;
  const runner = new OpenCodeRunner({
    verifyConfig: false,
    spawner: async () => { spawned++; return { stdout: '', stderr: '', exitCode: 0 }; },
  });
  const base = {
    prompt: 'hi', limits: { timeout_ms: 1000 },
    executor_options: { agent: '--evil' },
  };
  const res = await runner.run({ task: base, workspaceDir: process.cwd(), sessionId: null, signal: undefined, timeoutMs: 1000 });
  assert.equal(res.status, 'failed');
  assert.match(res.error, /option-injection guard/);
  assert.equal(spawned, 0);
});

test('execute revalidates policy: expired authorization (maxAuthAgeMs) blocks the runner', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-sec-'));
  try {
    const store = new FileStore(dir);
    const policy = createPolicy({ allowedDirs: [process.cwd()], maxAuthAgeMs: 1000 });
    let calls = 0;
    const countingRunner = { async run() { calls++; return { status: 'succeeded', output: 'ok', exitCode: 0, sessionId: null }; } };
    const service = new TaskService({ store, policy, runners: { mock: countingRunner } });
    // Submit while fresh via a permissive policy, then execute under strict expiry.
    const permissive = new TaskService({ store, policy: createPolicy({ allowedDirs: [process.cwd()] }), runners: { mock: countingRunner } });
    const { task } = permissive.submit({
      project_id: 'p', workspace_dir: process.cwd(), operation: 'inspect', prompt: 'hi',
      executor: 'mock', limits: { timeout_ms: 1000 },
      authorization: { decision: 'approved', authorized_by: 't', authorized_at: new Date(Date.now() - 60_000).toISOString() },
    });
    assert.equal(task.state, 'AUTHORIZED');
    const { result } = await service.execute(task.id);
    assert.equal(result.status, 'failed');
    assert.match(result.error, /policy revalidation failed/);
    assert.equal(calls, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('service redacts secrets from embedder-runner output at persistence', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-sec-'));
  try {
    const store = new FileStore(dir);
    const leaky = { async run() { return { status: 'succeeded', output: 'token api_key=supersecretvalue123 AKIAIOSFODNN7EXAMPLE', exitCode: 0, sessionId: null }; } };
    const service = new TaskService({ store, policy: createPolicy({ allowedDirs: [process.cwd()] }), runners: { mock: leaky } });
    const { task } = service.submit({
      project_id: 'p', workspace_dir: process.cwd(), operation: 'inspect', prompt: 'hi',
      executor: 'mock', limits: { timeout_ms: 1000 },
      authorization: { decision: 'approved', authorized_by: 't', authorized_at: new Date().toISOString() },
    });
    const { result } = await service.execute(task.id);
    assert.equal(result.output.includes('supersecretvalue123'), false);
    assert.equal(result.output.includes('AKIAIOSFODNN7EXAMPLE'), false);
    assert.equal(store.getResult(task.id).output.includes('supersecretvalue123'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
