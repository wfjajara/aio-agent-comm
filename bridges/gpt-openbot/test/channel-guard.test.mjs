import test from "node:test";
import assert from "node:assert/strict";
import { findChannelMixing, HISTORICAL_MIXING_ALLOWLIST, isOrcaLocalSpec } from "../scripts/channel-guard.mjs";

test("isOrcaLocalSpec is explicit routing only", () => {
  assert.equal(isOrcaLocalSpec({ execution_target: "ORCA_LOCAL" }), true);
  assert.equal(isOrcaLocalSpec({ destination: "ORCA_LOCAL" }), true);
  assert.equal(isOrcaLocalSpec({ execution_target: "OPENBOT_DIRECT" }), false);
  assert.equal(isOrcaLocalSpec({}), false);
});

test("findChannelMixing flags new canal-1 claim/result for ORCA_LOCAL", () => {
  const specs = new Map([["agents/specs/orca.json", { execution_target: "ORCA_LOCAL" }]]);
  const claims = [{
    file: "results/claims/orca-aaaaaaaa.json",
    data: { spec_path: "agents/specs/orca.json", producer: "gpt-spec-watch" },
  }];
  const results = [{
    file: "results/orca-aaaaaaaa.json",
    data: { spec_path: "agents/specs/orca.json", executor: "AG-21 via gpt-spec-watch" },
  }];
  const found = findChannelMixing({ specs, claims, results });
  assert.equal(found.length, 2);
  assert.deepEqual(found.map((v) => v.kind).sort(), ["claim", "result"]);
  assert.ok(found.every((v) => v.allowlisted === false));
});

test("findChannelMixing ignores pre-split historical allowlist entries", () => {
  const historical = [...HISTORICAL_MIXING_ALLOWLIST];
  const claimFile = historical.find((f) => f.includes("results/claims/"));
  const resultFile = historical.find((f) => !f.includes("results/claims/"));
  const specs = new Map([["agents/specs/historic.json", { destination: "ORCA_LOCAL" }]]);
  const found = findChannelMixing({
    specs,
    claims: [{ file: claimFile, data: { spec_path: "agents/specs/historic.json", producer: "gpt-spec-watch" } }],
    results: [{ file: resultFile, data: { spec_path: "agents/specs/historic.json", executor: "AG-21 via gpt-spec-watch" } }],
  });
  assert.equal(found.length, 2);
  assert.ok(found.every((v) => v.allowlisted === true));
});

test("findChannelMixing ignores canal-2 actors and canal-1 specs", () => {
  const specs = new Map([
    ["agents/specs/orca.json", { execution_target: "ORCA_LOCAL" }],
    ["agents/specs/openbot.json", { execution_target: "OPENBOT_DIRECT" }],
  ]);
  const found = findChannelMixing({
    specs,
    claims: [
      { file: "results/claims/orca-aaaaaaaa.json", data: { spec_path: "agents/specs/orca.json", producer: "orca-opencode" } },
      { file: "results/claims/openbot-bbbbbbbb.json", data: { spec_path: "agents/specs/openbot.json", producer: "gpt-spec-watch" } },
    ],
    results: [
      { file: "results/orca-aaaaaaaa.json", data: { spec_path: "agents/specs/orca.json", executor: "Orca/OpenCode (ORCA_LOCAL)" } },
      { file: "results/openbot-bbbbbbbb.json", data: { spec_path: "agents/specs/openbot.json", executor: "AG-21 via gpt-spec-watch" } },
    ],
  });
  assert.deepEqual(found, []);
});
