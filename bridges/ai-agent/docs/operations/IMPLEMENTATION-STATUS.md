# Implementation Status — AI Agent Bridge v0.1

Last updated: 2026-12-13 (cross-process cancel, zero-dep `npm run check`, release policy; hardening: store lock, reconcile, auth expiry).

## Delivered (implemented)

| # | Deliverable | Where |
|---|---|---|
| 1 | Versioned task contract (v1.0) + factory/validator | `src/contracts/task.js` |
| 2 | Versioned result + event contracts (v1.0) | `src/contracts/result.js` |
| 3 | Task state machine (9 states, legal transitions only) | `src/contracts/stateMachine.js` |
| 4 | Local authorization policy (approver/date, allowlists, timeout cap) | `src/policy/policy.js` |
| 5 | Scope validation by project + allowed directory | `src/policy/policy.js` (`isWithinDir`, `evaluateTask`) |
| 6 | Local persistence (tasks/results/events/sessions, atomic writes) | `src/store/store.js` |
| 7 | Universal Runner interface (`run(ctx) -> result`, abort-aware) | `src/runners/runner.js` |
| 8 | MockRunner (success/fail/unknown/hang behaviors, call recording) | `src/runners/mockRunner.js` |
| 9 | OpenCodeRunner via `execFile` argv (timeout tree-kill, JSON/NDJSON capture, session extraction, no `--auto`, no retry, `--standalone` + explicit `--agent`) | `src/runners/opencodeRunner.js` |
| 10 | Structured logs (JSONL events per task) + security documentation | `src/services/taskService.js`, `docs/security/SECURITY-MODEL.md` |
| 11 | Filesystem capabilities: declared `filesystem.access` (default `read`, legacy-compatible), specific `filesystem.read_write` approval, policy + execution-time guards, canonical workspace containment | `src/contracts/task.js`, `src/policy/policy.js`, `src/services/taskService.js` |
| 12 | Effective OpenCode permission enforcement: per-run inline config (`OPENCODE_CONFIG_CONTENT` + `OPENCODE_DISABLE_PROJECT_CONFIG=1`, child env only, no temp files), deny-by-default envelope + hard-deny policies, fail-closed pre-run verification via `debug agents --standalone` | `src/runners/opencodeRunner.js` |
| — | TaskService orchestration (submit  -  policy  -  execute once  -  terminal state/result/session/events) | `src/services/taskService.js` |
| — | CLI (`init/submit/execute/cancel/status/result/events/list/reconcile`, exit codes 0/1/2/3) | `src/cli/bridge.js` |
| 13 | Cross-process cancellation: persistent flag (`cancel/<taskId>.json`, atomic write, kept as audit record); pre-execution cancel is terminal CANCELLED with persisted result/event; RUNNING cancel observed by the executor's 250ms flag poll (plus direct abort in-process); CLI `cancel <taskId>` | `src/store/store.js`, `src/services/taskService.js`, `src/cli/bridge.js`, `src/contracts/stateMachine.js` |

## Tested (automated, `node --test` — 81/81 passing)

- Contracts: defaults, valid task, authorization/operation/path/timeout/prompt rejections, state machine legality, result/event validators (`tests/contracts.test.js`)
- Policy: allowlist inside/outside/traversal/sibling-prefix, executor/operation denials, timeout cap, missing approval (`tests/policy.test.js`)
- Store: roundtrips, listing order, unsafe-id rejection, atomic-write cleanliness (`tests/store.test.js`)
- Runners: MockRunner behaviors incl. abort; OpenCodeRunner argv contract (prompt as single argv, no `--auto`, flags passthrough), session extraction, exit/timeout/abort/unparseable mapping, `OPENCODE_BIN` handling (`tests/runners.test.js`)
- Service: invalid contract not persisted, policy-denied REJECTED without runner calls, happy path with persisted result+session+event sequence, FAILED/TIMEOUT/UNKNOWN terminals with exactly one runner call, unregistered executor, missing task (`tests/service.test.js`)
- CLI: init policy, submit - execute - status/result/events roundtrip via mock executor, outside-allowlist submit exits 3 persisted as REJECTED, usage errors exit 2 (`tests/cli.test.js`)
- Filesystem capabilities: legacy task without capability stays read; explicit `read` accepted; `read_write` without specific approval denied (policy + service never calls runner); `read_write` with `filesystem.read_write` approval accepted; `edit`+`read` denied; invalid capability/malformed `approved_capabilities` denied; OpenCodeRunner read vs read_write child-env config (deny-edit vs workspace-only edit, shell/push/external/web/subagent denied in both), unverifiable config blocks before run spawn, invalid capability spawns nothing, no temp files and no parent-env/workspace/global-config changes (`tests/contracts.test.js`, `tests/policy.test.js`, `tests/runners.test.js`, `tests/service.test.js`)

## Verified vs. not verified

