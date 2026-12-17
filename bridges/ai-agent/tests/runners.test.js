import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MockRunner } from '../src/runners/mockRunner.js';
import { OpenCodeRunner, buildBridgePermissions, evaluatePermission, permissionPatternMatches } from '../src/runners/opencodeRunner.js';
import { redactSecrets, findSessionId } from '../src/runners/runner.js';

const WS = path.resolve('workspace');

function ctx(prompt, extra = {}) {
  return {
    task: { id: 'task-001', prompt, executor_options: {}, limits: { timeout_ms: 60000, max_output_bytes: 1048576 } },
    workspaceDir: WS,
    sessionId: null,
    signal: undefined,
    timeoutMs: 60000,
    ...extra,
  };
}

test('MockRunner success echoes prompt and records the call', async () => {
  const runner = new MockRunner();
  const result = await runner.run(ctx('hello bridge'));
  assert.equal(result.status, 'succeeded');
  assert.match(result.output, /mock-ok: hello bridge/);
  assert.equal(runner.calls.length, 1);
  assert.equal(runner.calls[0].prompt, 'hello bridge');
});

test('MockRunner fail and unknown behaviors', async () => {
  const failed = await new MockRunner({ behavior: 'fail' }).run(ctx('x'));
  assert.equal(failed.status, 'failed');
  assert.equal(failed.exitCode, 1);
  const unknown = await new MockRunner({ behavior: 'unknown' }).run(ctx('x'));
  assert.equal(unknown.status, 'unknown');
});

test('MockRunner hang rejects on abort signal', async () => {
  const runner = new MockRunner({ behavior: 'hang' });
  const controller = new AbortController();
  const pending = runner.run(ctx('hang', { signal: controller.signal }));
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(pending, (err) => err.name === 'AbortError');
});

test('findSessionId searches nested session keys', () => {
  assert.equal(findSessionId({ sessionID: 'abc' }), 'abc');
  assert.equal(findSessionId([{ foo: [{ session_id: 'xyz' }] }]), 'xyz');
  assert.equal(findSessionId({ session: { id: 'nested-1' } }), 'nested-1');
  assert.equal(findSessionId({ text: 'no session here' }), null);
  assert.equal(findSessionId('plain string'), null);
});

test('redactSecrets masks bearer tokens and known token shapes', () => {
  const out = redactSecrets('Authorization: Bearer abc123def456 ghp_1234567890ABCDEF sk-secretvalue123');
  assert.equal(out.includes('abc123def456'), false);
  assert.equal(out.includes('ghp_'), false);
  assert.equal(out.includes('sk-'), false);
});

function agentsStdout(access = 'read', agent = 'build', workspaceDir = WS) {
  const permissions = [
    { action: '*', resource: '*', effect: 'allow' },
    ...buildBridgePermissions({ access, workspaceDir }),
  ];
  return JSON.stringify([{ id: agent, permissions }]);
}

function fakeSpawner(response, { access = 'read', agent = 'build', workspaceDir = WS, agentsResponse } = {}) {
  const calls = [];
  const spawner = async (binary, args, opts) => {
    calls.push({ binary, args, opts });
    if (args[0] === 'debug') {
      return agentsResponse !== undefined
        ? agentsResponse
        : { exitCode: 0, stdout: agentsStdout(access, agent, workspaceDir), stderr: '' };
    }
    return typeof response === 'function' ? response(binary, args, opts) : response;
  };
  spawner.calls = calls;
  return spawner;
}

function runCall(spawner) {
  return spawner.calls.find((c) => c.args[0] === 'run');
}

test('OpenCodeRunner success: argv contract, session extraction, no shell interpolation', async () => {
  const prompt = 'run this; rm -rf / && echo "pwned" $(whoami)';
  const spawner = fakeSpawner({
    exitCode: 0,
    stdout: JSON.stringify({ type: 'step_finish', sessionID: 'sess-42', part: { text: 'done' } }),
    stderr: '',
  });
  const runner = new OpenCodeRunner({ binary: '/fake/opencode', spawner });
  const result = await runner.run(ctx(prompt));

  assert.equal(result.status, 'succeeded');
  assert.equal(result.sessionId, 'sess-42');
  const call = runCall(spawner);
  assert.equal(call.binary, '/fake/opencode');
  assert.deepEqual(call.args.slice(0, 3), ['run', '--format', 'json']);
  assert.equal(call.args[call.args.length - 1], prompt);
  assert.equal(call.args.includes('--auto'), false);
  assert.equal(call.opts.cwd, WS);
});

test('OpenCodeRunner passes model/agent/session flags through', async () => {
  const spawner = fakeSpawner({ exitCode: 0, stdout: '{"sessionID":"s2"}', stderr: '' });
  const runner = new OpenCodeRunner({ spawner });
  const c = ctx('hi', { sessionId: 'prev-session' });
  c.task.executor_options = { model: 'openrouter/test/model', agent: 'build' };
  const result = await runner.run(c);
  const args = runCall(spawner).args;
  assert.ok(args.includes('--session') && args.includes('prev-session'));
  assert.ok(args.includes('--model') && args.includes('openrouter/test/model'));
  assert.ok(args.includes('--agent') && args.includes('build'));
  assert.equal(result.sessionId, 's2');
});

