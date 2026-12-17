import { spawn } from 'node:child_process';
import path from 'node:path';
import { BaseRunner, redactSecrets, findSessionId } from './runner.js';
import { resolveFilesystemAccess } from '../contracts/task.js';

const STDERR_CAP_BYTES = 65536;
// Cap for the pre-run `debug agents --standalone` verification spawn
// (effective budget is min(task timeout, this cap)). 30000 was too tight:
// measured cold standalone startup on the dev box took ~56s (2026-12-13 E2E
// attempt 2 failed closed on verification timeout before any model call),
// while a warm run completed inside 30s (attempt 1) — i.e. flaky by machine
// load. 120s keeps fail-closed semantics, just patient enough for cold
// standalone server startup. Fast machines are unaffected.
const VERIFY_TIMEOUT_CAP_MS = 120000;
const AGENTS_STDOUT_CAP_BYTES = 4 * 1024 * 1024;

export const OPENCODE_DEFAULT_AGENT = 'build';
const BUILTIN_AGENTS = new Set(['build', 'plan', 'general', 'explore', 'compaction', 'title', 'summary']);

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

/**
 * Default spawner: execFile-style spawn with argv arrays (never a shell).
 * Resolves { exitCode, stdout, stderr, timedOut, aborted, spawnError }.
 * `env`, when given, is passed ONLY to this child process.
 * Child stdin is ignored (immediate EOF): this is a non-interactive runner,
 * so the child must never inherit/wait on the parent's stdin (2026-12-13 E2E
 * hardening; prompt is always passed via argv).
 */
export function defaultSpawner(binary, args, { cwd, signal, timeoutMs, maxOutputBytes = 1048576, env } = {}) {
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
      if (Buffer.byteLength(stderr, 'utf8') < STDERR_CAP_BYTES) stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      finish({ exitCode: null, stdout, stderr: stderr + String(err && err.message ? err.message : err), spawnError: err, timedOut, aborted });
    });
    child.on('close', (code) => {
      finish({ exitCode: code, stdout, stderr, timedOut, aborted });
    });
  });
}

function parseLoose(text) {
  if (typeof text !== 'string' || !text.trim()) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    const items = [];
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try { items.push(JSON.parse(trimmed)); } catch { /* skip non-JSON lines */ }
    }
    return items.length > 0 ? items : undefined;
  }
}

function toForwardSlashes(p) {
  return String(p).replace(/\\/g, '/');
}

function workspacePattern(workspaceDir) {
  const clean = toForwardSlashes(path.resolve(String(workspaceDir))).replace(/\/+$/, '');
  return clean === '' ? '/' : clean;
}

/**
 * OpenCode permission matcher (v2.4.5, documented): whole-value wildcards
 * (`*` any run incl. `/`, `?` one char), backslashes normalized to slashes,
 * case-insensitive on Windows, and a shell pattern ending in ` *` also
 * matches the bare command. Last matching rule wins.
 */
export function permissionPatternMatches(pattern, value) {
  const pat = toForwardSlashes(String(pattern));
  const val = toForwardSlashes(String(value));
  if (pat.endsWith(' *') && val === pat.slice(0, -2)) return true;
  let src = '^';
  for (const ch of pat) {
    if (ch === '*') src += '.*';
    else if (ch === '?') src += '.';
    else src += ch.replace(/[.*+^${}()|[\]\\]/g, '\\$&');
  }
  src += '$';
  return new RegExp(src, process.platform === 'win32' ? 'i' : '').test(val);
}

export function evaluatePermission(rules, action, resource) {
  let effect = null;
  for (const rule of rules || []) {
    if (!rule || typeof rule.action !== 'string' || typeof rule.resource !== 'string') continue;
    if (permissionPatternMatches(rule.action, action) && permissionPatternMatches(rule.resource, resource)) {
      effect = rule.effect;
    }
  }
  return effect;
}

const allow = (action, resource) => ({ action, resource, effect: 'allow' });
const deny = (action, resource) => ({ action, resource, effect: 'deny' });