- **Verified:** all of the above via the automated suite (`node --test`, 81/81 passing after the 2026-12-13 maintenance round; 71/71 before it, 63/63 on 2026-12-12) on this machine (Node stdlib only, no network, no model credits consumed — OpenCodeRunner tests use an injected fake spawner).
- Hardening: store lock serialization, orphaned RUNNING `reconcile` → UNKNOWN, `maxAuthAgeMs` auth-expiry denial (`tests/hardening.test.js`).
- Cancellation + E2E-derived runner hardening: pre-execution terminal cancel (runner never called), cross-process flag abort observed from a second service instance over the same store, in-process abort, terminal/missing cancel rejection, CREATED/AUTHORIZED→CANCELLED legality (`tests/cancel.test.js`); real `defaultSpawner` child-stdin EOF and timeout-converted error text (`tests/runner-hardening.test.js`); `npm run check` syntax-gate smoke (`tests/check-syntax.test.js`).
- **Verified (filesystem enforcement, real binary, no model):** with the installed OpenCode v2.4.5, `debug config/agents --standalone` proved that (a) env-delivered config is ignored by the shared service but honored under `--standalone`, (b) `OPENCODE_CONFIG_CONTENT` agent rules append after project-config rules (env deny wins over project allow by last-match), (c) `OPENCODE_DISABLE_PROJECT_CONFIG=1` removes project agent rules from the effective list, and (d) the runner's own pre-run verification passed for legacy-read, explicit-read and read_write against a workspace containing a hostile `opencode.json` (allow-all edit/shell/external_directory for `build`) — with the `run` call intercepted, so no provider was contacted. Declared capability ≠ specific approval ≠ internal policy AUTHORIZED ≠ effective OpenCode permission ≠ verified real-world write; only the first four are established here.
- **E2E real attempted 2026-12-13 (authorized; 5 tasks, each single-shot, no retries of the same task):** (1) default model, 300s — TIMEOUT with no output/session (verification passed; run phase silent for ~270s, precise cause unpinned); (2) `anthropic/claude-haiku-4-5`, verify cap 30s — FAILED fail-closed: cold `debug agents --standalone` exceeded the cap (measured ~56s bare on this box), model never called; (3) haiku, cap 120s — FAILED fail-closed: that spawn returned a permissive effective-permission list without the bridge envelope, model never called; (4) haiku — full chain live (verification passed, session `ses_d8df…` created/persisted) then provider rejected: Anthropic HTTP 400 "credit balance is too low"; (5) `deepseek/deepseek-flash` — same chain live, DeepSeek HTTP 402 "Insufficient Balance". **Proven live:** contract→policy→verifiable-config gate (pass and fail-closed)→spawn→session→provider response→persisted result/events. **Not verified:** a successful generation/read by a real model (blocked by provider account balance on Anthropic+DeepSeek, not by bridge code) and therefore end-to-end confined-write claims remain unmade. Fixes derived from the campaign: child stdin ignored in the spawner, timeout error text, verify cap 30s→120s. Next E2E step: fund one provider account (or confirm a funded Copilot/OpenCode-plan route), then a single fresh task.
- **Not verified (explicit):** Orca supervision of bridge tasks (no Orca adapter in v0.1 by design; contract defined in ADR-0002); installer/global-link behavior of the `bin` entry (code path is exercised via `node src/cli/bridge.js` in tests).

## Known limitations (v0.1)

- Cancellation of a RUNNING task depends on the executing process being alive to poll the persistent cancel flag (250ms) — or being the cancelling process itself. If the executor process died, the flag alone cannot stop anything; orphaned RUNNING tasks are reconciled to UNKNOWN via `TaskService.reconcile()` / CLI `reconcile` (no auto-resume, no retry). A cancel that races the RUNNING transition across processes is caught by the flag poll; the general cross-process read-modify-write race on task state remains (single-process assumption for orchestration).
- Store uses advisory per-task lockfiles to reduce concurrent write races (single-process assumption remains for higher-level orchestration).
- Authorization expiry windows are enforceable via policy `maxAuthAgeMs` (opt-in; default null keeps backward compatibility).
- Workspace containment canonicalizes through the nearest existing ancestor (realpath); non-existent remainders and hard links are lexical/residual (see SECURITY.md). OpenCode-side confinement depends on its own path normalization for relative resources.
- Shell is denied in both filesystem capabilities, so `run_tests` cannot execute commands through the OpenCode shell tool in this increment.
- Managed system/Console OpenCode config outranks the bridge envelope and cannot be rewritten by it; the pre-run verification detects widening of probed actions and blocks, but exotic unprobed patterns remain a residual risk. Plugins from the user's global config are trusted local code, not sandboxed.
- OpenCode JSON output parsing is tolerant (JSON or NDJSON; session-id keys searched recursively) because the exact `run --format json` envelope may evolve; exit 0 with unparseable output maps to `unknown`, never to silent success.

## Pending / future (explicitly out of v0.1)

- Relay ChatGPT  -  Orca and any external/webhook integration
- Headless `opencode serve` HTTP adapter (phase 2)
- Codex / Claude / Grok / Copilot runners
- Orca supervised-worker adapter (`orca orchestration worker-start/dispatch`) — contract defined in ADR-0002 (proposed, read-only v1); implementation gated on the ADR verification checklist
- Finer capability scoping beyond filesystem read/read_write (authorization expiry is implemented as opt-in `maxAuthAgeMs`)
- Deployment or hosted service of any kind
