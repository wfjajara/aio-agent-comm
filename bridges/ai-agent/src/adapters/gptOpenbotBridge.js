// Canal 2 (ORCA_LOCAL) -> gpt-openbot-bridge result@1 adapter.
//
// Maps an AIO Agent Bridge task + persisted result (optionally with the G3
// return envelope) to the two contract files consumed by GPT and the Orca
// commander:
//   results/<spec-basename>-<spec_sha8>.json  (gpt-openbot-bridge/result@1)
//   results/<spec-basename>-<spec_sha8>.md    (Resultado/Resumo/Evidencias/Pendencias)
//
// The STATUS.md row is appended ONLY through the bridge's single-writer
// helper (scripts/append-status.mjs, ADR-0002). Existing result files are
// never overwritten: re-export is idempotent when the pair already exists.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createReturnEnvelope } from '../contracts/returnContract.js';
import { redactSecrets } from '../runners/runner.js';

export const RESULT_SCHEMA = 'gpt-openbot-bridge/result@1';
const RESULT_STATUSES = ['done', 'failed', 'rejected_needs_approval'];
const SPEC_PATH_RE = /^agents\/specs\/[\w.\-]+\.json$/;

function redactAny(value, depth = 0) {
  if (depth > 8) return '[truncated]';
  if (typeof value === 'string') return redactSecrets(value);
  if (Array.isArray(value)) return value.map((v) => redactAny(v, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const cleanKey = redactSecrets(k);
      out[cleanKey] = redactAny(v, depth + 1);
    }
    return out;
  }
  return value;
}

