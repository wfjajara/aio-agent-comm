#!/usr/bin/env node
// Notify orchestration extracted from .github/workflows/openbot-spec.yml
// (Arquitetura Fase 1). Core functions receive config and IO dependencies as
// parameters -- no process.env reads outside main() -- so the sender stays
// reusable (cross-bridge relay) and unit-testable with injected fakes.
// Behavior is a characterization of the former inline heredoc: best-effort
// delivery; per-spec failures are preserved as a run artifact for replay.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { getWebhookConfig, postSignedEvent } from "./openbot-webhook.mjs";

export const SPEC_EVENT_LIMIT_BYTES = 64 * 1024;
export const FAILED_EVENTS_PATH = "openbot-failed-events.json";
const SPEC_PREFIX = "agents/specs/";

// G1/G5: ORCA_LOCAL specs belong to the AIO Agent Bridge (canal 2),
// never to the GPT OpenBot Bridge (canal 1). Defense in depth: even if a
// spec lands in agents/specs/ with this target, it is not delivered to
// OpenBot and never claimed by the local fallback dispatcher.
export function isOrcaLocalSpec(spec) {
  if (!spec || typeof spec !== "object") return false;
  return spec.execution_target === "ORCA_LOCAL" || spec.destination === "ORCA_LOCAL";
}

export function filterSpecPaths(paths) {
  return [...new Set(paths.filter(Boolean))].filter(
    (path) =>
      path.startsWith(SPEC_PREFIX) &&
      path.endsWith(".json") &&
      !path.split("/").includes(".."),
  );
}

// Error messages from fetch implementations can embed the request URL -- and
// the webhook URL is treated as a secret. The failures artifact is uploaded
// as a file (GitHub log masking does not apply to artifact contents), so
// scrub URLs and bound the length before logging or persisting any message.
export function sanitizeErrorMessage(err) {
  const raw = String(err && err.message ? err.message : err);
  const scrubbed = raw.replace(/https?:\/\/\S+/g, "<redacted-url>");
  return scrubbed.length > 300 ? `${scrubbed.slice(0, 300)}...` : scrubbed;
}

export function makeDeliveryId({ commit, path, runId, runAttempt }) {
  const pathHash = createHash("sha256").update(path).digest("hex").slice(0, 20);
  return `spec-${commit}-${pathHash}-${runId}-${runAttempt}`;
}

export function buildSpecEventBody({ repository, path, commit, spec, occurredAt }) {
  const body = JSON.stringify({
    type: "agent.spec.updated",
    occurredAt,
    data: { repository, path, commit, spec },
  });
  if (Buffer.byteLength(body, "utf8") > SPEC_EVENT_LIMIT_BYTES) {
    throw new Error(`Spec event for ${path} exceeds OpenBot's 64 KiB limit.`);
  }
  return body;
}

export function resolveChangedSpecPaths({
  before,
  after,
  specDir = "agents/specs",
  pathPrefix = "",
  execGit = (args) => execFileSync("git", args, { encoding: "utf8" }),
}) {
  const raw =
    !before || /^0+$/.test(before)
      ? execGit(["ls-files", "-z", "--", specDir])
      : execGit(["diff", "--name-only", "--diff-filter=AMR", "-z", before, after]);
  // In the monorepo the bridge lives under a prefix (e.g. bridges/gpt-openbot/);
  // git reports repo-root-relative paths, so strip the prefix to recover the
  // contract-relative agents/specs/... path used by specs, claims and results.
  return filterSpecPaths(
    String(raw)
      .split("\0")
      .map((p) => (pathPrefix && p.startsWith(pathPrefix) ? p.slice(pathPrefix.length) : p)),
  );
}

