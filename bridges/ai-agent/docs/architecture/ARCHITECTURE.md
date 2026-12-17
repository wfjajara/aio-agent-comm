# Architecture — AI Agent Bridge v0.1

## Context

This project is the first increment of the **AI Agent Bridge**: a local-first
facade through which other systems (initially Orca) can hand tasks to
heterogeneous coding agents without coupling to any one of them. A read-only
environment audit (OpenCode 2.4.5, Orca 1.4.304, Copilot/Codex/Claude/Grok
CLIs present) concluded that the safest first adapter is the OpenCode CLI
subprocess (`opencode run --format json`), behind a runner interface shared
by a deterministic MockRunner for tests.

## Principles

- **Agent-agnostic core:** contracts, policy, store and service depend only on the Runner interface, never on a vendor.
- **Runtime-independent & local-first:** plain files and processes on the developer machine; no server, tunnel or hosted component in v0.1.
- **Contracts over conventions:** tasks, results and events are versioned JSON (`contract_version/result_version = "1.0"`); tasks are validated at every boundary (`validateTask`), result/event shapes are constrained by their factories (`validateResult`/`validateEvent` exist for embedders but are not called internally).
- **Authorization is explicit and separate:** a syntactically valid task is still not executable until local policy approves it (approver + timestamp + allowlists).
- **Adapters are replaceable:** OpenCode is the first runner; Codex/Claude/Grok/Copilot runners and an HTTP/serve runner are future adapters behind the same interface.

## Modules and dependency direction

```
cli --> services --> contracts
               +--> policy
               +--> store
               +--> runners (interface)
contracts: task.js (schema+factory) · result.js (result/event contracts) · stateMachine.js
policy:    allowlisted dirs / executors / operations, max timeout, opt-in auth expiry (maxAuthAgeMs, default off)
store:     FileStore (.bridge-data/{tasks,results,events,sessions,cancel,.locks}, atomic JSON writes, safe ids)
runners:   runner.js (interface + redaction/session-id helpers)
           mockRunner.js (deterministic success/fail/unknown/hang behaviors)
           opencodeRunner.js (spawn argv, shell:false, timeout tree-kill, JSON/NDJSON capture)
services:  taskService.js (submit -> policy -> AUTHORIZED/REJECTED -> execute once -> terminal state)
cli:       bridge.js (init/submit/execute/cancel/status/result/events/list/reconcile; env BRIDGE_DATA_DIR, BRIDGE_POLICY_PATH, OPENCODE_BIN)
```

## Task contract (v1.0) — required fields

| Field | Rule |
|---|---|
| `contract_version` | exactly `"1.0"` |
| `id` | `[A-Za-z0-9_-]`, ≤128 chars (generated UUID when omitted) |
| `project_id` | non-empty string |
| `workspace_dir` | absolute path; must be inside a policy-allowed directory |
| `operation` | `inspect` \| `run_tests` \| `edit` \| `custom` |
| `prompt` | non-empty string, ≤100000 chars |
| `executor` | non-empty string (registry key; v0.1: `opencode`, `mock`) |
| `filesystem.access` | `"read"` \| `"read_write"`; **absent = `"read"`** (legacy v1.0 tasks stay read-only); invalid values fail validation. `"read_write"` also requires `authorization.approved_capabilities` containing `"filesystem.read_write"` — generic approval never grants write |
| `limits.timeout_ms` | integer 1..900000 (default 120000) |
| `limits.max_output_bytes` | positive integer (default 1048576) |
| `authorization.decision` | exactly `"approved"` |
| `authorization.authorized_by` | non-empty string (responsible human/service) |
| `authorization.authorized_at` | ISO-8601 date-time |
| `authorization.approved_capabilities` | optional array of capability strings; only specific names count (e.g. `"filesystem.read_write"`) |

Result contract: `{ result_version, task_id, executor, status, output, error, exit_code, session_id, started_at, finished_at }` with `status  -  succeeded|failed|timeout|cancelled|unknown`.
Event contract: `{ contract_version, task_id, type, at, payload }`, types `task.created|authorized|rejected|started|completed|failed|timeout|unknown|cancelled|reconciled` (append-only JSONL per task).

## State machine

```mermaid
stateDiagram-v2
  [*] --> CREATED
  CREATED --> AUTHORIZED: policy allows
  CREATED --> REJECTED: policy denies
  AUTHORIZED --> RUNNING: execute()
  RUNNING --> COMPLETED: runner succeeded
  RUNNING --> FAILED: runner failed / executor missing
  RUNNING --> TIMEOUT: limits.timeout_ms elapsed
  RUNNING --> UNKNOWN: outcome unconfirmable
  RUNNING --> CANCELLED: abort signal
  CREATED --> CANCELLED: cancel()
  AUTHORIZED --> CANCELLED: cancel()
```

Only the transitions above are legal; terminal states never transition again. **Execution is single-shot**: no automatic retry at any layer — an `UNKNOWN` outcome is terminal and must be investigated (e.g. by checking the upstream session), never blindly re-run. Cancellation: pre-execution (`CREATED`/`AUTHORIZED`) cancel is a terminal transition with persisted result/event; cancelling a `RUNNING` task writes a persistent flag (`cancel/<taskId>.json` in the store) that the executing process polls every 250ms and aborts on — so cancellation works across processes, not only in-memory — plus a direct abort when the cancelling process is the executor.

## Policy model