function normalizeIso(value, fallback) {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? fallback : new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function resolveSpecReference({ task, overrides = {} } = {}) {
  const src = task && task.source_spec && typeof task.source_spec === 'object' ? task.source_spec : {};
  const specPath = overrides.specPath ?? overrides.spec_path ?? src.spec_path ?? null;
  const specSha = overrides.specSha ?? overrides.spec_sha ?? src.spec_sha ?? null;
  const specId = overrides.specId ?? overrides.spec_id ?? src.spec_id ?? null;
  if (!specPath || typeof specPath !== 'string' || !SPEC_PATH_RE.test(specPath)) {
    throw new Error('source_spec.spec_path is required and must look like agents/specs/<name>.json');
  }
  if (specSha !== null && (typeof specSha !== 'string' || !/^[0-9a-f]{7,40}$/.test(specSha))) {
    throw new Error('source_spec.spec_sha must be a 7..40 char lowercase hex sha');
  }
  if (specId !== null && (typeof specId !== 'string' || !specId.trim())) {
    throw new Error('source_spec.spec_id must be a non-empty string');
  }
  return { specPath, specSha, specId: specId ?? path.basename(specPath, '.json') };
}

export function mapReturnStatus({ task, result, envelope } = {}) {
  const state = envelope ? envelope.status : null;
  if (state === 'SUCCEEDED' || state === 'VERIFIED') return 'done';
  if (state === 'FAILED') {
    return task && task.state === 'REJECTED' ? 'rejected_needs_approval' : 'failed';
  }
  if (state === 'UNKNOWN') return 'failed';
  if (state) throw new Error(`cannot export non-terminal canal 2 return state: ${state}`);
  // Fallback when no envelope was supplied: map persisted result/task state.
  if (task && task.state === 'REJECTED') return 'rejected_needs_approval';
  if (task && task.state === 'COMPLETED' && result && result.status === 'succeeded') return 'done';
  if (!result) throw new Error('cannot export: task has no persisted result yet');
  if (result.status === 'succeeded') return 'done';
  return 'failed';
}

function buildSummary({ mappedStatus, task, result, envelope, override }) {
  if (typeof override === 'string' && override.trim()) {
    return redactSecrets(override.trim()).slice(0, 500);
  }
  const error = result && result.error ? String(result.error) : '';
  if (mappedStatus === 'rejected_needs_approval') {
    return redactSecrets(`Spec rejeitada pela policy local do AIO Agent Bridge: ${error || 'autorizacao/politica negou a execucao'}`).slice(0, 500);
  }
  const outputFirst = result && result.output
    ? String(result.output).split(/\r?\n/).map((l) => l.trim()).find(Boolean) || ''
    : '';
  if (mappedStatus === 'done') {
    const base = outputFirst || `Task ${task.id} executada no canal 2 (ORCA_LOCAL) via AIO Agent Bridge (${task.executor}).`;
    return redactSecrets(base).slice(0, 500);
  }
  const base = error || outputFirst || `Task ${task.id} terminou com ${(envelope && envelope.status) || (result && result.status) || 'erro'} no canal 2 (ORCA_LOCAL).`;
  return redactSecrets(base).slice(0, 500);
}

/**
 * Pure mapping: task + result (+ optional G3 envelope) -> result@1 JSON object.
 * Requires spec metadata (task.source_spec or overrides) and a terminal state.
 */
export function buildGptResult({ task, result, envelope = null, spec = {}, summary = null, specSha = null } = {}) {
  if (!task || typeof task !== 'object') throw new Error('task is required');
  const ref = resolveSpecReference({ task, overrides: { ...spec, specSha: specSha ?? spec.specSha ?? spec.spec_sha } });
  if (!ref.specSha) throw new Error('spec_sha is required (source_spec.spec_sha or resolved from git)');
  if (!result && !envelope && task.state !== 'REJECTED') throw new Error('result or envelope is required');
  const env = envelope || createReturnEnvelope({ task, result });
  const mappedStatus = mapReturnStatus({ task, result, envelope: env });
  if (!RESULT_STATUSES.includes(mappedStatus)) throw new Error(`invalid mapped status: ${mappedStatus}`);
  const sha8 = ref.specSha.slice(0, 8);
  const specBase = path.basename(ref.specPath, '.json');
  const artifactMd = `results/${specBase}-${sha8}.md`;
  const startedAt = normalizeIso(result && result.started_at, normalizeIso(task.created_at, new Date().toISOString()));
  const finishedAt = normalizeIso(
    (envelope && envelope.at) || (result && result.finished_at) || task.updated_at,
    new Date().toISOString(),
  );
  const outputText = result && typeof result.output === 'string' ? redactSecrets(result.output) : '';
  const errorText = result && result.error ? redactSecrets(String(result.error)) : null;
  const payload = {
    schema: RESULT_SCHEMA,
    spec_id: ref.specId,
    spec_path: ref.specPath,
    spec_sha: ref.specSha,
    delivery_id: redactSecrets(`canal2-${task.idempotency_key || task.id}`),
    status: mappedStatus,
    summary: buildSummary({ mappedStatus, task, result, envelope: env, override: summary }),
    evidence: redactAny({
      channel: 'orca_local',
      task_id: task.id,
      correlation_id: env.correlation_id || task.correlation_id || task.id,
      return_status: env.status,
      idempotency_key: task.idempotency_key || null,
      executor: task.executor || null,
      result_status: result ? result.status : null,
      exit_code: result && result.exit_code !== undefined ? result.exit_code : null,
      session_id: result ? result.session_id ?? null : null,
      error: errorText,
      output_excerpt: outputText.length > 2000 ? `${outputText.slice(0, 2000)}...` : outputText,
    }),
    artifacts: [artifactMd],
    executor: `Orca/AIO Agent Bridge (ORCA_LOCAL, executor=${task.executor || 'unknown'})`,
    started_at: startedAt,
    finished_at: finishedAt,
  };
  return { payload, ref, sha8, specBase, jsonFile: `results/${specBase}-${sha8}.json`, mdFile: artifactMd };
}

export function renderGptResultMarkdown({ payload, task, result }) {
  const evidence = payload.evidence || {};
  const bullets = Object.entries(evidence)
    .map(([k, v]) => `- ${k}: \`${typeof v === 'string' ? v.replace(/`/g, "'").replace(/\r?\n/g, ' ') : JSON.stringify(v)}\``)
    .join('\n');
  const pendencies = payload.status === 'done'
    ? '- Nenhuma pendencia registrada pelo canal 2.'
    : `- Resultado nao concluido (${payload.status}): ${evidence.error || 'ver evidencia acima'}. Retentativa, se necessaria, exige nova spec (novo sha) e aprovacao.`;
  const md = [
    `# ${payload.spec_id} - resultado (canal 2 ORCA_LOCAL)`,
    '',
    '## Resultado',
    `${payload.status} (task ${task.id}, executor ${task.executor || 'unknown'})`,
    '',
    '## Resumo',
    payload.summary,
    '',
    '## Evidencias',
    bullets,
    '',
    '## Pendencias',
    pendencies,
    '',
  ].join('\n');
  return redactSecrets(md);
}

function runGit(repoDir, args) {
  return spawnSync('git', args, { cwd: repoDir, encoding: 'utf8', timeout: 60000 });
}

export function resolveSpecShaFromRepo(repoDir, specPath) {
  for (const ref of ['origin/main', 'HEAD']) {
    const r = runGit(repoDir, ['log', '-1', '--format=%H', ref, '--', specPath]);
    if (r.status === 0 && /^[0-9a-f]{40}$/.test((r.stdout || '').trim())) return r.stdout.trim();
  }
  throw new Error(`could not resolve spec sha for ${specPath} in ${repoDir}`);
}