export async function notifyChangedSpecs({
  webhook,
  configError = null,
  repository,
  commit,
  runId,
  runAttempt,
  paths,
  readSpec = (path) => JSON.parse(readFileSync(path, "utf8")),
  postEvent = postSignedEvent,
  writeFailures = (failures) =>
    writeFileSync(
      FAILED_EVENTS_PATH,
      JSON.stringify(
        {
          failed_at: new Date().toISOString(),
          repository,
          failures,
        },
        null,
        2,
      ),
    ),
  log = console.log,
  now = () => new Date(),
}) {
  // Resilience: git is the source of truth; OpenBot is a downstream
  // derivation. A delivery outage must not block spec merges -- failed
  // events are preserved as a run artifact for manual replay
  // (workflow_dispatch) instead of failing the job.
  const failures = [];
  let accepted = 0;
  for (const path of paths) {
    const spec = readSpec(path);
    if (isOrcaLocalSpec(spec)) {
      log(`Skipping ${path}: execution_target=ORCA_LOCAL (canal 2 / ai-agent-bridge; not sent to OpenBot).`);
      continue;
    }
    const body = buildSpecEventBody({
      repository,
      path,
      commit,
      spec,
      occurredAt: now().toISOString(),
    });
    const deliveryId = makeDeliveryId({ commit, path, runId, runAttempt });
    try {
      if (configError) throw configError;
      const result = await postEvent({
        url: webhook.url,
        secret: webhook.secret,
        deliveryId,
        body,
      });
      accepted += 1;
      log(
        `OpenBot accepted ${path} (HTTP ${result.status}) after ${result.attempts} attempt(s); check routine history for completion.`,
      );
    } catch (err) {
      failures.push({
        path,
        commit,
        deliveryId,
        error: sanitizeErrorMessage(err),
      });
      log(`::warning::OpenBot delivery failed for ${path}: ${sanitizeErrorMessage(err)}`);
    }
  }
  if (failures.length > 0) {
    writeFailures(failures);
    log(
      `::warning::${failures.length} spec event(s) not delivered (see openbot-failed-events artifact). Replay with workflow_dispatch after the endpoint recovers.`,
    );
  }
  return { accepted, failures };
}

export async function main(env = process.env, deps = {}) {
  // A misconfigured secret must not hard-fail the job either: it is
  // recorded per spec in the failures artifact (replay after fix).
  let webhook = null;
  let configError = null;
  try {
    webhook = getWebhookConfig(env);
  } catch (err) {
    configError = err;
  }

  const before = env.GITHUB_EVENT_BEFORE ?? "";
  const after = env.GITHUB_SHA;
  const repository = env.GITHUB_REPOSITORY;
  const runId = env.GITHUB_RUN_ID;
  const runAttempt = env.GITHUB_RUN_ATTEMPT;
  if (!after || !repository || !runId || !runAttempt) {
    throw new Error("Required GitHub event metadata is missing.");
  }

  // BRIDGE_DIR: repo-relative directory of this bridge inside a monorepo
  // (e.g. "bridges/gpt-openbot"). Empty keeps standalone-repo behavior.
  const bridgeDir = (env.BRIDGE_DIR ?? "").replace(/\/+$/, "");
  const specDir = bridgeDir ? `${bridgeDir}/agents/specs` : "agents/specs";
  const pathPrefix = bridgeDir ? `${bridgeDir}/` : "";

  const requestedSpecPath = env.OPENBOT_SPEC_PATH ?? "";
  let paths = resolveChangedSpecPaths({ before, after, specDir, pathPrefix, execGit: deps.execGit });
  if (requestedSpecPath) {
    const safeRequestedPath = filterSpecPaths([requestedSpecPath]);
    if (safeRequestedPath.length !== 1 || safeRequestedPath[0] !== requestedSpecPath) {
      throw new Error("OPENBOT_SPEC_PATH must identify exactly one safe agents/specs/*.json path.");
    }
    paths = safeRequestedPath;
  }
  if (paths.length === 0) {
    console.log("No changed agent spec JSON files to send.");
  }
  return notifyChangedSpecs({
    webhook,
    configError,
    repository,
    commit: after,
    runId,
    runAttempt,
    paths,
    readSpec:
      deps.readSpec ??
      ((p) => JSON.parse(readFileSync(bridgeDir ? `${bridgeDir}/${p}` : p, "utf8"))),
    postEvent: deps.postEvent,
    writeFailures: deps.writeFailures,
    log: deps.log,
    now: deps.now,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
