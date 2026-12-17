import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { BaseRunner, redactSecrets } from './runner.js';
import { resolveFilesystemAccess } from '../contracts/task.js';

/**
 * Orca supervised-worker adapter (ADR-0002, G2).
 *
 * v1 is read-only: since an Orca worker runs under the Orca/user
 * configuration (not under the bridge's OPENCODE_CONFIG_CONTENT envelope),
 * there is no equivalent pre-run permission verification. Until one exists,
 * the adapter refuses `filesystem.access=read_write` and operation `edit`.
 *
 * Idempotency: the start uses `--retry-request bridge:<taskId>` derived
 * deterministically from the bridge task id; a lost receipt is re-emitted
 * with the SAME request id (replay), never a new start. A failed dispatch
 * retry is a new bridge task and stays outside this adapter.
 */
export const ORCA_DEFAULT_AGENT = 'opencode';

function killTree(child) {
  if (!child || child.pid === undefined) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { shell: false, windowsHide: true });
    } else {
      process.kill(-child.pid, 'SIGKILL');
    }
  } catch {
    try { child.kill('SIGKILL'); } catch { /* already gone */ }
  }
}

export function defaultOrcaSpawner(binary, args, { cwd, signal, timeoutMs, maxOutputBytes = 1048576, env } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(binary, args, {
        cwd,
        shell: false,
        windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
        ...(env ? { env } : {}),
      });
    } catch (err) {
      resolve({ exitCode: null, stdout: '', stderr: String(err && err.message ? err.message : err), spawnError: err, timedOut: false, aborted: false });
      return;
    }
    let settled = false;
    let stdout = '';
    let stderr = '';
    let outBytes = 0;
    let timedOut = false;
    let aborted = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve(result);
    };
    const timer = timeoutMs && timeoutMs > 0
      ? setTimeout(() => { timedOut = true; killTree(child); }, timeoutMs)
      : null;
    function onAbort() {
      aborted = true;
      killTree(child);
    }
    if (signal) {
      if (signal.aborted) { aborted = true; killTree(child); }
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      if (outBytes < maxOutputBytes) {
        const room = maxOutputBytes - outBytes;
        stdout += text.slice(0, room);
        outBytes += Math.min(room, Buffer.byteLength(text, 'utf8'));
      }
    });
    child.stderr.on('data', (chunk) => {
      if (Buffer.byteLength(stderr, 'utf8') < 65536) stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      finish({ exitCode: null, stdout, stderr: stderr + String(err && err.message ? err.message : err), spawnError: err, timedOut, aborted });
    });
    child.on('close', (code) => {
      finish({ exitCode: code, stdout, stderr, timedOut, aborted });
    });
  });
}

function parseJson(text) {
  if (typeof text !== 'string' || !text.trim()) return undefined;
  try { return JSON.parse(text); } catch { /* fall through */ }
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try { return JSON.parse(lines[i]); } catch { /* next */ }
  }
  return undefined;
}

function cleanId(v) {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return /^[A-Za-z0-9_.:-]{1,128}$/.test(t) ? t : null;
}

export class OrcaRunner extends BaseRunner {
  constructor({ binary, spawner = defaultOrcaSpawner, defaultAgent = null } = {}) {
    super('orca');
    this.binary = binary || process.env.ORCA_BIN || 'orca';
    this.spawner = spawner;
    this.defaultAgent = defaultAgent;
  }

  _agent(task) {
    const a = task?.executor_options?.agent;
    return typeof a === 'string' && a.trim() ? a.trim() : (this.defaultAgent || ORCA_DEFAULT_AGENT);
  }

  async _call(args, ctx, { timeoutMs } = {}) {
    return this.spawner(this.binary, args, {
      cwd: ctx.workspaceDir,
      signal: ctx.signal,
      timeoutMs: timeoutMs || 60000,
      maxOutputBytes: 1024 * 1024,
    });
  }

