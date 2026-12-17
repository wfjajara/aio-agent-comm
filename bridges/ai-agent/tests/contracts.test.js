import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { createTask, validateTask, resolveFilesystemAccess, MAX_TIMEOUT_MS, MAX_PROMPT_CHARS } from '../src/contracts/task.js';
import { createResult, validateResult, createEvent, validateEvent } from '../src/contracts/result.js';
import { canTransition, assertTransition, transition, TransitionError } from '../src/contracts/stateMachine.js';

const WS = path.resolve('workspace');

function validTask(overrides = {}) {
  return {
    contract_version: '1.0',
    id: 'task-001',
    project_id: 'demo',
    workspace_dir: WS,
    operation: 'inspect',
    prompt: 'say hello',
    executor: 'mock',
    limits: { timeout_ms: 60000, max_output_bytes: 1048576 },
    authorization: { decision: 'approved', authorized_by: 'tester', authorized_at: '2026-12-11T00:00:00Z' },
    executor_options: {},
    state: 'CREATED',
    created_at: '2026-12-11T00:00:00Z',
    ...overrides,
  };
}

test('createTask fills defaults and validates', () => {
  const task = createTask({
    project_id: 'demo',
    workspace_dir: WS,
    operation: 'inspect',
    prompt: 'hello',
    authorization: { decision: 'approved', authorized_by: 'tester', authorized_at: '2026-12-11T00:00:00Z' },
  });
  assert.equal(task.contract_version, '1.0');
  assert.equal(task.executor, 'opencode');
  assert.equal(task.state, 'CREATED');
  assert.equal(task.limits.timeout_ms, 120000);
  assert.ok(task.id.length >= 32);
  assert.equal(validateTask(task).ok, true);
});

test('validateTask accepts a fully valid task', () => {
  assert.deepEqual(validateTask(validTask()), { ok: true, errors: [] });
});

test('validateTask accepts optional source_spec reference and rejects malformed values', () => {
  const okTask = validTask({ source_spec: { spec_path: 'agents/specs/demo.json', spec_sha: 'abcdef1234567890', spec_id: 'demo' } });
  assert.deepEqual(validateTask(okTask), { ok: true, errors: [] });
  assert.equal(validateTask(validTask({ source_spec: { spec_path: 'not-a-spec.json' } })).ok, false);
  assert.equal(validateTask(validTask({ source_spec: { spec_path: 'agents/specs/demo.json', spec_sha: 'ZZZ' } })).ok, false);
  assert.equal(validateTask(validTask({ source_spec: 'agents/specs/demo.json' })).ok, false);
});

test('validateTask rejects missing or non-approved authorization', () => {
  assert.match(validateTask(validTask({ authorization: null })).errors.join('; '), /authorization is required/);
  const denied = validTask({ authorization: { decision: 'denied', authorized_by: 'x', authorized_at: '2026-12-11T00:00:00Z' } });
  assert.match(validateTask(denied).errors.join('; '), /decision must be "approved"/);
  const noBy = validTask({ authorization: { decision: 'approved', authorized_by: '', authorized_at: '2026-12-11T00:00:00Z' } });
  assert.match(validateTask(noBy).errors.join('; '), /authorized_by/);
  const badDate = validTask({ authorization: { decision: 'approved', authorized_by: 'x', authorized_at: 'not-a-date' } });
  assert.match(validateTask(badDate).errors.join('; '), /authorized_at/);
});

test('validateTask rejects bad operation, relative workspace, bad timeouts and oversized prompt', () => {
  assert.match(validateTask(validTask({ operation: 'delete_everything' })).errors.join('; '), /operation must be one of/);
  assert.match(validateTask(validTask({ workspace_dir: 'relative/path' })).errors.join('; '), /absolute path/);
  assert.match(validateTask(validTask({ limits: { timeout_ms: 0 } })).errors.join('; '), /timeout_ms/);
  assert.match(validateTask(validTask({ limits: { timeout_ms: MAX_TIMEOUT_MS + 1 } })).errors.join('; '), /timeout_ms/);
  assert.match(validateTask(validTask({ prompt: 'x'.repeat(MAX_PROMPT_CHARS + 1) })).errors.join('; '), /exceeds/);
  assert.match(validateTask(validTask({ prompt: '   ' })).errors.join('; '), /prompt is required/);
});

