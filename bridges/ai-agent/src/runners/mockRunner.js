import { BaseRunner } from './runner.js';
import { resolveFilesystemAccess } from '../contracts/task.js';

const waitWithAbort = (ms, signal) => new Promise((resolve, reject) => {
  if (signal && signal.aborted) {
    reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    return;
  }
  const timer = setTimeout(resolve, ms);
  if (signal) {
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    }, { once: true });
  }
});

/**
 * Deterministic in-memory runner for tests and local smoke flows.
 * behavior: 'success' | 'fail' | 'unknown' | 'hang'
 * 'hang' waits until the AbortSignal fires (used to exercise timeouts).
 */
export class MockRunner extends BaseRunner {
  constructor({ behavior = 'success' } = {}) {
    super('mock');
    this.behavior = behavior;
    this.calls = [];
  }

  async run(ctx) {
    this.calls.push({
      taskId: ctx.task.id,
      prompt: ctx.task.prompt,
      workspaceDir: ctx.workspaceDir,
      filesystemAccess: ctx.filesystemAccess || resolveFilesystemAccess(ctx.task),
      sessionId: ctx.sessionId || null,
      at: new Date().toISOString(),
    });
    const sessionId = ctx.sessionId || `mock-session-${ctx.task.id}`;
    switch (this.behavior) {
      case 'success':
        return { status: 'succeeded', output: `mock-ok: ${ctx.task.prompt}`, exitCode: 0, sessionId };
      case 'fail':
        return { status: 'failed', output: '', error: 'mock failure', exitCode: 1, sessionId: ctx.sessionId || null };
      case 'unknown':
        return { status: 'unknown', output: '', error: 'mock unknown outcome', exitCode: null, sessionId: ctx.sessionId || null };
      case 'hang':
        await waitWithAbort(60000, ctx.signal);
        return { status: 'succeeded', output: 'mock-hang-completed', exitCode: 0, sessionId };
      default:
        throw new Error(`unknown mock behavior: ${this.behavior}`);
    }
  }
}
