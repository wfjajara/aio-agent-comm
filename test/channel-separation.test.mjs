import test from "node:test";
import assert from "node:assert/strict";
import { isOrcaLocalSpec, notifyChangedSpecs } from "../scripts/notify-openbot.mjs";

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
