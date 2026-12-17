import fs from 'node:fs';
import path from 'node:path';
import { resolveFilesystemAccess, FILESYSTEM_READ_WRITE_CAPABILITY } from '../contracts/task.js';

export const DEFAULT_MAX_TIMEOUT_MS = 900000;
export const DEFAULT_MAX_AUTH_AGE_MS = null; // null = no expiry enforcement (backward compat)

export function isWithinDir(root, target) {
  const resolvedRoot = path.resolve(root);
  const resolvedTarget = path.resolve(target);
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(resolvedRoot + path.sep);
}

/**
 * Canonicalize a path through the nearest existing ancestor (resolving
 * symlinks/junctions where the filesystem allows verification), then append
 * the not-yet-existing remainder lexically. Falls back to lexical resolution
 * when nothing on the path exists.
 */
export function canonicalizePath(target) {
  const resolved = path.resolve(target);
  let current = resolved;
  const rest = [];
  for (;;) {
    try {
      const real = fs.realpathSync(current);
      return rest.length > 0 ? path.join(real, ...rest.reverse()) : real;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return resolved;
      rest.push(path.basename(current));
      current = parent;
    }
  }
}

export function isWithinDirCanonical(root, target) {
  const resolvedRoot = canonicalizePath(root);
  const resolvedTarget = canonicalizePath(target);
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(resolvedRoot + path.sep);
}

/**
 * Specific (per-capability) approval. A generic authorization.decision of
 * "approved" never counts here: write capability requires the approver to
 * name `filesystem.read_write` in authorization.approved_capabilities.
 */
export function hasSpecificApproval(authorization, capability) {
  const caps = authorization?.approved_capabilities;
  return Array.isArray(caps) && caps.includes(capability);
}

export function createPolicy({
  allowedDirs = [],
  executors = ['opencode', 'mock', 'orca'],
  operations = ['inspect', 'run_tests', 'edit', 'custom'],
  maxTimeoutMs = DEFAULT_MAX_TIMEOUT_MS,
  maxAuthAgeMs = DEFAULT_MAX_AUTH_AGE_MS,
} = {}) {
  return {
    allowedDirs: allowedDirs.map((d) => path.resolve(d)),
    executors: [...executors],
    operations: [...operations],
    maxTimeoutMs,
    maxAuthAgeMs: (maxAuthAgeMs === null || maxAuthAgeMs === undefined) ? null : Number(maxAuthAgeMs),
  };
}

/**
 * Local authorization policy. A task that merely arrived in the queue is
 * never executable: every check here must pass before AUTHORIZED.
 */
export function evaluateTask(task, policy) {
  const reasons = [];
  const auth = task.authorization || {};
  if (auth.decision !== 'approved') {
    reasons.push('task is not explicitly approved (authorization.decision)');
  }
  if (typeof auth.authorized_by !== 'string' || !auth.authorized_by.trim()) {
    reasons.push('authorization.authorized_by is missing');
  }
  if (!auth.authorized_at || Number.isNaN(Date.parse(auth.authorized_at))) {
    reasons.push('authorization.authorized_at is missing or invalid');
  } else if (policy.maxAuthAgeMs !== null && policy.maxAuthAgeMs !== undefined) {
    const ageMs = Date.now() - Date.parse(auth.authorized_at);
    if (ageMs < 0) {
      reasons.push('authorization.authorized_at is in the future');
    } else if (ageMs > policy.maxAuthAgeMs) {
      reasons.push(`authorization is expired (age ${ageMs}ms exceeds policy maxAuthAgeMs ${policy.maxAuthAgeMs})`);
    }
  }
  if (auth.approved_capabilities !== undefined
    && (!Array.isArray(auth.approved_capabilities)
      || auth.approved_capabilities.some((c) => typeof c !== 'string' || !c.trim()))) {
    reasons.push('authorization.approved_capabilities must be an array of capability strings');
  }
  const filesystemAccess = resolveFilesystemAccess(task);
  if (filesystemAccess === null) {
    reasons.push('filesystem.access must be "read" or "read_write"');
  } else if (filesystemAccess === 'read_write'
    && !hasSpecificApproval(auth, FILESYSTEM_READ_WRITE_CAPABILITY)) {
    reasons.push(
      'filesystem.access "read_write" requires specific approval '
      + `(${FILESYSTEM_READ_WRITE_CAPABILITY}) in authorization.approved_capabilities; `
      + 'generic approval does not grant write access',
    );
  }
  if (task.operation === 'edit' && filesystemAccess !== 'read_write') {
    reasons.push('operation "edit" requires filesystem.access "read_write" with specific approval');
  }
  if (!policy.allowedDirs.some((root) => isWithinDirCanonical(root, task.workspace_dir))) {
    reasons.push(`workspace_dir ${task.workspace_dir} is outside every allowed directory`);
  }
  if (!policy.executors.includes(task.executor)) {
    reasons.push(`executor not allowed: ${task.executor}`);
  }
  if (!policy.operations.includes(task.operation)) {
    reasons.push(`operation not allowed: ${task.operation}`);
  }
  if ((task.limits?.timeout_ms || 0) > policy.maxTimeoutMs) {
    reasons.push(`timeout_ms exceeds policy max ${policy.maxTimeoutMs}`);
  }
  return { allowed: reasons.length === 0, reasons, filesystem_access: filesystemAccess };
}