test('state machine allows the happy path and rejects shortcuts', () => {
  assert.equal(canTransition('CREATED', 'AUTHORIZED'), true);
  assert.equal(canTransition('CREATED', 'RUNNING'), false);
  assert.equal(canTransition('AUTHORIZED', 'RUNNING'), true);
  assert.equal(canTransition('RUNNING', 'COMPLETED'), true);
  assert.equal(canTransition('COMPLETED', 'RUNNING'), false);
  assert.equal(canTransition('REJECTED', 'RUNNING'), false);
  assert.throws(() => assertTransition('CREATED', 'RUNNING'), TransitionError);
  const task = validTask();
  transition(task, 'AUTHORIZED');
  assert.equal(task.state, 'AUTHORIZED');
});

test('filesystem capability defaults to read for legacy tasks without the field', () => {
  assert.equal(resolveFilesystemAccess(validTask()), 'read');
  assert.equal(resolveFilesystemAccess({}), 'read');
  assert.equal(resolveFilesystemAccess({ filesystem: {} }), 'read');
  assert.equal(resolveFilesystemAccess({ filesystem: { access: 'read_write' } }), 'read_write');
  assert.equal(resolveFilesystemAccess({ filesystem: { access: 'everything' } }), null);
  const created = createTask({
    project_id: 'demo', workspace_dir: WS, operation: 'inspect', prompt: 'hello',
    authorization: { decision: 'approved', authorized_by: 'tester', authorized_at: '2026-12-11T00:00:00Z' },
  });
  assert.equal(created.filesystem.access, 'read');
  assert.equal(validateTask(created).ok, true);
  // A legacy-shaped task (no filesystem field at all) still validates.
  assert.equal(validateTask(validTask()).ok, true);
});

test('validateTask rejects invalid filesystem.access and malformed approved_capabilities', () => {
  assert.match(
    validateTask(validTask({ filesystem: { access: 'everything' } })).errors.join('; '),
    /filesystem\.access must be/,
  );
  assert.match(
    validateTask(validTask({ filesystem: 'read_write' })).errors.join('; '),
    /filesystem must be an object/,
  );
  assert.equal(validateTask(validTask({ filesystem: { access: 'read' } })).ok, true);
  assert.equal(validateTask(validTask({ filesystem: { access: 'read_write' } })).ok, true);
  const badCaps = validTask({
    authorization: {
      decision: 'approved', authorized_by: 'x', authorized_at: '2026-12-11T00:00:00Z',
      approved_capabilities: 'filesystem.read_write',
    },
  });
  assert.match(validateTask(badCaps).errors.join('; '), /approved_capabilities must be an array/);
  const goodCaps = validTask({
    authorization: {
      decision: 'approved', authorized_by: 'x', authorized_at: '2026-12-11T00:00:00Z',
      approved_capabilities: ['filesystem.read_write'],
    },
  });
  assert.equal(validateTask(goodCaps).ok, true);
});

test('result and event contracts validate', () => {
  const result = createResult({ taskId: 'task-001', executor: 'mock', status: 'succeeded', output: 'ok', exitCode: 0, sessionId: 's1' });
  assert.equal(validateResult(result).ok, true);
  assert.equal(validateResult({ ...result, status: 'exploded' }).ok, false);
  const event = createEvent({ taskId: 'task-001', type: 'task.completed', payload: { status: 'succeeded' } });
  assert.equal(validateEvent(event).ok, true);
  assert.equal(validateEvent({ ...event, type: 'bogus' }).ok, false);
});
