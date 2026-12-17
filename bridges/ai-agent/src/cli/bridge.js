#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FileStore } from '../store/store.js';
import { createPolicy } from '../policy/policy.js';
import { TaskService, ValidationError, TaskNotFoundError, InvalidStateError } from '../services/taskService.js';
import { MockRunner } from '../runners/mockRunner.js';
import { OpenCodeRunner } from '../runners/opencodeRunner.js';
import { OrcaRunner } from '../runners/orcaRunner.js';

const HELP = `Usage: ai-agent-bridge <command> [options]

Commands:
  init                          Create .bridge-policy.json (allows cwd) and the local data directory
  submit <task.json>            Validate contract + policy + filesystem capability, persist task (no execution)
  execute <taskId>              Execute an AUTHORIZED task once (never auto-retries)
  cancel <taskId> [--reason R]  Cancel CREATED/AUTHORIZED (terminal) or request cancellation of RUNNING (cross-process flag)
  status <taskId>               Print the persisted task
  result <taskId>               Print the persisted result
  events <taskId>               Print task events as JSON
  list                          List tasks
  reconcile [--older-than-ms N] Mark orphaned RUNNING tasks as UNKNOWN (no retry)

Environment:
  BRIDGE_DATA_DIR    Data directory (default: ./.bridge-data)
  BRIDGE_POLICY_PATH Policy file (default: ./.bridge-policy.json if present)
  OPENCODE_BIN       OpenCode executable path/name (default: opencode)

Exit codes: 0 ok | 1 execution finished non-completed | 2 usage/validation/not-found | 3 policy denied on submit`;

function loadPolicy(cwd) {
  const policyPath = process.env.BRIDGE_POLICY_PATH || path.join(cwd, '.bridge-policy.json');
  if (fs.existsSync(policyPath)) {
    const raw = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
    return createPolicy({
      allowedDirs: raw.allowedDirs || [],
      executors: raw.executors || ['opencode', 'mock', 'orca'],
      operations: raw.operations || ['inspect', 'run_tests', 'edit', 'custom'],
      maxTimeoutMs: raw.maxTimeoutMs || 900000,
      maxAuthAgeMs: raw.maxAuthAgeMs ?? null,
    });
  }
  return createPolicy({ allowedDirs: [cwd] });
}

function buildService(cwd) {
  const dataDir = process.env.BRIDGE_DATA_DIR || path.join(cwd, '.bridge-data');
  const store = new FileStore(dataDir);
  const policy = loadPolicy(cwd);
  const runners = {
    mock: new MockRunner(),
    opencode: new OpenCodeRunner({ binary: process.env.OPENCODE_BIN || undefined }),
    orca: new OrcaRunner(),
  };
  return new TaskService({ store, policy, runners });
}

async function main(argv) {
  const cwd = process.cwd();
  const [command, ...rest] = argv;

  if (!command || command === '--help' || command === '-h' || command === 'help') {
    console.log(HELP);
    return command ? 0 : 2;
  }

  const service = buildService(cwd);

  try {
    if (command === 'init') {
      const policyPath = process.env.BRIDGE_POLICY_PATH || path.join(cwd, '.bridge-policy.json');
      if (!fs.existsSync(policyPath)) {
        const policy = {
          allowedDirs: [cwd],
          executors: ['opencode', 'mock', 'orca'],
          operations: ['inspect', 'run_tests', 'edit', 'custom'],
          maxTimeoutMs: 900000,
          maxAuthAgeMs: null,
        };
        fs.writeFileSync(policyPath, `${JSON.stringify(policy, null, 2)}\n`, 'utf8');
        console.log(`wrote ${policyPath}`);
      } else {
        console.log(`policy already exists: ${policyPath}`);
      }
      return 0;
    }

    if (command === 'submit') {
      const file = rest[0];
      if (!file) { console.error('submit requires <task.json>'); return 2; }
      const input = JSON.parse(fs.readFileSync(path.resolve(cwd, file), 'utf8'));
      const { task, verdict } = service.submit(input);
      console.log(JSON.stringify({ task_id: task.id, state: task.state, allowed: verdict.allowed, reasons: verdict.reasons }, null, 2));
      return verdict.allowed ? 0 : 3;
    }

    if (command === 'execute') {
      const taskId = rest[0];
      if (!taskId) { console.error('execute requires <taskId>'); return 2; }
      const { task, result } = await service.execute(taskId);
      console.log(JSON.stringify({ task_id: task.id, state: task.state, result_status: result.status, session_id: result.session_id, exit_code: result.exit_code }, null, 2));
      return task.state === 'COMPLETED' ? 0 : 1;
    }

    if (command === 'cancel') {
      const taskId = rest[0];
      if (!taskId) { console.error('cancel requires <taskId>'); return 2; }
      const reasonIdx = rest.indexOf('--reason');
      const reason = reasonIdx >= 0 ? (rest[reasonIdx + 1] || null) : null;
      if (reasonIdx >= 0 && !rest[reasonIdx + 1]) { console.error('cancel --reason requires a value'); return 2; }
      const out = service.cancel(taskId, { reason });
      console.log(JSON.stringify({ task_id: out.task.id, state: out.task.state, cancel_requested: out.cancel_requested, scope: out.scope }, null, 2));
      return 0;
    }

    if (command === 'status') {
      const taskId = rest[0];
      if (!taskId) { console.error('status requires <taskId>'); return 2; }
      console.log(JSON.stringify(service.getTask(taskId), null, 2));
      return 0;
    }

    if (command === 'result') {
      const taskId = rest[0];
      if (!taskId) { console.error('result requires <taskId>'); return 2; }
      const result = service.getResult(taskId);
      if (!result) { console.error(`no result persisted for task ${taskId}`); return 2; }
      console.log(JSON.stringify(result, null, 2));
      return 0;
    }

    if (command === 'events') {
      const taskId = rest[0];
      if (!taskId) { console.error('events requires <taskId>'); return 2; }
      console.log(JSON.stringify(service.listEvents(taskId), null, 2));
      return 0;
    }

    if (command === 'list') {
      console.log(JSON.stringify(service.listTasks(), null, 2));
      return 0;
    }

    if (command === 'reconcile') {
      const idx = rest.indexOf('--older-than-ms');
      let olderThanMs = 0;
      if (idx >= 0) {
        olderThanMs = Number(rest[idx + 1]);
        if (!Number.isFinite(olderThanMs) || olderThanMs < 0) { console.error('reconcile --older-than-ms requires a finite number >= 0'); return 2; }
      }
      const out = service.reconcile({ olderThanMs });
      console.log(JSON.stringify({ reconciled: out.reconciled.map((t) => ({ task_id: t.id, state: t.state })) }, null, 2));
      return 0;
    }

    console.error(`unknown command: ${command}`);
    console.error(HELP);
    return 2;
  } catch (err) {
    if (err instanceof ValidationError) {
      console.error(`invalid task contract: ${err.errors.join('; ')}`);
      return 2;
    }
    if (err instanceof TaskNotFoundError || err instanceof InvalidStateError) {
      console.error(err.message);
      return 2;
    }
    throw err;
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main(process.argv.slice(2))
    .then((code) => { process.exit(typeof code === 'number' ? code : 0); })
    .catch((err) => { console.error(`Error: ${err && err.message ? err.message : err}`); process.exit(1); });
}

export { main };