`evaluateTask(task, policy)` denies unless *all* hold: explicit approval (`decision/authorized_by/authorized_at`), `workspace_dir` inside an allowed root (canonicalized through the nearest existing ancestor via realpath — symlink/junction escapes rejected where verifiable; `..` and sibling-prefix escapes rejected lexically), executor and operation allowlisted, `timeout_ms` within policy max, opt-in authorization expiry (`maxAuthAgeMs` when configured — default `null` = off; expired or future `authorized_at` is denied), **and** the filesystem capability rules: valid `filesystem.access`; `read_write` only with the specific `filesystem.read_write` entry in `authorization.approved_capabilities`; operation `edit` only with `read_write` + specific approval (`custom` gets no exemption). The verdict carries the effective `filesystem_access` (absent = `read`). Contract validity and policy approval are independent gates (defense in depth), and `TaskService.execute` re-checks capability compatibility before invoking any runner, so persisted legacy/tampered `AUTHORIZED` tasks cannot execute an edit without `read_write`.

## Store layout (local-first persistence)

```
.bridge-data/
  tasks/<taskId>.json          full task documents (state transitions rewritten atomically)
  results/<taskId>.json        terminal result per task
  events/<taskId>.jsonl        append-only event log per task
  sessions/<taskId>.json       executor session id mapping for resume
  cancel/<taskId>.json         persistent cross-process cancel flag (audit record, kept after terminal)
  .locks/<taskId>.lock         advisory per-task write lock (stale timeout; transient)
```

Writes are atomic (temp file + rename); ids are validated against path traversal.

## Runner interface

```js
// ctx: { task, filesystemAccess, workspaceDir, sessionId|null, signal, timeoutMs }
// res: { status, output, error - , exitCode - , sessionId -  }
run(ctx) -> Promise<res>
```

Runners must honor `ctx.signal`, respect `timeoutMs`, never retry internally, and never return credential material (outputs are redacted again by the OpenCode adapter before returning).

## OpenCode adapter specifics

Filesystem capability is enforced *effectively*, not just declared (mechanism
verified against the installed OpenCode **v2.4.5** via its official
permissions/config/policies docs, the binary's recognized env vars, and
empirical `debug config/agents` probes):

- Invocation: `opencode run --format json --standalone --agent <agent> [--session <id>] [--model <provider/model>] [--] <prompt>` via `spawn` argv arrays (`shell: false`, execFile-style) — **never a shell**, **never `--auto`**. `--standalone` (private server per process) is required so the per-run env config is actually loaded; the shared background service ignores env changes made after it started (probed: markers absent without, present with). `--agent` is always explicit (`executor_options.agent` or `build`) so a widened `default_agent` is never inherited silently.
- Per-run effective config (child env only, no temp files, parent env untouched): `OPENCODE_CONFIG_CONTENT` = bridge-generated `{permissions, policies, agents}` and `OPENCODE_DISABLE_PROJECT_CONFIG=1` (probed: project `opencode.json` agent rules disappear from the effective list). Inherited `OPENCODE_CONFIG*` vars are replaced for the child. Inline content is the highest-precedence user/project source in 2.4.5: its agent rules append after global/project agent rules (probed with a conflicting project allow — env deny came later and won by last-match).
- Rule envelope (same list at top level — applies to every agent — and under `agents.<effectiveAgent>.permissions`): `*:* deny` first, then `read/glob/grep * allow`; in `read_write` also `edit * allow`, followed by absolute-path denies (`/*`, ` - :/*`), workspace re-allows (`<workspace>`, `<workspace>/*`), and `../*` denies; `.env*` read/edit denies (`.env.example` allowed) in both; finally explicit denies for `external_directory`, `shell` (both capabilities — write never grants shell/push/delete), `webfetch`, `websearch`, `subagent`, `skill`, `question`, `generate_image`, `execute`. Matching `tool.use` hard-deny policies + `mcp.use`/`skill.use` denies ride along (policies only ever tighten).
- Pre-run verification (fail closed): the runner spawns `debug agents --standalone` with the identical binary/env/cwd, parses the effective merged permissions of the selected agent, and evaluates last-match probes (shell/push/`rm`, external dir, web, subagent, `.env`, `../` escape, absolute outside path, workspace edit in read vs read_write, …). Missing agent, spawn error, timeout or any unexpected allow/ask blocks the run before the model is called. Opt-out exists only as an embedder constructor flag (`verifyConfig: false`); the CLI always verifies.
- Binary resolution: `OPENCODE_BIN` env (single executable path/name, no shell splitting) or `opencode` on PATH.
- Capture: stdout capped at `limits.max_output_bytes`, stderr capped at 64 KiB, both secret-redacted; timeout/abort kills the process tree (Windows `taskkill /T /F`, POSIX process-group SIGKILL).
- Session: resumed via `--session` when a previous session id is stored; new ids are extracted from structured output (JSON or NDJSON, keys `sessionID/sessionId/session_id`) and persisted by the service.
- Outcome mapping: exit 0 + parseable output → `succeeded`; exit 0 + unparseable → `unknown`; spawner timeout → `timeout`; external abort → `cancelled`; spawn failure/nonzero → `failed` (stderr tail as error). Unverifiable permissions or invalid capability → `failed` without spawning the run.

## Extension points (future, not in v0.1)

Relay ChatGPT - Orca, external webhooks, headless serve adapter (`opencode serve` HTTP API), Codex/Claude/Grok/Copilot runners, Orca supervised-worker adapter (`orca orchestration worker-start/dispatch`) — all behind the same Runner/contract surface. (Policy expiry is no longer future: opt-in `maxAuthAgeMs`, see Policy model above.) For the signed-HMAC relay transport specifically (transport retry vs. single-shot execution), see [ADR-0001](ADR-0001-hmac-relay-transport.md). For the Orca supervised-worker adapter contract, see [ADR-0002](ADR-0002-orca-adapter-contract.md).
