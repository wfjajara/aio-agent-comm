# GPT–OpenBot bridge

Agent specs belong in `agents/specs/` as JSON files. A push to `main` that changes one of those
files triggers `.github/workflows/openbot-spec.yml`. The workflow validates the JSON, includes it in
a signed `agent.spec.updated` event, and sends that event to the OpenBot webhook.

## Required GitHub Actions secrets

Add these in **Settings → Secrets and variables → Actions**:

- `OPENBOT_WEBHOOK_URL`: the endpoint shown by the `gpt-spec-hook` routine.
- `OPENBOT_WEBHOOK_SECRET`: the routine's signing secret.

Never put either value in a spec, commit, or chat message. OpenBot must be online to receive the
event. A `200` or `202` means the request was accepted or deduplicated, not that the routine
finished; check the routine history for its result.

The current routine is intentionally paused until the spec format and repository access are
confirmed. It must be activated before OpenBot processes events. Writing results back to this
repository requires the OpenBot agent to have a separate, verified way to access it.

Do not include credentials or API keys in agent specs. The workflow sends each changed spec to
OpenBot, where it is passed to the configured model provider.