function runAppendStatus(repoDir, args) {
  return spawnSync(process.execPath, [path.join(repoDir, 'scripts', 'append-status.mjs'), ...args], {
    cwd: repoDir,
    encoding: 'utf8',
    timeout: 60000,
  });
}

/**
 * Export a terminal canal-2 task into the gpt-openbot-bridge repo.
 * Idempotent: if the (spec_path, spec_sha8) pair is already in STATUS.md,
 * no file is rewritten and { alreadyExported: true } is returned.
 */
export function exportGptResult({
  dataDir,
  bridgeRepoDir,
  task,
  result,
  envelope = null,
  overrides = {},
  summary = null,
  dryRun = false,
} = {}) {
  if (!bridgeRepoDir) throw new Error('bridgeRepoDir is required (gpt-openbot-bridge checkout)');
  const repoDir = path.resolve(bridgeRepoDir);
  if (!fs.existsSync(path.join(repoDir, 'scripts', 'append-status.mjs'))) {
    throw new Error(`not a gpt-openbot-bridge checkout (missing scripts/append-status.mjs): ${repoDir}`);
  }
  if (!fs.existsSync(path.join(repoDir, 'agents', 'specs'))) {
    throw new Error(`missing agents/specs in ${repoDir}`);
  }
  const env = envelope || createReturnEnvelope({ task, result });
  const baseRef = resolveSpecReference({ task, overrides });
  const specSha = baseRef.specSha || resolveSpecShaFromRepo(repoDir, baseRef.specPath);
  if (!fs.existsSync(path.join(repoDir, baseRef.specPath))) {
    throw new Error(`spec not found in ${repoDir}: ${baseRef.specPath}`);
  }
  const { payload, jsonFile, mdFile } = buildGptResult({
    task,
    result,
    envelope: env,
    spec: { specPath: baseRef.specPath, specId: baseRef.specId, specSha },
    summary,
  });
  const markdown = renderGptResultMarkdown({ payload, task, result });
  const jsonText = `${JSON.stringify(payload, null, 2)}\n`;
  const filesArg = `${jsonFile},${mdFile}`;
  const statusArgs = [
    '--spec-path', payload.spec_path,
    '--status', payload.status,
    '--files', filesArg,
    '--spec-sha', payload.spec_sha,
    '--finished-at', payload.finished_at,
  ];
  const probe = runAppendStatus(repoDir, [...statusArgs, '--dry-run']);
  if (probe.status === 3) {
    const missing = [jsonFile, mdFile].filter((f) => !fs.existsSync(path.join(repoDir, f)));
    if (missing.length) {
      throw new Error(`STATUS already has pair ${payload.spec_path}@${specSha.slice(0, 8)} but files are missing: ${missing.join(', ')}`);
    }
    return { alreadyExported: true, payload, jsonFile, mdFile, status: 0 };
  }
  if (probe.status !== 0) {
    throw new Error(`append-status dry-run refused (exit ${probe.status}): ${(probe.stderr || probe.stdout || '').trim()}`);
  }
  if (dryRun) {
    return { dryRun: true, alreadyExported: false, payload, jsonFile, mdFile, jsonText, markdown };
  }
  const jsonAbs = path.join(repoDir, jsonFile);
  const mdAbs = path.join(repoDir, mdFile);
  for (const abs of [jsonAbs, mdAbs]) {
    if (fs.existsSync(abs)) throw new Error(`refusing to overwrite existing result file: ${path.relative(repoDir, abs)}`);
  }
  fs.mkdirSync(path.dirname(jsonAbs), { recursive: true });
  fs.writeFileSync(jsonAbs, jsonText, { encoding: 'utf8', flag: 'wx' });
  fs.writeFileSync(mdAbs, markdown, { encoding: 'utf8', flag: 'wx' });
  const appended = runAppendStatus(repoDir, statusArgs);
  if (appended.status === 3) {
    // Concurrent export won the race; our files are new but identical pair is
    // already indexed. Keep append-only semantics: report idempotent result.
    return { alreadyExported: true, payload, jsonFile, mdFile, status: 0 };
  }
  if (appended.status !== 0) {
    throw new Error(`append-status failed (exit ${appended.status}) after writing ${jsonFile} and ${mdFile}: ${(appended.stderr || appended.stdout || '').trim()}`);
  }
  return { alreadyExported: false, payload, jsonFile, mdFile, status: 0 };
}
