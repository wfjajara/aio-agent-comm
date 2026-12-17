# Security Model — AI Agent Bridge (Public Summary)

## Scope
AI Agent Bridge is a local-first, single-user tool. Tasks are submitted from local files and executed through locally installed agent command-line tools. This public summary describes the security intent at a high level; it is not a complete threat model or a certification.

## Public security principles
1. **Explicit authorization:** a task must be reviewed and explicitly approved before execution.
2. **Workspace boundaries:** execution is restricted to configured, allowlisted workspace locations.
3. **Least privilege:** tools and filesystem access should be limited to the minimum capabilities required for the task.
4. **Bounded execution:** runs use time limits and bounded output capture.
5. **No automatic retry:** uncertain or failed outcomes require a deliberate human decision before another run.
6. **Credential hygiene:** credentials must be supplied through local environment or an approved secret store; never commit credentials or include them in task documents and logs.
7. **Local data protection:** task prompts, outputs, and execution history are local operational data and should be protected and backed up appropriately.

## Current boundaries
The current design is intended for local, single-user operation. It does not claim to provide a hosted public API, multi-user authorization, remote execution, or a managed relay service.

## Implemented controls (2026-12-13 maintenance)
- **Child-env allowlist:** the OpenCode child receives only OS-essential variables plus AI-provider credential variables (`ANTHROPIC_*`, `OPENAI_*`, `AZURE_OPENAI_*`, `DEEPSEEK_*`, `OPENROUTER_*`, `GOOGLE_*`, `GEMINI_*`, `AWS_*`, `OLLAMA_*`, `OPENCODE_*`); unrelated parent-shell secrets (GitHub/Supabase/ClickUp/Vercel tokens, etc.) do not flow to the child. Custom providers whose keys use other env names must use OpenCode's own auth store.
- **`.env` grep deny:** the permission envelope denies `.env`-shaped resources for `read`, `glob` (path denies), `edit`, and `grep` (pattern denies), verified by pre-run probes (`grep .env`/`grep config/.env` must be deny). This binds our rule evaluation; whether the installed OpenCode version applies grep resources as file paths was probed separately — see backlog.
- **Central redaction:** runner output/error text is secret-redacted at persistence in `TaskService` for every runner (JWT, AWS/Google/Slack key shapes, private-key blocks, `key=value` assignments, URL passwords, bearer/GitHub/OpenAI tokens), not only in the OpenCode adapter.
- **Execute-time policy revalidation:** `execute()` re-evaluates the current policy (allowlists, canonical workspace, opt-in `maxAuthAgeMs` expiry) before invoking the runner; a verdict change since submit blocks execution with a `failed` result, runner never called.
- **Option-injection guard:** `agent`/`model`/`session` values must match strict shapes (no leading dash, bounded charset/length) or the run is refused before spawning.
- **Bounded output:** contract hard cap `limits.max_output_bytes ≤ 10 MiB` (10,485,760), enforced in validation and clamped again in the runner.
- **Cross-process cancel:** persistent flag (`cancel/<taskId>.json`, atomic write, audit record) polled every 250 ms by the executor; pre-execution cancel is terminal with persisted result/event.

## Reporting and limitations
This document is a high-level public summary, not a complete security assessment. Security properties depend on the local machine, CLI providers, operating-system permissions, configuration, and the user's handling of credentials and task data.

Detailed internal threat-model notes, implementation review, and operational security evidence are retained in the private AIO security archive. No credentials or secret values belong in this repository.