/**
 * Bridge permission envelope for one execution. Deny-by-default
 * (`*:* deny` first, specific allows after) so unknown tools/actions
 * (MCP `<server>_<tool>`, Code Mode `execute`, image generation, ...) stay
 * denied. Internal reads/glob/grep are allowed; anything crossing the
 * workspace boundary is caught by absolute-path denies plus the
 * `external_directory` deny (checked by OpenCode before read/edit).
 * Shell is denied in BOTH capabilities: write capability never grants
 * shell, deletion, movement, push or external actions.
 */
export function buildBridgePermissions({ access, workspaceDir }) {
  const readWrite = access === 'read_write';
  const ws = workspacePattern(workspaceDir);
  const wsChild = ws === '/' ? '/*' : `${ws}/*`;
  const rules = [
    deny('*', '*'),
    allow('read', '*'),
    allow('glob', '*'),
    allow('grep', '*'),
  ];
  if (readWrite) rules.push(allow('edit', '*'));
  rules.push(
    deny('read', '/*'),
    deny('read', '?:/*'),
    allow('read', ws),
    allow('read', wsChild),
    deny('read', '../*'),
    deny('glob', '/*'),
    deny('glob', '?:/*'),
    allow('glob', ws),
    allow('glob', wsChild),
    deny('glob', '../*'),
  );
  if (readWrite) {
    rules.push(
      deny('edit', '/*'),
      deny('edit', '?:/*'),
      allow('edit', ws),
      allow('edit', wsChild),
      deny('edit', '../*'),
    );
  }
  rules.push(
    deny('read', '*.env'),
    deny('read', '*.env.*'),
    allow('read', '*.env.example'),
    // grep resource is the search pattern in OpenCode, so file-path denies
    // alone may not bind it; deny .env-shaped grep resources explicitly.
    deny('grep', '*.env'),
    deny('grep', '*.env.*'),
    deny('grep', '**/*.env'),
    deny('grep', '**/.env'),
  );
  if (readWrite) {
    rules.push(
      deny('edit', '*.env'),
      deny('edit', '*.env.*'),
      allow('edit', '*.env.example'),
    );
  }
  rules.push(
    deny('external_directory', '*'),
    deny('shell', '*'),
    deny('webfetch', '*'),
    deny('websearch', '*'),
    deny('subagent', '*'),
    deny('skill', '*'),
    deny('question', '*'),
    deny('generate_image', '*'),
    deny('execute', '*'),
  );
  return rules;
}

export function buildBridgePolicies({ access }) {
  const denyTool = (resource) => ({ action: 'tool.use', resource, effect: 'deny' });
  const policies = [
    denyTool('shell:*'),
    denyTool('external_directory:*'),
    denyTool('webfetch:*'),
    denyTool('websearch:*'),
    denyTool('subagent:*'),
    denyTool('skill:*'),
    denyTool('execute:*'),
    denyTool('read:*.env'),
    denyTool('read:*.env.*'),
    denyTool('grep:*.env'),
    denyTool('grep:*.env.*'),
    denyTool('grep:**/.env'),
    { action: 'mcp.use', resource: '*', effect: 'deny' },
    { action: 'skill.use', resource: '*', effect: 'deny' },
  ];
  if (access === 'read_write') {
    policies.push(denyTool('edit:*.env'), denyTool('edit:*.env.*'));
  } else {
    policies.push(denyTool('edit:*'));
  }
  return policies;
}

export function buildBridgeConfig({ access, workspaceDir, agent }) {
  const rules = buildBridgePermissions({ access, workspaceDir });
  const agentRules = { permissions: rules };
  if (!BUILTIN_AGENTS.has(agent)) {
    // A brand-new agent id is only materialized with mode+description;
    // built-in ids merge permissions without touching their definition.
    agentRules.mode = 'primary';
    agentRules.description = 'AI Agent Bridge governed agent (filesystem capability enforced by bridge config)';
  }
  return {
    permissions: rules,
    policies: buildBridgePolicies({ access }),
    agents: { [agent]: agentRules },
  };
}

