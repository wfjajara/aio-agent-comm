# AI Agent Bridge

Local-first, agent-agnostic bridge that executes tasks through versioned
contracts, explicit authorization, and pluggable runners. The core knows
nothing about any specific agent: adapters (runners) implement one small
interface, and the first adapter is **OpenCode via CLI subprocess**.
Orca is the intended first execution environment (worktrees/supervision);
the bridge itself is runtime-independent.

**Status: v0.1** - contracts, policy, local store, MockRunner and the
OpenCodeRunner are implemented and unit-tested (`node --test`, stdlib only,
zero external dependencies). See
[`docs/operations/IMPLEMENTATION-STATUS.md`](docs/operations/IMPLEMENTATION-STATUS.md)
for the implemented/tested/verified matrix and what remains pending.

## Quickstart

**Prerequisite:** Node.js ≥ 20 (`.nvmrc` pins 20; CI matrix runs 20/22).

```bash
# from a directory you want the bridge to be allowed to operate in
node src/cli/bridge.js init          # writes .bridge-policy.json (allows cwd)

cat > task.json <<'JSON'
{
  "project_id": "my-project",
  "workspace_dir": "/absolute/path/to/my-project",
  "operation": "inspect",
  "prompt": "Summarize the repository structure.",
  "executor": "mock",
  "filesystem": { "access": "read" },
  "limits": { "timeout_ms": 60000 },
  "authorization": {
    "decision": "approved",
    "authorized_by": "you",
    "authorized_at": "2026-12-11T00:00:00Z"
  }
}
JSON

node src/cli/bridge.js submit task.json   # validates contract + policy, persists (no execution)
node src/cli/bridge.js execute <taskId>   # executes exactly once, never auto-retries
node src/cli/bridge.js cancel <taskId>    # cancel pre-execution (terminal) or flag a RUNNING task (cross-process, polled by executor)
node src/cli/bridge.js status <taskId>
node src/cli/bridge.js result <taskId>
node src/cli/bridge.js events <taskId>
node src/cli/bridge.js list                          # list persisted tasks
node src/cli/bridge.js reconcile [--older-than-ms N] # orphaned RUNNING -> UNKNOWN (no retry)
```

PowerShell (Windows): use `Set-Content task.json ...` instead of the heredoc and run the
same `node C:\path\to\ai-agent-bridge\src\cli\bridge.js ...` commands from the target
directory. `.env` is **not** auto-loaded (zero deps) — export variables in the shell, e.g.
`$env:OPENCODE_BIN = "opencode"`.

Use `"executor": "opencode"` to run through the installed OpenCode CLI
(configure the binary with `OPENCODE_BIN` if it is not on `PATH`).

`filesystem.access` is `"read"` by default (omitting it - including legacy
tasks - means read-only). Write access requires *both*
`"access": "read_write"` **and** `"filesystem.read_write"` inside
`authorization.approved_capabilities`; a generic approval is never enough.
For OpenCode, the effective tool permissions are forced per run and verified
before execution (shell/external actions stay denied in both modes) - see
[`docs/security/SECURITY-MODEL.md`](docs/security/SECURITY-MODEL.md).

## Layout

```
src/contracts/   versioned task/result/event contracts + task state machine
src/policy/      local authorization policy (allowlisted dirs/executors/operations)
src/store/       local JSON/JSONL persistence (tasks, results, events, sessions)
src/runners/     Runner interface, MockRunner, OpenCodeRunner (spawn argv, shell:false)
src/services/    TaskService: submit -> policy -> authorize -> execute (once)
src/cli/         bridge.js command line interface
tests/           node:test suites (contracts, policy, store, runners, service, cli)
docs/            indexed docs (architecture, operations, security, reports)
scripts/         verification / maintenance scripts
```

## Security invariants (summary)

- No task arrives executable: contract validation **and** policy authorization (explicit approver + date, allowlisted directory/executor/operation, filesystem capability) are both required before execution. `read_write` needs specific capability approval and `edit` without it is denied at policy *and* execution time.
- OpenCode runs use `--standalone` with a bridge-forced permission envelope (verified pre-run via the binary's own effective config): read can never edit, read_write can only edit inside the workspace, and shell/push/external actions are denied either way. Never `--auto`.
- Runners are invoked with argument arrays via `spawn` (`shell: false`, execFile-style) - prompts are never interpolated into a shell. The OpenCode adapter never passes `--auto`.
- Timeouts kill the whole process tree; unknown outcomes are terminal and **never auto-retried**.
- No tokens, passwords or credentials are logged or persisted; runner output is secret-redacted before storage.
- Local-first only in v0.1: no public endpoint, tunnel, webhook or external relay.

Details: [`docs/security/SECURITY-MODEL.md`](docs/security/SECURITY-MODEL.md).
Design rationale: [`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md).

## Documentation

- [Docs index](docs/README.md)
- [Implementation status / verified matrix](docs/operations/IMPLEMENTATION-STATUS.md)
- [Environment baseline](docs/operations/env-baseline.md)
- [Verification](docs/operations/verification.md)
- [Backlog / pending](docs/operations/backlog.md)
- [AIOX runtime policy](docs/operations/aiox-runtime.md)
- [Release / versioning policy](docs/operations/release-policy.md)
- [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md)

## Verification

```bash
npm test                  # unit tests (node --test, no deps)
npm run check             # zero-dep syntax gate (node --check over own JS)
node scripts/verify.mjs   # smoke + structure checks
```

## Known limitations (v0.1)

See [Implementation status](docs/operations/IMPLEMENTATION-STATUS.md#known-limitations-v01) and [Backlog](docs/operations/backlog.md).