  async run(ctx) {
    const task = ctx.task;
    const access = resolveFilesystemAccess(task);
    if (access === null) {
      return { status: 'failed', output: '', error: 'invalid filesystem.access (must be "read" or "read_write")', exitCode: null, sessionId: ctx.sessionId || null };
    }
    // ADR-0002 v1: read-only only (no verifiable enforcement yet).
    if (access === 'read_write' || task.operation === 'edit') {
      return {
        status: 'failed',
        output: '',
        error: 'orca adapter v1 is read-only: filesystem.access=read_write and operation=edit are refused (no verifiable capability enforcement yet)',
        exitCode: null,
        sessionId: ctx.sessionId || null,
      };
    }

    const agent = this._agent(task);
    const timeoutMs = ctx.timeoutMs || task.limits?.timeout_ms || 120000;
    const retryRequest = `bridge:${task.id}`;
    const specFile = path.join(os.tmpdir(), `ai-agent-bridge-orca-${randomUUID()}.json`);
    const spec = {
      task_id: task.id,
      correlation_id: task.correlation_id || task.id,
      project_id: task.project_id,
      workspace_dir: task.workspace_dir,
      operation: task.operation,
      prompt: task.prompt,
      idempotency_key: task.idempotency_key || null,
    };

    let startRes;
    let sessionId = ctx.sessionId || null;
    try {
      fs.writeFileSync(specFile, JSON.stringify(spec, null, 2), 'utf8');
      startRes = await this._call([
        'orchestration', 'worker-start',
        '--agent', agent,
        '--spec-file', specFile,
        '--retry-request', retryRequest,
        '--timeout-ms', String(timeoutMs),
        '--format', 'json',
      ], ctx, { timeoutMs: Math.min(timeoutMs, 120000) });
    } catch (err) {
      return { status: 'failed', output: '', error: redactSecrets(String(err && err.message ? err.message : err)).slice(0, 1000), exitCode: null, sessionId };
    } finally {
      try { fs.rmSync(specFile, { force: true }); } catch { /* best effort */ }
    }

    if (startRes.spawnError) {
      return { status: 'failed', output: '', error: `orca spawn failed: ${redactSecrets(String(startRes.spawnError.message || startRes.spawnError))}`.slice(0, 1000), exitCode: null, sessionId };
    }
    if (startRes.timedOut) {
      return { status: 'timeout', output: '', error: `orca worker-start timed out after ${timeoutMs}ms`, exitCode: null, sessionId };
    }
    if (startRes.aborted) {
      return { status: 'cancelled', output: '', error: 'cancelled by caller', exitCode: null, sessionId };
    }
    if (startRes.exitCode !== 0) {
      return {
        status: 'failed',
        output: redactSecrets(String(startRes.stdout || '')),
        error: redactSecrets(String(startRes.stderr || `orca worker-start exit ${startRes.exitCode}`)).slice(0, 1000),
        exitCode: startRes.exitCode === undefined ? null : startRes.exitCode,
        sessionId,
      };
    }

    const started = parseJson(startRes.stdout) || {};
    sessionId = cleanId(started.dispatch_id) || cleanId(started.handle) || cleanId(started.id) || sessionId;

    // Poll worker-show until a terminal outcome or timeout/abort.
    const deadline = Date.now() + timeoutMs;
    let terminal = null;
    while (Date.now() < deadline) {
      if (ctx.signal?.aborted) {
        try { await this._call(['orchestration', 'worker-stop', ...(sessionId ? [sessionId] : [])], ctx, { timeoutMs: 30000 }); } catch { /* best effort */ }
        return { status: 'cancelled', output: '', error: 'cancelled by caller', exitCode: null, sessionId };
      }
      if (!sessionId) break;
      let show;
      try {
        show = await this._call(['orchestration', 'worker-show', sessionId, '--format', 'json'], ctx, { timeoutMs: 30000 });
      } catch { break; }
      const parsed = parseJson(show.stdout) || {};
      const st = String(parsed.status || parsed.state || parsed.outcome || '').toLowerCase();
      if (['succeeded', 'completed', 'done', 'finished'].includes(st)) { terminal = 'succeeded'; break; }
      if (['failed', 'error', 'errored'].includes(st)) { terminal = 'failed'; break; }
      if (['cancelled', 'canceled', 'aborted'].includes(st)) { terminal = 'cancelled'; break; }
      if (['timeout', 'timed_out'].includes(st)) { terminal = 'timeout'; break; }
      await new Promise((r) => setTimeout(r, 2000));
    }

    if (!terminal) {
      if (Date.now() >= deadline) {
        try { await this._call(['orchestration', 'worker-stop', ...(sessionId ? [sessionId] : [])], ctx, { timeoutMs: 30000 }); } catch { /* best effort */ }
        return { status: 'timeout', output: '', error: `orca worker timed out after ${timeoutMs}ms`, exitCode: null, sessionId };
      }
      terminal = started.outcome === 'outcome_unknown' ? 'unknown' : 'unknown';
    }

    let output = '';
    try {
      if (sessionId) {
        const read = await this._call(['orchestration', 'worker-read', sessionId, '--source', 'auto'], ctx, { timeoutMs: 30000 });
        output = redactSecrets(String(read.stdout || ''));
      }
    } catch { /* best effort */ }

    // Release by default to avoid leaking worker terminals (ADR-0002).
    const keepOpen = task?.executor_options?.keep_open === true;
    if (!keepOpen && sessionId) {
      try { await this._call(['orchestration', 'worker-release', sessionId], ctx, { timeoutMs: 30000 }); } catch { /* best effort */ }
    }

    if (terminal === 'succeeded') return { status: 'succeeded', output, exitCode: 0, sessionId };
    if (terminal === 'failed') return { status: 'failed', output, error: 'orca worker failed', exitCode: 1, sessionId };
    if (terminal === 'cancelled') return { status: 'cancelled', output, error: 'cancelled by caller', exitCode: null, sessionId };
    if (terminal === 'timeout') return { status: 'timeout', output, error: `orca worker timed out after ${timeoutMs}ms`, exitCode: null, sessionId };
    return { status: 'unknown', output, error: 'orca worker outcome unknown (receipt lost or unconfirmed); investigate, do not re-run', exitCode: null, sessionId };
  }
}
