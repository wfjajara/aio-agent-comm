import { createTask, validateTask, resolveFilesystemAccess } from '../contracts/task.js';
import { createResult, createEvent } from '../contracts/result.js';
import { transition } from '../contracts/stateMachine.js';
import { evaluateTask } from '../policy/policy.js';
import { redactSecrets } from '../runners/runner.js';

export class ValidationError extends Error {
  constructor(errors) {
    super(`invalid task contract: ${errors.join('; ')}`);
    this.name = 'ValidationError';
    this.code = 'VALIDATION_ERROR';
    this.errors = errors;
  }
}

export class TaskNotFoundError extends Error {
  constructor(taskId) {
    super(`task not found: ${taskId}`);
    this.name = 'TaskNotFoundError';
    this.code = 'TASK_NOT_FOUND';
    this.taskId = taskId;
  }
}

export class InvalidStateError extends Error {
  constructor(taskId, state, action = 'execute', expected = 'AUTHORIZED') {
    super(`cannot ${action} task ${taskId} in state ${state} (expected ${expected})`);
    this.name = 'InvalidStateError';
    this.code = 'INVALID_STATE';
    this.taskId = taskId;
    this.state = state;
  }
}

const TERMINAL_EVENT = {
  COMPLETED: 'task.completed',
  FAILED: 'task.failed',
  TIMEOUT: 'task.timeout',
  UNKNOWN: 'task.unknown',
  CANCELLED: 'task.cancelled',
};

const STATUS_TO_STATE = {
  succeeded: 'COMPLETED',
  failed: 'FAILED',
  timeout: 'TIMEOUT',
  cancelled: 'CANCELLED',
  unknown: 'UNKNOWN',
};

export class TaskService {
  constructor({ store, policy, runners }) {
    this.store = store;
    this.policy = policy;
    this.runners = runners || {};
    this.controllers = new Map();
  }

  _event(task, type, payload = {}) {
    return this.store.appendEvent(createEvent({ taskId: task.id, type, payload }));
  }

  submit(input) {
    const task = createTask(input);
    const validation = validateTask(task);
    if (!validation.ok) throw new ValidationError(validation.errors);
    this.store.saveTask(task);
    this._event(task, 'task.created', {
      executor: task.executor,
      operation: task.operation,
      filesystem_access: resolveFilesystemAccess(task),
    });
    const verdict = evaluateTask(task, this.policy);
    if (!verdict.allowed) {
      transition(task, 'REJECTED');
      this.store.saveTask(task);
      this._event(task, 'task.rejected', { reasons: verdict.reasons });
      return { task, verdict };
    }
    transition(task, 'AUTHORIZED');
    this.store.saveTask(task);
    this._event(task, 'task.authorized', {
      authorized_by: task.authorization.authorized_by,
      filesystem_access: resolveFilesystemAccess(task),
    });
    return { task, verdict };
  }

  getTask(taskId) {
    const task = this.store.getTask(taskId);
    if (!task) throw new TaskNotFoundError(taskId);
    return task;
  }

  listTasks() {
    return this.store.listTasks();
  }

  /**
   * Reconcile orphaned RUNNING tasks (e.g. process died mid-execution).
   * Marks them UNKNOWN with a reconciliation event/result. Never retries.
   */
  reconcile({ olderThanMs = 0, now = new Date() } = {}) {
    const tasks = this.store.listTasks().filter((t) => t.state === 'RUNNING');
    const reconciled = [];
    for (const task of tasks) {
      const updatedAt = Date.parse(task.updated_at || task.created_at || '');
      if (Number.isNaN(updatedAt)) continue; // unparseable timestamp: never reconcile on age guess
      const ageMs = now.getTime() - updatedAt;
      if (ageMs < olderThanMs) continue;
      transition(task, 'UNKNOWN');
      this.store.saveTask(task);
      const existing = this.store.getResult(task.id);
      if (!existing) {
        const result = createResult({
          taskId: task.id,
          executor: task.executor,
          status: 'unknown',
          output: '',
          error: 'reconciled: task was RUNNING but no owning process is known (orphaned)',
          exitCode: null,
          sessionId: (this.store.getSession(task.id) || {}).session_id || null,
          startedAt: task.updated_at || task.created_at || now.toISOString(),
          finishedAt: now.toISOString(),
        });
        this.store.saveResult(result);
      }
      this._event(task, 'task.reconciled', { reason: 'orphaned_running', age_ms: ageMs });
      this._event(task, TERMINAL_EVENT.UNKNOWN, { status: 'unknown', exit_code: null, session_id: (this.store.getSession(task.id) || {}).session_id || null });
      reconciled.push(task);
    }
    return { reconciled };
  }

