# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]
### Added
- Docs taxonomy (architecture/operations/reports/security), docs index, env baseline, backlog, verification and AIOX runtime policy.
- `scripts/verify.mjs` smoke/structure verification.
- CI workflow (GitHub Actions) running tests on push/PR.
- `.editorconfig`, `.nvmrc`, `CONTRIBUTING.md`, `LICENSE`.
- `TaskService.reconcile()` + CLI `reconcile` command for orphaned RUNNING tasks.
- Policy `maxAuthAgeMs` (opt-in auth expiry enforcement).
- Store advisory lock per task to reduce concurrent write races.
- `tests/hardening.test.js`.
- ADR-0001: signed-HMAC relay transport evaluated against the sibling `gpt-openbot-bridge` implementation; transport retry (503, idempotent by deliveryId) separated from single-shot execution. Proposed only — no code merged.
- ADR-0002: Orca supervised-worker adapter contract (`worker-start` with `--retry-request` idempotency replay, read-only v1 until worker permission enforcement is verifiable). Proposed only — no code merged.
- Cross-process cancellation: persistent cancel flag polled by the executing process (250ms), pre-execution terminal cancel with persisted result/event, CLI `cancel <taskId>`, `CREATED/AUTHORIZED -> CANCELLED` transitions.
- Zero-dep syntax gate: `npm run check` (`node --check` over own JS; `tsc --checkJs` evaluated and deferred to keep the project dependency-free).
- Security hardening (2026-12-13 maintenance): OpenCode child-env allowlist (unrelated parent-shell secrets no longer flow to the child); `.env` deny rules for `grep` in the permission envelope + pre-run probes; central secret redaction at persistence for all runners (JWT/AWS/Google/Slack/private-key/assignment/URL-password shapes); execute-time policy revalidation (current allowlists + `maxAuthAgeMs` expiry); option-injection guard for agent/model/session shapes; `max_output_bytes` hard cap 10 MiB.
- CLI robustness: `reconcile --older-than-ms` rejects invalid values (exit 2 instead of silently defaulting to 0); `cancel --reason <text>` persists the reason; `reconcile({now})` honors the injected clock and skips unparseable timestamps.
- Verification gates: `verify` now calls the syntax gate explicitly and guards reports dir/exception, docs-index links, tracked `.env`, duplicate ADR ids, and U+FFFD in living docs.
- Canal 2 -> GPT result adapter: optional `task.source_spec` reference, pure mapper + CLI `scripts/export-gpt-result.mjs` (`src/adapters/gptOpenbotBridge.js`) exporting `gpt-openbot-bridge/result@1` JSON/Markdown and appending the STATUS row through the bridge single-writer helper (idempotent, redacted, no overwrite).

### Changed
- README restructured; links updated to new docs layout.
- `.env.example` narrowed to variables actually used by the bridge.
- CLI init policy template includes `maxAuthAgeMs`.

### Fixed
- Lost-accent mojibake (`?` literals) repaired in Portuguese living docs (CONTRIBUTING, docs index, operations/*); `scripts/verify.mjs` now guards against recurrence.
- `.env.example` instructions corrected: the bridge does not auto-load `.env` (export vars in the shell).
- CI workflow hardened (dispatch, permissions, timeout, persist-credentials) and `.gitignore` credential patterns expanded.
- Mojibake/encoding issues in README and status/CLI text.
- Orphaned RUNNING tasks can now be reconciled to UNKNOWN (no retry).
- Authorization expiry can now be enforced when `maxAuthAgeMs` is configured.
- EOL drift (A4): own working-tree files renormalized to LF (index was already LF; drift was invisible to `git status`) and `scripts/verify.mjs` gained an LF-only guard over own text files.
- Real-OpenCode E2E campaign (2026-12-13): spawner now ignores child stdin (non-interactive runner); timeout-converted results carry a timeout error text; pre-run verification cap raised 30s→120s (cold standalone startup measured ~56s). E2E itself reached the provider live (sessions persisted) but generation is blocked by Anthropic/DeepSeek account balance — see IMPLEMENTATION-STATUS.

## [0.1.0] - 2026-12-11
### Added
- Initial v0.1: contracts, policy, store, runners (mock/opencode), service, CLI, tests.
- Filesystem capability model (`read` default, `read_write` with explicit approval).
- OpenCode effective-permission enforcement and pre-run verification.
