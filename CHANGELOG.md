# Changelog

All notable changes to this project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
This repository has no tags or releases yet; entries below are backfilled
from git history headlines only.

## [Unreleased]

### Added
- Bridge return contract v1 (2026-12-13): result@1 schema, JSON+summary
  pair per result, append-only `results/STATUS.md` index seeded with the
  six legacy results, free-GPT loop protocol (`docs/operations/gpt-loop.md`)
  and Orca commander protocol (`docs/operations/orca-commander.md`);
  local gate now also parses every `results/*.json`, checks STATUS
  indexing and result@1 fields/status enum.
- Structure wave (P0/P1 adapted): docs index, operations docs (backlog,
  verification, env-baseline, aiox-runtime), architecture doc, formal
  2026-12-12 inventory/audit/review report, CHANGELOG, LICENSE,
  .editorconfig/.nvmrc/.gitattributes, `scripts/verify.mjs` local gate,
  minimal root `package.json` (`npm test` / `npm run verify`).
- `.github/dependabot.yml` (grouped weekly: root, vendored `.aiox-core`,
  health-dashboard, github-actions) and `.github/CODEOWNERS` already present.

### Fixed
- Manual replay (`workflow_dispatch`) of `openbot-spec.yml` was a silent
  no-op / git error on empty `before`; empty and all-zeros `before` now both
  mean "send every current spec".
- Webhook fetch now bounded per attempt (10s `AbortSignal.timeout`) so a hung
  endpoint cannot consume the whole job.
- Test workflow now also triggers on push to `main` affecting bridge paths,
  validates spec JSON via the local gate, and supports manual dispatch.
- `.env.example` annotated: bridge reads `OPENBOT_WEBHOOK_URL/SECRET` only
  from Actions secrets; the generic AIOX keys below are tooling, not runtime.
- `.gitignore` credential patterns expanded (`.env.*` except example,
  `.npmrc`, `credentials.json`, `id_rsa*`, `openbot-failed-events.json`).
- `core-config.yaml` Windows settings (docker_mcp/coderabbit off).

### Known limitations (tracked in docs/operations/backlog.md)
- The OpenBot producer (`gpt-spec-watch`) lives outside this repo: the loop
  only closes while the OpenBot desktop is online and the routine is active
  (paused by CEO decision as of 2026-12-13 — reactivation steps in
  `docs/operations/return-contract.md` appendix). GitHub Actions executes
  again since 2026-12-13.
- Spec validation is JSON-parse + 64 KiB envelope limit; no schema yet.
- Delivery dedupe is run-scoped; replay can re-deliver.