  getResult(taskId) {
    this.getTask(taskId);
    return this.store.getResult(taskId);
  }

  listEvents(taskId) {
    this.getTask(taskId);
    return this.store.listEvents(taskId);
  }

  /**
   * Cancel a task. Pre-execution (CREATED/AUTHORIZED): terminal CANCELLED
   * with persisted result/event, runner never called. RUNNING: writes the
   * persistent cancel flag (observed cross-process by the executing
   * process's poller) and aborts the local controller when this process is
   * the executor. Terminal states are not cancellable.
   */
  cancel(taskId, { reason = null } = {}) {
    const task = this.getTask(taskId);
    if (task.state === 'CREATED' || task.state === 'AUTHORIZED') {
      this.store.requestCancel(taskId, { reason });
      transition(task, 'CANCELLED');
      this.store.saveTask(task);
      const now = new Date().toISOString();
      const result = createResult({
        taskId: task.id,
        executor: task.executor,
        status: 'cancelled',
        output: '',
        error: reason ? `cancelled before execution: ${reason}` : 'cancelled before execution',
        exitCode: null,
        sessionId: (this.store.getSession(task.id) || {}).session_id || null,
        startedAt: now,
        finishedAt: now,
      });
      this.store.saveResult(result);
      this._event(task, 'task.cancelled', {
        status: 'cancelled',
        exit_code: null,
        session_id: result.session_id,
        phase: 'pre_execution',
      });
      return { task, cancel_requested: true, scope: 'pre_execution' };
    }
    if (task.state === 'RUNNING') {
      this.store.requestCancel(taskId, { reason });
      const controller = this.controllers.get(taskId);
      if (controller) controller.abort();
      return { task, cancel_requested: true, scope: controller ? 'in-process' : 'cross-process' };
    }
    throw new InvalidStateError(taskId, task.state, 'cancel', 'CREATED/AUTHORIZED/RUNNING');
  }

  async execute(taskId) {
    const task = this.getTask(taskId);
    if (task.state !== 'AUTHORIZED') throw new InvalidStateError(taskId, task.state);
    const runner = this.runners[task.executor];
    const startedAt = new Date();

    transition(task, 'RUNNING');
    this.store.saveTask(task);
    this._event(task, 'task.started', { executor: task.executor });

    const controller = new AbortController();
    this.controllers.set(taskId, controller);
    let timedOut = false;
    let flagCancel = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, task.limits.timeout_ms);
    // Cross-process cancellation: poll the persistent flag written by a
    // `cancel` in another process (250ms local stat; the immediate first
    // check also covers a flag that raced in before RUNNING persisted).
    const pollCancelFlag = () => {
      try {
        if (this.store.hasCancelRequest && this.store.hasCancelRequest(taskId)) {
          flagCancel = true;
          controller.abort();
        }
      } catch { /* poller must never break execution */ }
    };
    pollCancelFlag();
    const cancelPoll = setInterval(pollCancelFlag, 250);
    if (typeof cancelPoll.unref === 'function') cancelPoll.unref();

