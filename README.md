# GPT–OpenBot bridge

Agent specs live in `agents/specs/` as JSON files. A push to `main` that
changes one of those files triggers `.github/workflows/openbot-spec.yml`.
The workflow **parses** the JSON (syntax check only — there is no spec
schema yet), enforces the 64 KiB envelope limit, includes the spec in a
signed `agent.spec.updated` event, and sends that event to the OpenBot
webhook (`gpt-spec-hook` routine). See
[`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md)
for components, the real delivery journey, and the planned evolution.

## Layout (own product vs vendored runtime)

- `scripts/openbot-webhook.mjs` — signed transport (HMAC, bounded retry).
- `scripts/verify.mjs` — local gate (`npm run verify`).
- `test/` — isolated unit tests (injected fetch/sleep/now, no network).
- `agents/specs/` — specs (data; every JSON here triggers real delivery).
- `results/` — OpenBot return files, written by the external OpenBot side.
- `docs/` — index in [`docs/README.md`](docs/README.md); operations docs
  (backlog, verification, env baseline, AIOX runtime) are living docs.
- `.aiox-core/`, `.claude/`, `.agents/`, … — vendored AIOX runtime snapshots
  managed by the installer; do not hand-edit (see
  [`docs/operations/aiox-runtime.md`](docs/operations/aiox-runtime.md)).

## Quickstart / verification

**Prerequisite:** Node.js 24 (pinned in `.nvmrc`; CI uses the same pin).
Zero dependencies — nothing to install.

```bash
npm test          # unit tests only (node --test test/*.test.mjs)
npm run verify    # structure + spec JSON parse + tests (the local gate)
```

GitHub Actions currently cannot execute (account billing — jobs never
start); the local gate above is the valid signal until that is resolved.
Do not report "CI green" without an executed run.

## Required GitHub Actions secrets

Add these in **Settings → Secrets and variables → Actions**:

- `OPENBOT_WEBHOOK_URL`: the endpoint shown by the `gpt-spec-hook` routine.
- `OPENBOT_WEBHOOK_SECRET`: the routine's signing secret.

Never put either value in a spec, commit, or chat message. OpenBot must be
online to receive the event. A `200` or `202` means the request was
accepted or deduplicated, not that the routine finished; check the routine
history for its result. Undelivered events are preserved as a run artifact
(`openbot-failed-events`); recover by re-running the workflow manually
(`workflow_dispatch` replays every current spec).

## Delivery channels and current state

This repo owns the **webhook push** channel. Files in `results/` were
written back by the OpenBot side (an external polling routine described in
the 2026-11-30 results) — that producer lives outside this repository, and
the repo-side code never writes to `results/`. Whether the OpenBot routine
is currently paused or processing via polling is **external state** and
must be confirmed on the OpenBot side; this README makes no claim either
way. Writing results back requires the OpenBot agent to have a separate,
verified way to access this repository.

Do not include credentials or API keys in agent specs. The workflow sends
each changed spec to OpenBot, where it is passed to the configured model
provider.

## Documentation

- [Docs index](docs/README.md) · [Backlog](docs/operations/backlog.md) ·
  [Verification](docs/operations/verification.md)
- [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) ·
  [Security (reporting)](SECURITY.md)