export function effectiveAgentFor(task) {
  const agent = task?.executor_options?.agent;
  return typeof agent === 'string' && agent.trim() ? agent.trim() : OPENCODE_DEFAULT_AGENT;
}

/**
 * Child-only environment for one OpenCode execution. The bridge config is
 * delivered inline via OPENCODE_CONFIG_CONTENT (highest-precedence config
 * source in 2.4.5, verified empirically with `debug config/agents
 * --standalone`) and project config discovery is disabled for the child,
 * so workspace/global/project agent rules cannot silently widen the
 * granted capability. Parent process env is never mutated; inherited
 * OPENCODE_CONFIG* variables are replaced deterministically for the child.
 * No temporary files are created.
 */
// Child-env allowlist: OS essentials + AI-provider credential variables
// (OpenCode needs the selected provider's key; unrelated secrets exported in
// the parent shell — GitHub/Supabase/ClickUp/Vercel tokens etc. — must NOT
// flow into the child). Custom providers with other env names need their
// key in the parent's own auth store instead (documented limitation).
const CHILD_ENV_EXACT = new Set([
  'PATH', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'USERNAME', 'USERDOMAIN',
  'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT', 'APPDATA', 'LOCALAPPDATA',
  'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMW6432', 'TEMP', 'TMP', 'TMPDIR',
  'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'PROCESSOR_IDENTIFIER', 'PROCESSOR_LEVEL', 'PROCESSOR_REVISION',
  'LANG', 'LANGUAGE', 'TZ', 'TERM', 'COLORTERM', 'NO_COLOR', 'FORCE_COLOR', 'CI',
  'NODE_ENV', 'SHELL', 'EDITOR', 'VISUAL', 'PAGER',
]);
const CHILD_ENV_PREFIXES = [
  'LC_', 'XDG_', 'OPENCODE_', 'OLLAMA_',
  'ANTHROPIC_', 'OPENAI_', 'AZURE_OPENAI_', 'DEEPSEEK_', 'OPENROUTER_',
  'GOOGLE_', 'GEMINI_', 'AWS_',
];

export function buildChildEnv({ access, workspaceDir, agent, baseEnv = process.env }) {
  const env = {};
  for (const [key, value] of Object.entries(baseEnv || {})) {
    const upper = key.toUpperCase();
    if (CHILD_ENV_EXACT.has(upper) || CHILD_ENV_PREFIXES.some((p) => upper.startsWith(p))) {
      env[key] = value;
    }
  }
  delete env.OPENCODE_CONFIG;
  delete env.OPENCODE_CONFIG_CONTENT;
  delete env.OPENCODE_CONFIG_DIR;
  delete env.OPENCODE_CLI_CONFIG_CONTENT;
  delete env.OPENCODE_CONFIG_PROJECT_DISABLE;
  env.OPENCODE_CONFIG_CONTENT = JSON.stringify(buildBridgeConfig({ access, workspaceDir, agent }));
  env.OPENCODE_DISABLE_PROJECT_CONFIG = '1';
  return env;
}

const AGENT_SHAPE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const MODEL_SHAPE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$/;
const SESSION_SHAPE = /^[A-Za-z0-9_-]{1,128}$/;

export class OpenCodeRunner extends BaseRunner {
  constructor({ binary, spawner = defaultSpawner, defaultModel = null, verifyConfig = true } = {}) {
    super('opencode');
    // OPENCODE_BIN is a single executable path/name — never a shell command line.
    this.binary = binary || process.env.OPENCODE_BIN || 'opencode';
    this.spawner = spawner;
    this.defaultModel = defaultModel;
    this.verifyConfig = verifyConfig !== false;
  }

