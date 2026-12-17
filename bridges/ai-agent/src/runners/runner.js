/**
 * Runner interface (v0.1): every adapter implements
 *   async run(ctx) -> { status, output, error?, exitCode?, sessionId? }
 * ctx = { task, workspaceDir, sessionId, signal, timeoutMs }
 * status is one of: succeeded | failed | timeout | cancelled | unknown
 * Runners MUST honor ctx.signal (AbortSignal) and must not retry on their own.
 */
export class BaseRunner {
  constructor(name) {
    this.name = name;
  }

  async run() {
    throw new Error(`${this.name} runner not implemented`);
  }
}

const SECRET_PATTERNS = [
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, replace: '***' },
  { re: /(Bearer\s+)[^\s"']+/gi, replace: '$1***' },
  { re: /\b(ghp|gho|github_pat)_[A-Za-z0-9_]{8,}/g, replace: '***' },
  { re: /\bsk-[A-Za-z0-9_-]{10,}/g, replace: '***' },
  { re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, replace: '***' },
  { re: /\bAKIA[0-9A-Z]{16}\b/g, replace: '***' },
  { re: /\bAIza[0-9A-Za-z_-]{10,}/g, replace: '***' },
  { re: /\bxox[baprs]-[A-Za-z0-9-]{10,}/g, replace: '***' },
  { re: /([A-Za-z0-9_.+-]+:\/\/)[^/@\s"']+:[^/@\s"']+@/g, replace: '$1***@' },
  { re: /\b((?:api[_-]?key|access[_-]?token|auth[_-]?token|secret|password|passwd|pwd|token)\s*[:=]\s*)[^\s"',;]+/gi, replace: '$1***' },
];

export function redactSecrets(text) {
  if (typeof text !== 'string') return text;
  let out = text;
  for (const { re, replace } of SECRET_PATTERNS) out = out.replace(re, replace);
  return out;
}

const SESSION_KEYS = ['sessionID', 'sessionId', 'session_id'];

export function findSessionId(value, depth = 0) {
  if (value === null || value === undefined || depth > 6) return null;
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 100)) {
      const found = findSessionId(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof value === 'object') {
    for (const key of SESSION_KEYS) {
      const v = value[key];
      if (typeof v === 'string' && v.trim()) return v;
    }
    if (value.session && typeof value.session === 'object' && typeof value.session.id === 'string' && value.session.id.trim()) {
      return value.session.id;
    }
    for (const v of Object.values(value)) {
      const found = findSessionId(v, depth + 1);
      if (found) return found;
    }
  }
  return null;
}