    const session = this.store.getSession(taskId);
    let runnerResult;
    // Execution-time capability guard (defense in depth for tasks persisted
    // AUTHORIZED before filesystem capabilities existed, or with a tampered
    // store): an invalid capability, or an edit operation without the
    // read_write capability, never reaches the runner.
    const filesystemAccess = resolveFilesystemAccess(task);
    // Execute-time policy revalidation (defense in depth): allowlists and
    // auth expiry (maxAuthAgeMs) are re-evaluated against the CURRENT policy,
    // so a policy change, an expired authorization, or a symlink swap between
    // submit and execute cannot smuggle a task past the submit-time verdict.
    const revalidation = this.policy ? evaluateTask(task, this.policy) : { allowed: true, reasons: [] };
    const capabilityBlock = filesystemAccess === null
      ? 'invalid filesystem.access (must be "read" or "read_write")'
      : (task.operation === 'edit' && filesystemAccess !== 'read_write'
        ? 'operation "edit" requires filesystem.access "read_write"'
        : (!revalidation.allowed ? `policy revalidation failed at execute: ${revalidation.reasons.join('; ')}` : null));
    try {
      if (capabilityBlock) {
        runnerResult = { status: 'failed', output: '', error: capabilityBlock, exitCode: null, sessionId: null };
      } else if (!runner) {
        runnerResult = { status: 'failed', output: '', error: `executor not registered: ${task.executor}`, exitCode: null, sessionId: null };
      } else {
        runnerResult = await runner.run({
          task,
          filesystemAccess,
          workspaceDir: task.workspace_dir,
          sessionId: session ? session.session_id : null,
          signal: controller.signal,
          timeoutMs: task.limits.timeout_ms,
        });
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        runnerResult = {
          status: timedOut ? 'timeout' : 'cancelled',
          output: '',
          error: timedOut ? `timed out after ${task.limits.timeout_ms}ms` : 'cancelled by caller',
          exitCode: null,
          sessionId: session ? session.session_id : null,
        };
      } else {
        runnerResult = {
          status: 'failed',
          output: '',
          error: String(err && err.message ? err.message : err),
          exitCode: null,
          sessionId: session ? session.session_id : null,
        };
      }
    } finally {
      clearTimeout(timer);
      clearInterval(cancelPoll);
      this.controllers.delete(taskId);
    }

    if (timedOut && runnerResult.status === 'cancelled') {
      // A runner that returns (not throws) on abort reports 'cancelled by
      // caller'; the terminal status here is timeout, so the error text must
      // say so instead of contradicting the status (found in 2026-12-13 E2E).
      const genericCancel = !runnerResult.error || runnerResult.error === 'cancelled by caller';
      runnerResult = { ...runnerResult, status: 'timeout', error: genericCancel ? `timed out after ${task.limits.timeout_ms}ms` : runnerResult.error };
    }
    if (runnerResult.status === 'cancelled' && flagCancel && !timedOut) {
      runnerResult = { ...runnerResult, error: 'cancelled via cancel request (persistent flag)' };
    }
    const terminalState = STATUS_TO_STATE[runnerResult.status] || 'UNKNOWN';

    // Central redaction at persistence: applies to every runner (including
    // embedder runners and thrown-error text), not only the OpenCode adapter.
    const result = createResult({
      taskId: task.id,
      executor: task.executor,
      status: runnerResult.status in STATUS_TO_STATE ? runnerResult.status : 'unknown',
      output: redactSecrets(runnerResult.output || ''),
      error: runnerResult.error ? redactSecrets(String(runnerResult.error)) : null,
      exitCode: runnerResult.exitCode === undefined ? null : runnerResult.exitCode,
      sessionId: runnerResult.sessionId || null,
      startedAt: startedAt.toISOString(),
      finishedAt: new Date().toISOString(),
    });

    transition(task, terminalState);
    this.store.saveTask(task);
    this.store.saveResult(result);
    if (result.session_id) {
      this.store.saveSession(task.id, { executor: task.executor, session_id: result.session_id });
    }
    this._event(task, TERMINAL_EVENT[terminalState], {
      status: result.status,
      exit_code: result.exit_code,
      session_id: result.session_id,
    });
    return { task, result };
  }
}
