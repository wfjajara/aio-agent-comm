import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { isOrcaLocalSpec, notifyChangedSpecs } from "../scripts/notify-openbot.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("isOrcaLocalSpec detects ORCA_LOCAL specs", () => {
  assert.equal(isOrcaLocalSpec({ execution_target: "ORCA_LOCAL" }), true);
  assert.equal(isOrcaLocalSpec({ destination: "ORCA_LOCAL" }), true);
  assert.equal(isOrcaLocalSpec({ execution_target: "OPENBOT_DIRECT" }), false);
  assert.equal(isOrcaLocalSpec({}), false);
});

test("notifyChangedSpecs never posts ORCA_LOCAL specs to OpenBot", async () => {
  const posted = [];
  const logged = [];
  const specs = {
    "agents/specs/orca.json": { execution_target: "ORCA_LOCAL", id: "orca" },
    "agents/specs/openbot.json": { execution_target: "OPENBOT_DIRECT", id: "openbot" },
  };
  const result = await notifyChangedSpecs({
    webhook: { url: "https://hooks.example.test/openbot", secret: "unit-test-only-secret" },
    repository: "wfjajara/gpt-openbot-bridge",
    commit: "abc123",
    runId: "42",
    runAttempt: "1",
    paths: Object.keys(specs),
    readSpec: (p) => specs[p],
    postEvent: async ({ url, deliveryId }) => { posted.push(deliveryId); return { status: 202, attempts: 1 }; },
    writeFailures: () => {},
    log: (m) => logged.push(m),
    now: () => new Date("2026-12-16T00:00:00.000Z"),
  });
  assert.equal(result.accepted, 1);
  assert.equal(result.failures.length, 0);
  assert.equal(posted.length, 1);
  assert.ok(logged.some((l) => l.includes("Skipping agents/specs/orca.json")));
});

test("claim-spec refuses ORCA_LOCAL spec (G5 fail-closed)", () => {
  const specPath = "agents/specs/openbot-finalizar-configuracao-dez-agentes-aio-2026-12-16.json";
  const run = spawnSync(
    process.execPath,
    ["scripts/claim-spec.mjs", "--spec-path", specPath, "--producer", "gpt-spec-watch", "--dry-run"],
    { cwd: repoRoot, encoding: "utf8", env: { ...process.env, CLAIM_ALLOW_ORCA_LOCAL: "" } },
  );
  assert.equal(run.status, 4, `stderr=${run.stderr}`);
  assert.match(run.stderr, /blocked-orca-local/);
  assert.match(run.stderr, /canal 2/);
});

test("claim-spec --allow-orca-local alone is not enough (requires env gate)", () => {
  const specPath = "agents/specs/openbot-finalizar-configuracao-dez-agentes-aio-2026-12-16.json";
  const run = spawnSync(
    process.execPath,
    ["scripts/claim-spec.mjs", "--spec-path", specPath, "--producer", "gpt-spec-watch", "--allow-orca-local", "--dry-run"],
    { cwd: repoRoot, encoding: "utf8", env: { ...process.env, CLAIM_ALLOW_ORCA_LOCAL: "" } },
  );
  assert.equal(run.status, 4, `stderr=${run.stderr}`);
  assert.match(run.stderr, /blocked-orca-local/);
});

test("claim-spec allows OPENBOT_DIRECT spec dry-run classification", () => {
  const specPath = "agents/specs/aio-openbot-healthcheck-runtime-readback-2026-12-16.json";
  const run = spawnSync(
    process.execPath,
    ["scripts/claim-spec.mjs", "--spec-path", specPath, "--producer", "gpt-spec-watch", "--dry-run"],
    { cwd: repoRoot, encoding: "utf8" },
  );
  // dry-run ok (0) or already claimed/done (3/4) are all routing-valid;
  // the only forbidden outcome is blocked-orca-local.
  assert.doesNotMatch(run.stderr, /blocked-orca-local/);
  assert.ok([0, 3, 4].includes(run.status), `exit=${run.status} stderr=${run.stderr}`);
});