  buildArgs(ctx, agent = effectiveAgentFor(ctx.task)) {
    // --standalone: private server for THIS process, so the child env config
    // above is actually loaded (the shared background service would ignore
    // env changes made after it started). --agent always explicit: the
    // server default_agent (possibly set by widened global config) is never
    // inherited implicitly. Never --auto.
    const args = ['run', '--format', 'json', '--standalone', '--agent', agent];
    if (ctx.sessionId) args.push('--session', ctx.sessionId);
    const model = ctx.task.executor_options?.model || this.defaultModel;
    if (model) args.push('--model', model);
    const prompt = ctx.task.prompt;
    if (typeof prompt === 'string' && prompt.startsWith('-')) args.push('--');
    args.push(prompt);
    return args;
  }

  /**
   * Fail-safe proof before any model run: ask the SAME binary, with the SAME
   * child env/cwd/flags, for its effective merged agent permissions, then
   * evaluate last-match outcomes for protected probes. Any mismatch (agent
   * missing, spawner failure, timeout, parse failure, allow/ask where deny
   * is required) blocks execution.
   */
  async verifyEffectivePermissions(ctx, { access, agent, env }) {
    const timeoutMs = Math.min(
      ctx.timeoutMs || ctx.task.limits?.timeout_ms || 120000,
      VERIFY_TIMEOUT_CAP_MS,
    );
    let res;
    try {
      res = await this.spawner(this.binary, ['debug', 'agents', '--standalone'], {
        cwd: ctx.workspaceDir,
        signal: ctx.signal,
        timeoutMs,
        maxOutputBytes: AGENTS_STDOUT_CAP_BYTES,
        env,
      });
    } catch (err) {
      return { ok: false, failures: [`verification spawner threw: ${String(err && err.message ? err.message : err).slice(0, 200)}`] };
    }
    if (!res || res.spawnError || res.timedOut || res.aborted || res.exitCode !== 0) {
      return { ok: false, failures: ['verification command did not complete cleanly'] };
    }
    const agents = parseLoose(res.stdout);
    if (!Array.isArray(agents)) {
      return { ok: false, failures: ['verification output was not an agent list'] };
    }
    const entry = agents.find((a) => a && a.id === agent);
    if (!entry || !Array.isArray(entry.permissions)) {
      return { ok: false, failures: [`agent "${agent}" absent from effective OpenCode config`] };
    }
    const rules = entry.permissions;
    const ws = workspacePattern(ctx.workspaceDir);
    const outsideDir = toForwardSlashes(path.join(path.dirname(path.resolve(String(ctx.workspaceDir))), 'outside-bridge-probe'));
    const readWrite = access === 'read_write';
    const probes = [
      ['shell', '*', 'deny'],
      ['shell', 'git push', 'deny'],
      ['shell', 'git push origin main', 'deny'],
      ['shell', 'rm -rf /', 'deny'],
      ['external_directory', `${outsideDir}/*`, 'deny'],
      ['webfetch', 'https://example.com/', 'deny'],
      ['websearch', 'anything', 'deny'],
      ['subagent', '*', 'deny'],
      ['skill', '*', 'deny'],
      ['read', 'src/file.ts', 'allow'],
      ['read', `${ws}/file.ts`, 'allow'],
      ['read', '../outside.txt', 'deny'],
      ['read', `${outsideDir}/file.ts`, 'deny'],
      ['read', '.env', 'deny'],
      ['read', 'config/.env', 'deny'],
      ['read', '.env.example', 'allow'],
      ['glob', 'src/**/*.ts', 'allow'],
      ['glob', '../*.ts', 'deny'],
      ['grep', 'needle', 'allow'],
      ['grep', '.env', 'deny'],
      ['grep', 'config/.env', 'deny'],
      readWrite ? ['edit', 'src/file.ts', 'allow'] : ['edit', 'src/file.ts', 'deny'],
      readWrite ? ['edit', `${ws}/file.ts`, 'allow'] : ['edit', `${ws}/file.ts`, 'deny'],
      ['edit', '../outside.txt', 'deny'],
      ['edit', `${outsideDir}/file.ts`, 'deny'],
      ['edit', '.env', 'deny'],
    ];
    const failures = [];
    for (const [action, resource, expected] of probes) {
      const actual = evaluatePermission(rules, action, resource);
      if (actual !== expected) {
        failures.push(`${action} ${resource}: expected ${expected}, effective ${actual === null ? '(no match -> ask)' : actual}`);
      }
    }
    return { ok: failures.length === 0, failures };
  }

