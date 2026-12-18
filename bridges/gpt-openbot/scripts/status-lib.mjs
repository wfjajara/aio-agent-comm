// Pure STATUS / git-log parsers shared by watch-bridge.mjs,
// dispatch-claim.mjs and ops-status.mjs — zero-dep, no I/O, no git
// spawning (review S2, 2026-12-15). Fixing a parser bug once fixes all
// three consumers; unit coverage lives in test/status-lib.test.mjs.

const cleanText = (text) => String(text || "").replace(/\0/g, "");

// Done pairs from STATUS.md: strict pipe rows (watcher-compatible) plus a
// tolerant scan so comma rows / UTF-16LE-garbled appends also close a pair.
export function parseDoneKeys(statusText) {
  const clean = cleanText(statusText);
  const keys = new Set();
  for (const line of clean.split(/\r?\n/)) {
    const m = line.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/);
    if (m && m[1] !== "spec_id" && !m[1].startsWith("---")) {
      keys.add(`${m[2].trim()}@${m[3].trim()}`);
    }
  }
  for (const m of clean.matchAll(/(agents\/specs\/[A-Za-z0-9._-]+\.json)\s*[,|]\s*([0-9a-f]{8})(?![0-9a-f])/g)) {
    keys.add(`${m[1]}@${m[2]}`);
  }
  return keys;
}

// Per-pair status history for the ops panel:
// key -> { statuses: [...] in file order, lastDate: ISO string|null }.
// Tolerant to pipe rows, comma rows and garbled appends, like parseDoneKeys.
export function parsePairStatuses(statusText) {
  const clean = cleanText(statusText);
  const pairStatuses = new Map();
  for (const line of clean.split(/\r?\n/)) {
    const m = line.match(/(agents\/specs\/[\w.\-]+\.json)\s*[,|]\s*([0-9a-f]{8})(?![0-9a-f])\s*[,|]?\s*(done|failed|rejected_needs_approval)?/);
    if (!m) continue;
    const key = `${m[1]}@${m[2]}`;
    if (!pairStatuses.has(key)) pairStatuses.set(key, { statuses: [], lastDate: null });
    const rec = pairStatuses.get(key);
    if (m[3]) rec.statuses.push(m[3]);
    const dates = line.match(/\d{4}-\d{2}-\d{2}T[\d:\.Z+-]+/g);
    if (dates && dates.length) rec.lastDate = dates[dates.length - 1];
  }
  return pairStatuses;
}

// Stable dedupe keys for ops-panel alerts (review round 2). The KEY must
// never embed volatile values (ages, timestamps, counters): the hourly
// panel dedupes by key, so a key that changes every run re-alerts hourly.
export function orcaPendingAlertKey(specPath, sha8) {
  return `orca-pending:${specPath}@${sha8}`;
}
export function failedPairAlertKey(pairKey) {
  return `failed-pair:${pairKey}`;
}

// Parses ONE batched `git log --pretty=format:%H[|%ct] --name-only`
// output (newest-first) into path -> { shaFull, commitSec|null }.
// The first occurrence of a path wins (it is the newest commit).
export function parseSpecCommitLog(logText, prefix = "") {
  const specCommit = new Map();
  let cur = null;
  for (const line of String(logText || "").split(/\r?\n/)) {
    const h = line.match(/^([0-9a-f]{40})(?:\|(\d+))?$/);
    if (h) {
      cur = { shaFull: h[1], commitSec: h[2] ? Number(h[2]) : null };
      continue;
    }
    const raw = line.trim();
    const p = prefix && raw.startsWith(prefix) ? raw.slice(prefix.length) : raw;
    if (p && cur && !specCommit.has(p)) specCommit.set(p, cur);
  }
  return specCommit;
}
