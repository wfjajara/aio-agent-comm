#!/usr/bin/env node
// Canal 2 -> gpt-openbot-bridge adapter CLI.
//
//   node scripts/export-gpt-result.mjs <taskId> --bridge-repo <gpt-openbot bridge dir> [options]
//
// Options:
//   --bridge-repo <dir>   gpt-openbot-bridge checkout (or env GPT_BRIDGE_REPO_DIR)
//   --spec-path <path>    override source_spec.spec_path
//   --spec-sha <sha>      override source_spec.spec_sha
//   --spec-id <id>        override source_spec.spec_id
//   --summary <text>      override result@1 summary (max 500 chars)
//   --dry-run             validate + print JSON/Markdown; write nothing
//   --no-event            skip channel-events.jsonl observability event
//
// Env: BRIDGE_DATA_DIR (default ./.bridge-data), GPT_BRIDGE_REPO_DIR.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FileStore } from '../src/store/store.js';
import { emitReturn, appendChannelEvent } from './return-result.mjs';
import { exportGptResult } from '../src/adapters/gptOpenbotBridge.js';

export async function runExport({
  dataDir,
  bridgeRepoDir,
  taskId,
  overrides = {},
  summary = null,
  dryRun = false,
  emitEvent = true,
} = {}) {
  const store = new FileStore(dataDir);
  const task = store.getTask(taskId);
  if (!task) throw new Error(`task not found: ${taskId}`);
  const result = store.getResult(taskId);
  // Policy-rejected tasks are terminal at submit (no runner execution, no
  // persisted result); they still map to rejected_needs_approval.
  if (!result && task.state !== 'REJECTED') throw new Error(`no result persisted for task ${taskId}`);
  const envelope = await emitReturn({ dataDir, taskId, env: {} });
  const out = exportGptResult({
    dataDir,
    bridgeRepoDir,
    task,
    result,
    envelope,
    overrides,
    summary,
    dryRun,
  });
  if (!dryRun && emitEvent && !out.alreadyExported) {
    appendChannelEvent(dataDir, {
      event: 'gpt_result.exported',
      task_id: task.id,
      correlation_id: envelope.correlation_id,
      state: envelope.status,
      spec_path: out.payload.spec_path,
      spec_sha: out.payload.spec_sha,
      json_file: out.jsonFile,
      md_file: out.mdFile,
    });
  }
  return { out, envelope };
}

function parseArgs(argv) {
  const opts = { overrides: {} };
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--bridge-repo') opts.bridgeRepoDir = argv[++i];
    else if (a === '--spec-path') opts.overrides.specPath = argv[++i];
    else if (a === '--spec-sha') opts.overrides.specSha = argv[++i];
    else if (a === '--spec-id') opts.overrides.specId = argv[++i];
    else if (a === '--summary') opts.summary = argv[++i];
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--no-event') opts.emitEvent = false;
    else rest.push(a);
  }
  return { opts, rest };
}

async function main() {
  const { opts, rest } = parseArgs(process.argv.slice(2));
  const taskId = rest[0];
  if (!taskId) {
    console.error('usage: export-gpt-result.mjs <taskId> --bridge-repo <gpt-openbot bridge dir> [--dry-run]');
    process.exit(2);
  }
  const dataDir = process.env.BRIDGE_DATA_DIR || path.join(process.cwd(), '.bridge-data');
  const bridgeRepoDir = opts.bridgeRepoDir || process.env.GPT_BRIDGE_REPO_DIR;
  if (!bridgeRepoDir) {
    console.error('Set --bridge-repo or GPT_BRIDGE_REPO_DIR to the gpt-openbot bridge checkout (aio-agent-comm/bridges/gpt-openbot).');
    process.exit(2);
  }
  const { out } = await runExport({
    dataDir,
    bridgeRepoDir,
    taskId,
    overrides: opts.overrides,
    summary: opts.summary,
    dryRun: opts.dryRun,
    emitEvent: opts.emitEvent !== false,
  });
  if (out.dryRun) {
    console.log(out.jsonText);
    console.error(`--- ${out.mdFile} ---\n${out.markdown}`);
    return;
  }
  console.log(JSON.stringify({
    task_id: taskId,
    already_exported: out.alreadyExported,
    status: out.payload.status,
    json_file: out.jsonFile,
    md_file: out.mdFile,
    spec_path: out.payload.spec_path,
    spec_sha: out.payload.spec_sha,
  }, null, 2));
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((err) => { console.error(`Error: ${err && err.message ? err.message : err}`); process.exit(1); });
}
