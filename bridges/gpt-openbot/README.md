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
- `results/` — OpenBot return files, written by the external OpenBot side;
  `results/STATUS.md` is the append-only index of processed results (see
  [`docs/operations/return-contract.md`](docs/operations/return-contract.md)).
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

GitHub Actions executes again (since 2026-12-13 the test workflow runs
green on `main`); the local gate above remains the pre-push signal. Do not
report "CI green" without an executed run — check `gh run list`.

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

This repo owns the **webhook push** channel. The return channel is the
external OpenBot polling producer (`gpt-spec-watch`), the **sole writer**
of `results/`; the repo-side code never writes there. Roles, the result@1
schema and the `results/STATUS.md` index are defined in
[`docs/operations/return-contract.md`](docs/operations/return-contract.md);
the free-GPT loop protocol is in
[`docs/operations/gpt-loop.md`](docs/operations/gpt-loop.md) and the local
Orca commander protocol in
[`docs/operations/orca-commander.md`](docs/operations/orca-commander.md).
The producer routine's active/paused state is **external state** (OpenBot
UI). The latest recorded readback, from 2026-12-16T00:19:52Z, found
`gpt-spec-watch` **active=true**, interval **3 minutes**, executor **AG-21**,
and `missedPolicy=skip`; the proposed 60-second interval was **not applied**.
This is a timestamped operational observation, not a guarantee of current
state: verify the OpenBot UI before changing or relying on the routine.

Do not include credentials or API keys in agent specs. The workflow sends
each changed spec to OpenBot, where it is passed to the configured model
provider.

## Documentation

- [Docs index](docs/README.md) · [Backlog](docs/operations/backlog.md) ·
  [Verification](docs/operations/verification.md)
- [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) ·
  [Security (reporting)](SECURITY.md)