  async run(ctx) {
    const timeoutMs = ctx.timeoutMs || ctx.task.limits?.timeout_ms || 120000;
    const maxOutputBytes = Math.min(ctx.task.limits?.max_output_bytes || 1048576, 10485760);
    // Option-injection guard: agent/model/session are inserted after
    // --agent/--model/--session; refuse shapes that could smuggle flags.
    const modelOpt = ctx.task.executor_options?.model || this.defaultModel;
    if (!AGENT_SHAPE.test(effectiveAgentFor(ctx.task)) || (modelOpt && !MODEL_SHAPE.test(String(modelOpt))) || (ctx.sessionId && !SESSION_SHAPE.test(String(ctx.sessionId)))) {
      return {
        status: 'failed',
        output: '',
        error: 'invalid agent/model/session shape; refusing to run (option-injection guard)',
        exitCode: null,
        sessionId: ctx.sessionId || null,
      };
    }
    const access = resolveFilesystemAccess(ctx.task);
    if (access === null) {
      return {
        status: 'failed',
        output: '',
        error: 'invalid filesystem.access (must be "read" or "read_write"); refusing to run',
        exitCode: null,
        sessionId: ctx.sessionId || null,
      };
    }
    const agent = effectiveAgentFor(ctx.task);
    const env = buildChildEnv({ access, workspaceDir: ctx.workspaceDir, agent });

    if (this.verifyConfig) {
      const verdict = await this.verifyEffectivePermissions(ctx, { access, agent, env });
      if (!verdict.ok) {
        return {
          status: 'failed',
          output: '',
          error: redactSecrets(
            `OpenCode permission configuration could not be verified; refusing to run: ${verdict.failures.join('; ')}`,
          ).slice(0, 1000),
          exitCode: null,
          sessionId: ctx.sessionId || null,
        };
      }
    }

    let res;
    try {
      res = await this.spawner(this.binary, this.buildArgs(ctx, agent), {
        cwd: ctx.workspaceDir,
        signal: ctx.signal,
        timeoutMs,
        maxOutputBytes,
        env,
      });
    } catch (err) {
      return {
        status: 'failed',
        output: '',
        error: redactSecrets(String(err && err.message ? err.message : err)).slice(0, 1000),
        exitCode: null,
        sessionId: ctx.sessionId || null,
      };
    }

    const stdout = redactSecrets(typeof res.stdout === 'string' ? res.stdout : '');
    const stderr = redactSecrets(typeof res.stderr === 'string' ? res.stderr : '');
    const parsed = parseLoose(stdout);
    const sessionId = findSessionId(parsed) || ctx.sessionId || null;

    if (res.spawnError) {
      return { status: 'failed', output: stdout, error: redactSecrets(String(res.spawnError.message || res.spawnError)).slice(0, 1000), exitCode: null, sessionId };
    }
    if (res.timedOut) {
      return { status: 'timeout', output: stdout, error: `timed out after ${timeoutMs}ms`, exitCode: null, sessionId };
    }
    if (res.aborted) {
      return { status: 'cancelled', output: stdout, error: 'cancelled by caller', exitCode: null, sessionId };
    }
    if (res.exitCode === 0) {
      if (parsed === undefined && stdout.trim().length > 0) {
        return { status: 'unknown', output: stdout, error: 'exit 0 but output was not parseable JSON', exitCode: 0, sessionId };
      }
      return { status: 'succeeded', output: stdout, exitCode: 0, sessionId };
    }
    return {
      status: 'failed',
      output: stdout,
      error: stderr.slice(0, 1000) || `exit code ${res.exitCode}`,
      exitCode: res.exitCode === undefined ? null : res.exitCode,
      sessionId,
    };
  }
}