test('OpenCodeRunner maps nonzero exit, timeout, abort and unparseable output', async () => {
  const failRunner = new OpenCodeRunner({ spawner: fakeSpawner({ exitCode: 2, stdout: '', stderr: 'boom' }) });
  const failed = await failRunner.run(ctx('x'));
  assert.equal(failed.status, 'failed');
  assert.match(failed.error, /boom/);

  const timeoutRunner = new OpenCodeRunner({ spawner: fakeSpawner({ exitCode: null, stdout: '', stderr: '', timedOut: true }) });
  const timed = await timeoutRunner.run(ctx('x'));
  assert.equal(timed.status, 'timeout');

  const abortRunner = new OpenCodeRunner({ spawner: fakeSpawner({ exitCode: null, stdout: '', stderr: '', aborted: true }) });
  const aborted = await abortRunner.run(ctx('x'));
  assert.equal(aborted.status, 'cancelled');

  const garbageRunner = new OpenCodeRunner({ spawner: fakeSpawner({ exitCode: 0, stdout: 'not json at all', stderr: '' }) });
  const unknown = await garbageRunner.run(ctx('x'));
  assert.equal(unknown.status, 'unknown');
});

test('OpenCodeRunner honors OPENCODE_BIN default from env option', async () => {
  const prev = process.env.OPENCODE_BIN;
  process.env.OPENCODE_BIN = '/custom/opencode-bin';
  try {
    const runner = new OpenCodeRunner({ spawner: fakeSpawner({ exitCode: 0, stdout: '{}', stderr: '' }) });
    assert.equal(runner.binary, '/custom/opencode-bin');
  } finally {
    if (prev === undefined) delete process.env.OPENCODE_BIN;
    else process.env.OPENCODE_BIN = prev;
  }
});

test('permission matcher: wildcards, shell bare-command rule, last match wins', () => {
  assert.equal(permissionPatternMatches('git status *', 'git status'), true);
  assert.equal(permissionPatternMatches('git status *', 'git status --short'), true);
  assert.equal(permissionPatternMatches('git status *', 'git push'), false);
  assert.equal(permissionPatternMatches('*', 'a/b/c'), true);
  assert.equal(permissionPatternMatches('src/*.ts', 'src/a/b.ts'), true);
  const rules = [
    { action: '*', resource: '*', effect: 'allow' },
    { action: 'shell', resource: '*', effect: 'deny' },
  ];
  assert.equal(evaluatePermission(rules, 'shell', 'anything'), 'deny');
  assert.equal(evaluatePermission(rules, 'read', 'anything'), 'allow');
  assert.equal(evaluatePermission([], 'read', 'x'), null);
});

test('OpenCodeRunner read capability: child env carries deny-edit config, --standalone, no --auto, no env leak', async () => {
  const spawner = fakeSpawner({ exitCode: 0, stdout: '{"sessionID":"s-read"}', stderr: '' }, { access: 'read' });
  const runner = new OpenCodeRunner({ binary: '/fake/opencode', spawner });
  const beforeContent = process.env.OPENCODE_CONFIG_CONTENT;
  const result = await runner.run(ctx('inspect the repo'));
  assert.equal(result.status, 'succeeded', result.error || '');
  const call = runCall(spawner);
  assert.ok(call.args.includes('--standalone'));
  assert.ok(call.args.includes('--agent') && call.args.includes('build'));
  assert.equal(call.args.includes('--auto'), false);
  assert.equal(call.opts.env.OPENCODE_DISABLE_PROJECT_CONFIG, '1');
  const content = JSON.parse(call.opts.env.OPENCODE_CONFIG_CONTENT);
  assert.deepEqual(content.agents.build.permissions, content.permissions);
  assert.equal(evaluatePermission(content.permissions, 'edit', 'src/file.ts'), 'deny');
  assert.equal(evaluatePermission(content.permissions, 'read', 'src/file.ts'), 'allow');
  assert.equal(evaluatePermission(content.permissions, 'shell', 'git status'), 'deny');
  assert.equal(evaluatePermission(content.permissions, 'external_directory', '/etc/*'), 'deny');
  assert.ok(content.policies.some((p) => p.action === 'tool.use' && p.resource === 'edit:*' && p.effect === 'deny'));
  assert.ok(content.policies.some((p) => p.action === 'tool.use' && p.resource === 'shell:*' && p.effect === 'deny'));
  assert.equal(process.env.OPENCODE_CONFIG_CONTENT, beforeContent);
});

