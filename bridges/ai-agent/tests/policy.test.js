import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { createPolicy, evaluateTask, isWithinDir, hasSpecificApproval } from '../src/policy/policy.js';

const ROOT = path.resolve('allowed-root');
const INSIDE = path.join(ROOT, 'proj');
const OUTSIDE = path.resolve('elsewhere');

function task(overrides = {}) {
  return {
    workspace_dir: INSIDE,
    executor: 'mock',
    operation: 'inspect',
    limits: { timeout_ms: 60000 },
    authorization: { decision: 'approved', authorized_by: 'tester', authorized_at: '2026-12-11T00:00:00Z' },
    ...overrides,
  };
}

const policy = createPolicy({ allowedDirs: [ROOT], executors: ['mock'], operations: ['inspect'], maxTimeoutMs: 120000 });

test('isWithinDir accepts the root itself and descendants, rejects parents/traversal', () => {
  assert.equal(isWithinDir(ROOT, ROOT), true);
  assert.equal(isWithinDir(ROOT, INSIDE), true);
  assert.equal(isWithinDir(ROOT, OUTSIDE), false);
  assert.equal(isWithinDir(ROOT, path.join(ROOT, '..', 'escape')), false);
  assert.equal(isWithinDir(ROOT, `${ROOT}-sibling`), false);
});

test('evaluateTask allows a fully compliant task', () => {
  const verdict = evaluateTask(task(), policy);
  assert.equal(verdict.allowed, true);
  assert.deepEqual(verdict.reasons, []);
});

test('evaluateTask denies outside workspace, unknown executor/operation and overlong timeout', () => {
  assert.match(evaluateTask(task({ workspace_dir: OUTSIDE }), policy).reasons.join('; '), /outside every allowed/);
  assert.match(evaluateTask(task({ executor: 'nope' }), policy).reasons.join('; '), /executor not allowed/);
  assert.match(evaluateTask(task({ operation: 'edit' }), policy).reasons.join('; '), /operation not allowed/);
  assert.match(evaluateTask(task({ limits: { timeout_ms: 999999 } }), policy).reasons.join('; '), /timeout_ms exceeds/);
});

const rwAuth = {
  decision: 'approved', authorized_by: 'tester', authorized_at: '2026-12-11T00:00:00Z',
  approved_capabilities: ['filesystem.read_write'],
};
const editPolicy = createPolicy({
  allowedDirs: [ROOT], executors: ['mock'], operations: ['inspect', 'edit', 'custom'], maxTimeoutMs: 120000,
});

test('legacy task without filesystem capability stays read-only and is allowed for inspect', () => {
  const verdict = evaluateTask(task(), editPolicy);
  assert.equal(verdict.allowed, true);
  assert.equal(verdict.filesystem_access, 'read');
});

test('explicit "read" capability is accepted', () => {
  const verdict = evaluateTask(task({ filesystem: { access: 'read' } }), editPolicy);
  assert.equal(verdict.allowed, true);
  assert.equal(verdict.filesystem_access, 'read');
});

test('read_write without specific approval is denied (generic approval is not enough)', () => {
  const verdict = evaluateTask(task({ filesystem: { access: 'read_write' } }), editPolicy);
  assert.equal(verdict.allowed, false);
  assert.match(verdict.reasons.join('; '), /approved_capabilities/);
  assert.equal(hasSpecificApproval(task().authorization, 'filesystem.read_write'), false);
  assert.equal(hasSpecificApproval(rwAuth, 'filesystem.read_write'), true);
});

test('read_write with specific approval is accepted by policy', () => {
  const verdict = evaluateTask(
    task({ operation: 'edit', filesystem: { access: 'read_write' }, authorization: rwAuth }),
    editPolicy,
  );
  assert.equal(verdict.allowed, true, verdict.reasons.join('; '));
  assert.equal(verdict.filesystem_access, 'read_write');
});

test('edit operation incompatible with read capability is denied', () => {
  const implicit = evaluateTask(task({ operation: 'edit' }), editPolicy);
  assert.equal(implicit.allowed, false);
  assert.match(implicit.reasons.join('; '), /requires filesystem\.access "read_write"/);
  const explicit = evaluateTask(task({ operation: 'edit', filesystem: { access: 'read' } }), editPolicy);
  assert.equal(explicit.allowed, false);
});

test('invalid capability and malformed approved_capabilities are denied', () => {
  const badAccess = evaluateTask(task({ filesystem: { access: 'everything' } }), editPolicy);
  assert.equal(badAccess.allowed, false);
  assert.match(badAccess.reasons.join('; '), /filesystem\.access/);
  const badCaps = evaluateTask(
    task({
      filesystem: { access: 'read_write' },
      authorization: { ...rwAuth, approved_capabilities: 'filesystem.read_write' },
    }),
    editPolicy,
  );
  assert.equal(badCaps.allowed, false);
  assert.match(badCaps.reasons.join('; '), /approved_capabilities/);
});

test('custom operation does not bypass capability controls', () => {
  assert.equal(evaluateTask(task({ operation: 'custom', filesystem: { access: 'read' } }), editPolicy).allowed, true);
  const rwNoApproval = evaluateTask(task({ operation: 'custom', filesystem: { access: 'read_write' } }), editPolicy);
  assert.equal(rwNoApproval.allowed, false);
});

test('evaluateTask denies missing or non-approved authorization', () => {
  assert.equal(evaluateTask(task({ authorization: null }), policy).allowed, false);
  const denied = task({ authorization: { decision: 'rejected', authorized_by: 'x', authorized_at: '2026-12-11T00:00:00Z' } });
  assert.match(evaluateTask(denied, policy).reasons.join('; '), /not explicitly approved/);
});
