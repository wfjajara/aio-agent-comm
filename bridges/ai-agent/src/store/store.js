import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isSafeId } from '../contracts/task.js';

function assertSafeId(id, label) {
  if (!isSafeId(id)) throw new Error(`${label} is not a safe store id: ${String(id)}`);
}

export class FileStore {
  constructor(dataDir, { lockTimeoutMs = 5000, lockStaleMs = 30000 } = {}) {
    this.dataDir = path.resolve(dataDir);
    this.tasksDir = path.join(this.dataDir, 'tasks');
    this.resultsDir = path.join(this.dataDir, 'results');
    this.eventsDir = path.join(this.dataDir, 'events');
    this.sessionsDir = path.join(this.dataDir, 'sessions');
    this.cancelDir = path.join(this.dataDir, 'cancel');
    this.locksDir = path.join(this.dataDir, '.locks');
    this.lockTimeoutMs = lockTimeoutMs;
    this.lockStaleMs = lockStaleMs;
  }

  _ensure(dir) {
    fs.mkdirSync(dir, { recursive: true });
  }

  _lockPath(taskId) {
    assertSafeId(taskId, 'task id');
    return path.join(this.locksDir, `${taskId}.lock`);
  }

  _acquireLock(taskId) {
    this._ensure(this.locksDir);
    const lockPath = this._lockPath(taskId);
    const started = Date.now();
    for (;;) {
      try {
        fs.mkdirSync(lockPath);
        try { fs.writeFileSync(path.join(lockPath, 'owner.json'), JSON.stringify({ pid: process.pid, at: new Date().toISOString() })); } catch {}
        return lockPath;
      } catch (err) {
        if (err && err.code === 'EEXIST') {
          try {
            const stat = fs.statSync(lockPath);
            if (Date.now() - stat.mtimeMs > this.lockStaleMs) {
              try { fs.rmSync(lockPath, { recursive: true, force: true }); } catch {}
              continue;
            }
          } catch {}
          if (Date.now() - started > this.lockTimeoutMs) {
            throw new Error(`timeout acquiring store lock for task ${taskId}`);
          }
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
          continue;
        }
        throw err;
      }
    }
  }

  _releaseLock(lockPath) {
    try { fs.rmSync(lockPath, { recursive: true, force: true }); } catch {}
  }

  _withLock(taskId, fn) {
    const lockPath = this._acquireLock(taskId);
    try { return fn(); } finally { this._releaseLock(lockPath); }
  }

  _writeJsonAtomic(filePath, value) {
    this._ensure(path.dirname(filePath));
    const tmp = `${filePath}.tmp-${randomUUID()}`;
    fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, filePath);
  }

  _readJson(filePath) {
    if (!fs.existsSync(filePath)) return null;
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (err) {
      throw new Error(`corrupt store file ${filePath}: ${err.message}`);
    }
  }

  saveTask(task) {
    assertSafeId(task.id, 'task id');
    return this._withLock(task.id, () => {
      this._writeJsonAtomic(path.join(this.tasksDir, `${task.id}.json`), task);
      return task;
    });
  }

  getTask(id) {
    assertSafeId(id, 'task id');
    return this._readJson(path.join(this.tasksDir, `${id}.json`));
  }

  listTasks() {
    if (!fs.existsSync(this.tasksDir)) return [];
    return fs.readdirSync(this.tasksDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => this._readJson(path.join(this.tasksDir, f)))
      .filter(Boolean)
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id)));
  }

  saveResult(result) {
    assertSafeId(result.task_id, 'task id');
    return this._withLock(result.task_id, () => {
      this._writeJsonAtomic(path.join(this.resultsDir, `${result.task_id}.json`), result);
      return result;
    });
  }

  getResult(taskId) {
    assertSafeId(taskId, 'task id');
    return this._readJson(path.join(this.resultsDir, `${taskId}.json`));
  }

  appendEvent(event) {
    assertSafeId(event.task_id, 'task id');
    return this._withLock(event.task_id, () => {
      this._ensure(this.eventsDir);
      fs.appendFileSync(path.join(this.eventsDir, `${event.task_id}.jsonl`), `${JSON.stringify(event)}\n`, 'utf8');
      return event;
    });
  }

  listEvents(taskId) {
    assertSafeId(taskId, 'task id');
    const filePath = path.join(this.eventsDir, `${taskId}.jsonl`);
    if (!fs.existsSync(filePath)) return [];
    return fs.readFileSync(filePath, 'utf8')
      .split('\n')
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line));
  }

  saveSession(taskId, session) {
    assertSafeId(taskId, 'task id');
    return this._withLock(taskId, () => {
      const record = {
        task_id: taskId,
        executor: session.executor,
        session_id: session.session_id,
        updated_at: new Date().toISOString(),
      };
      this._writeJsonAtomic(path.join(this.sessionsDir, `${taskId}.json`), record);
      return record;
    });
  }

  getSession(taskId) {
    assertSafeId(taskId, 'task id');
    return this._readJson(path.join(this.sessionsDir, `${taskId}.json`));
  }

  _cancelPath(taskId) {
    assertSafeId(taskId, 'task id');
    return path.join(this.cancelDir, `${taskId}.json`);
  }

  /**
   * Persistent cross-process cancellation flag. Written atomically by
   * `requestCancel`; the executing process polls `hasCancelRequest` while a
   * task runs and aborts its controller when the flag appears. The flag is
   * kept after the terminal state as an audit record (never auto-cleared:
   * task ids are single-execution, so a leftover flag cannot misfire).
   */
  requestCancel(taskId, { reason = null } = {}) {
    const record = {
      task_id: taskId,
      requested_at: new Date().toISOString(),
      pid: process.pid,
      reason: reason ? String(reason) : null,
    };
    this._writeJsonAtomic(this._cancelPath(taskId), record);
    return record;
  }

  hasCancelRequest(taskId) {
    return fs.existsSync(this._cancelPath(taskId));
  }

  getCancelRequest(taskId) {
    return this._readJson(this._cancelPath(taskId));
  }
}