test('OpenCodeRunner read_write capability: edits only inside workspace, shell/push/external stay denied', async () => {
  const spawner = fakeSpawner({ exitCode: 0, stdout: '{"sessionID":"s-rw"}', stderr: '' }, { access: 'read_write' });
  const runner = new OpenCodeRunner({ binary: '/fake/opencode', spawner });
  const c = ctx('edit the file');
  c.task.filesystem = { access: 'read_write' };
  const result = await runner.run(c);
  assert.equal(result.status, 'succeeded', result.error || '');
  const content = JSON.parse(runCall(spawner).opts.env.OPENCODE_CONFIG_CONTENT);
  const rules = content.permissions;
  const wsFwd = WS.replace(/\\/g, '/');
  assert.equal(evaluatePermission(rules, 'edit', 'src/file.ts'), 'allow');
  assert.equal(evaluatePermission(rules, 'edit', `${wsFwd}/file.ts`), 'allow');
  assert.equal(evaluatePermission(rules, 'edit', '../outside.txt'), 'deny');
  assert.equal(evaluatePermission(rules, 'edit', '.env'), 'deny');
  assert.equal(evaluatePermission(rules, 'shell', 'git push origin main'), 'deny');
  assert.equal(evaluatePermission(rules, 'shell', 'rm -rf /'), 'deny');
  assert.equal(evaluatePermission(rules, 'webfetch', 'https://example.com/'), 'deny');
  assert.equal(evaluatePermission(rules, 'subagent', '*'), 'deny');
});

test('unverifiable effective config blocks read_write before any run spawn', async () => {
  const permissive = JSON.stringify([{ id: 'build', permissions: [{ action: '*', resource: '*', effect: 'allow' }] }]);
  const spawner = fakeSpawner(
    { exitCode: 0, stdout: '{"sessionID":"should-not-happen"}', stderr: '' },
    { access: 'read_write', agentsResponse: { exitCode: 0, stdout: permissive, stderr: '' } },
  );
  const runner = new OpenCodeRunner({ binary: '/fake/opencode', spawner });
  const c = ctx('edit things');
  c.task.filesystem = { access: 'read_write' };
  const result = await runner.run(c);
  assert.equal(result.status, 'failed');
  assert.match(result.error, /could not be verified/);
  assert.equal(spawner.calls.length, 1);
  assert.equal(spawner.calls[0].args[0], 'debug');
});

test('verification spawn failure blocks execution (fail closed)', async () => {
  const spawner = fakeSpawner(
    { exitCode: 0, stdout: '{}', stderr: '' },
    { agentsResponse: { exitCode: null, stdout: '', stderr: '', spawnError: new Error('no binary') } },
  );
  const runner = new OpenCodeRunner({ binary: '/fake/opencode', spawner });
  const result = await runner.run(ctx('hello'));
  assert.equal(result.status, 'failed');
  assert.match(result.error, /could not be verified/);
  assert.equal(runCall(spawner), undefined);
});

test('invalid filesystem.access never spawns', async () => {
  const spawner = fakeSpawner({ exitCode: 0, stdout: '{}', stderr: '' });
  const runner = new OpenCodeRunner({ binary: '/fake/opencode', spawner });
  const c = ctx('hello');
  c.task.filesystem = { access: 'everything' };
  const result = await runner.run(c);
  assert.equal(result.status, 'failed');
  assert.match(result.error, /invalid filesystem\.access/);
  assert.equal(spawner.calls.length, 0);
});

test('no temp files, no workspace/global config changes around a run', async (t) => {
  const wsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-runner-ws-'));
  t.after(() => fs.rmSync(wsDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(wsDir, 'opencode.json'), '{"sentinel":true}\n', 'utf8');
  fs.writeFileSync(path.join(wsDir, 'keep.txt'), 'keep me\n', 'utf8');
  const beforeList = fs.readdirSync(wsDir).sort();
  const beforeContent = process.env.OPENCODE_CONFIG_CONTENT;
  const beforeDisable = process.env.OPENCODE_DISABLE_PROJECT_CONFIG;
  const spawner = fakeSpawner(
    { exitCode: 0, stdout: '{"sessionID":"s-clean"}', stderr: '' },
    { access: 'read', workspaceDir: wsDir },
  );
  const runner = new OpenCodeRunner({ binary: '/fake/opencode', spawner });
  const result = await runner.run(ctx('inspect', { workspaceDir: wsDir }));
  assert.equal(result.status, 'succeeded', result.error || '');
  assert.deepEqual(fs.readdirSync(wsDir).sort(), beforeList);
  assert.equal(fs.readFileSync(path.join(wsDir, 'opencode.json'), 'utf8'), '{"sentinel":true}\n');
  assert.equal(fs.readFileSync(path.join(wsDir, 'keep.txt'), 'utf8'), 'keep me\n');
  assert.equal(process.env.OPENCODE_CONFIG_CONTENT, beforeContent);
  assert.equal(process.env.OPENCODE_DISABLE_PROJECT_CONFIG, beforeDisable);
});

test('verifyConfig:false skips the verification spawn (explicit opt-out for embedders)', async () => {
  const spawner = fakeSpawner({ exitCode: 0, stdout: '{"sessionID":"s-skip"}', stderr: '' });
  const runner = new OpenCodeRunner({ binary: '/fake/opencode', spawner, verifyConfig: false });
  const result = await runner.run(ctx('hello'));
  assert.equal(result.status, 'succeeded');
  assert.equal(spawner.calls.length, 1);
  assert.equal(spawner.calls[0].args[0], 'run');
});
