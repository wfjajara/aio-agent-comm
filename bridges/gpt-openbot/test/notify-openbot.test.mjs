import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSpecEventBody,
  filterSpecPaths,
  main,
  makeDeliveryId,
  notifyChangedSpecs,
  resolveChangedSpecPaths,
  sanitizeErrorMessage,
} from "../scripts/notify-openbot.mjs";

const META = {
  repository: "wfjajara/gpt-openbot-bridge",
  commit: "abc123",
  runId: "42",
  runAttempt: "1",
};
const WEBHOOK = { url: "https://hooks.example.test/openbot", secret: "unit-test-only-secret" };
const FIXED_NOW = () => new Date("2026-12-13T00:00:00.000Z");

test("filterSpecPaths dedupes and keeps only safe spec JSON paths", () => {
  const input = [
    "agents/specs/a.json",
    "agents/specs/a.json",
    "agents/specs/sub/b.json",
    "agents/specs/README.md",
    "other/c.json",
    "agents/specs/../evil.json",
    "agents/specs/x.txt",
    "",
  ];
  assert.deepEqual(filterSpecPaths(input), [
    "agents/specs/a.json",
    "agents/specs/sub/b.json",
  ]);
});

test("makeDeliveryId is deterministic and path-sensitive", () => {
  const a = makeDeliveryId({ ...META, path: "agents/specs/a.json" });
  const b = makeDeliveryId({ ...META, path: "agents/specs/a.json" });
  const c = makeDeliveryId({ ...META, path: "agents/specs/b.json" });
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^spec-abc123-[a-f0-9]{20}-42-1$/);
});

test("buildSpecEventBody shapes the event and enforces the 64 KiB limit", () => {
  const body = buildSpecEventBody({
    repository: META.repository,
    path: "agents/specs/a.json",
    commit: META.commit,
    spec: { id: "a" },
    occurredAt: "2026-12-13T00:00:00.000Z",
  });
  const parsed = JSON.parse(body);
  assert.equal(parsed.type, "agent.spec.updated");
  assert.equal(parsed.occurredAt, "2026-12-13T00:00:00.000Z");
  assert.deepEqual(parsed.data, {
    repository: META.repository,
    path: "agents/specs/a.json",
    commit: META.commit,
    spec: { id: "a" },
  });
  assert.throws(
    () =>
      buildSpecEventBody({
        repository: META.repository,
        path: "agents/specs/big.json",
        commit: META.commit,
        spec: { blob: "x".repeat(70 * 1024) },
        occurredAt: "2026-12-13T00:00:00.000Z",
      }),
    /64 KiB/,
  );
});

test("resolveChangedSpecPaths uses ls-files without a base and diff otherwise", () => {
  const calls = [];
  const execGit = (args) => {
    calls.push(args);
    return "agents/specs/a.json\0agents/specs/b.md\0";
  };
  assert.deepEqual(
    resolveChangedSpecPaths({ before: "", after: META.commit, execGit }),
    ["agents/specs/a.json"],
  );
  assert.deepEqual(calls[0], ["ls-files", "-z", "--", "agents/specs"]);

  assert.deepEqual(
    resolveChangedSpecPaths({ before: "0000000", after: META.commit, execGit }),
    ["agents/specs/a.json"],
  );
  assert.deepEqual(calls[1], ["ls-files", "-z", "--", "agents/specs"]);

  assert.deepEqual(
    resolveChangedSpecPaths({ before: "deadbeef", after: META.commit, execGit }),
    ["agents/specs/a.json"],
  );
  assert.deepEqual(calls[2], [
    "diff",
    "--name-only",
    "--diff-filter=AMR",
    "-z",
    "deadbeef",
    "abc123",
  ]);
});

test("notifyChangedSpecs delivers every spec and writes no failure artifact on success", async () => {
  const sent = [];
  const logs = [];
  let artifactWrites = 0;
  const result = await notifyChangedSpecs({
    webhook: WEBHOOK,
    ...META,
    paths: ["agents/specs/a.json", "agents/specs/b.json"],
    readSpec: (path) => ({ id: path }),
    postEvent: async (event) => {
      sent.push(event);
      return { status: 202, attempts: 1 };
    },
    writeFailures: () => {
      artifactWrites += 1;
    },
    log: (line) => logs.push(line),
    now: FIXED_NOW,
  });
  assert.equal(result.accepted, 2);
  assert.deepEqual(result.failures, []);
  assert.equal(artifactWrites, 0);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].url, WEBHOOK.url);
  assert.equal(sent[0].secret, WEBHOOK.secret);
  assert.equal(
    sent[0].deliveryId,
    makeDeliveryId({ ...META, path: "agents/specs/a.json" }),
  );
  assert.deepEqual(JSON.parse(sent[0].body).data.spec, { id: "agents/specs/a.json" });
  assert.ok(
    logs.some((line) =>
      line.includes("OpenBot accepted agents/specs/a.json (HTTP 202) after 1 attempt(s)"),
    ),
  );
});

test("a webhook config error is recorded per spec instead of failing the run", async () => {
  const logs = [];
  let artifact = null;
  const result = await notifyChangedSpecs({
    webhook: null,
    configError: new Error("Set OPENBOT_WEBHOOK_SECRET in repository Actions secrets."),
    ...META,
    paths: ["agents/specs/a.json"],
    readSpec: () => ({ id: "a" }),
    postEvent: async () => {
      throw new Error("postEvent must not be called without a valid config");
    },
    writeFailures: (failures) => {
      artifact = failures;
    },
    log: (line) => logs.push(line),
    now: FIXED_NOW,
  });
  assert.equal(result.accepted, 0);
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0].error, /OPENBOT_WEBHOOK_SECRET/);
  assert.equal(result.failures[0].path, "agents/specs/a.json");
  assert.equal(result.failures[0].commit, META.commit);
  assert.deepEqual(artifact, result.failures);
  assert.ok(logs.some((line) => line.includes("1 spec event(s) not delivered")));
});

test("a delivery failure is preserved and the loop continues with the next spec", async () => {
  let artifact = null;
  const result = await notifyChangedSpecs({
    webhook: WEBHOOK,
    ...META,
    paths: ["agents/specs/a.json", "agents/specs/b.json"],
    readSpec: (path) => ({ id: path }),
    postEvent: async ({ body }) => {
      if (JSON.parse(body).data.path.endsWith("a.json")) {
        throw new Error("OpenBot rejected the delivery with HTTP 401; attempts: 1.");
      }
      return { status: 202, attempts: 1 };
    },
    writeFailures: (failures) => {
      artifact = failures;
    },
    log: () => {},
    now: FIXED_NOW,
  });
  assert.equal(result.accepted, 1);
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].path, "agents/specs/a.json");
  assert.match(result.failures[0].error, /HTTP 401/);
  assert.deepEqual(artifact, result.failures);
});

test("an oversize spec event fails hard before any delivery attempt", async () => {
  let posts = 0;
  await assert.rejects(
    notifyChangedSpecs({
      webhook: WEBHOOK,
      ...META,
      paths: ["agents/specs/big.json"],
      readSpec: () => ({ blob: "x".repeat(70 * 1024) }),
      postEvent: async () => {
        posts += 1;
        return { status: 202, attempts: 1 };
      },
      writeFailures: () => {},
      log: () => {},
      now: FIXED_NOW,
    }),
    /64 KiB/,
  );
  assert.equal(posts, 0);
});

test("sanitizeErrorMessage redacts URLs and truncates before log/artifact", async () => {
  const leaky = new Error(`fetch failed for https://hooks.example.test/secret-path ${"x".repeat(400)}`);
  const clean = sanitizeErrorMessage(leaky);
  assert.ok(!clean.includes("https://"));
  assert.ok(!clean.includes("hooks.example.test"));
  assert.ok(clean.length <= 303);
  assert.ok(clean.endsWith("..."));

  // End to end: the persisted artifact must not carry the webhook URL either.
  let artifact = null;
  const logs = [];
  await notifyChangedSpecs({
    webhook: WEBHOOK,
    ...META,
    paths: ["agents/specs/a.json"],
    readSpec: () => ({ id: "a" }),
    postEvent: async () => {
      throw new Error("request to https://hooks.example.test/openbot failed");
    },
    writeFailures: (failures) => {
      artifact = failures;
    },
    log: (line) => logs.push(line),
    now: FIXED_NOW,
  });
  assert.ok(!JSON.stringify(artifact).includes("hooks.example.test"));
  assert.ok(!logs.join("\n").includes("hooks.example.test"));
});

test("empty path list is a no-op success", async () => {
  let artifactWrites = 0;
  const result = await notifyChangedSpecs({
    webhook: WEBHOOK,
    ...META,
    paths: [],
    readSpec: () => {
      throw new Error("readSpec must not be called");
    },
    postEvent: async () => {
      throw new Error("postEvent must not be called");
    },
    writeFailures: () => {
      artifactWrites += 1;
    },
    log: () => {},
    now: FIXED_NOW,
  });
  assert.deepEqual(result, { accepted: 0, failures: [] });
  assert.equal(artifactWrites, 0);
});

test("main requires GitHub event metadata before touching git", async () => {
  await assert.rejects(
    main({ OPENBOT_WEBHOOK_URL: WEBHOOK.url, OPENBOT_WEBHOOK_SECRET: WEBHOOK.secret }),
    /Required GitHub event metadata is missing/,
  );
});

test("main replays only the explicitly selected safe spec path", async () => {
  const sent = [];
  const result = await main(
    {
      OPENBOT_WEBHOOK_URL: WEBHOOK.url,
      OPENBOT_WEBHOOK_SECRET: WEBHOOK.secret,
      OPENBOT_SPEC_PATH: "agents/specs/roster-openbot-inventory-2026-12-13.json",
      GITHUB_EVENT_BEFORE: "",
      GITHUB_SHA: META.commit,
      GITHUB_REPOSITORY: META.repository,
      GITHUB_RUN_ID: META.runId,
      GITHUB_RUN_ATTEMPT: META.runAttempt,
    },
    {
      execGit: () => "agents/specs/other.json\\0",
      readSpec: (path) => ({ id: path }),
      postEvent: async (event) => {
        sent.push(event);
        return { status: 202, attempts: 1 };
      },
      writeFailures: () => {},
      log: () => {},
      now: FIXED_NOW,
    },
  );
  assert.equal(result.accepted, 1);
  assert.equal(sent.length, 1);
  assert.equal(JSON.parse(sent[0].body).data.path, "agents/specs/roster-openbot-inventory-2026-12-13.json");
});

test("main rejects an unsafe manually selected spec path", async () => {
  await assert.rejects(
    main(
      {
        OPENBOT_WEBHOOK_URL: WEBHOOK.url,
        OPENBOT_WEBHOOK_SECRET: WEBHOOK.secret,
        OPENBOT_SPEC_PATH: "../outside.json",
        GITHUB_EVENT_BEFORE: "",
        GITHUB_SHA: META.commit,
        GITHUB_REPOSITORY: META.repository,
        GITHUB_RUN_ID: META.runId,
        GITHUB_RUN_ATTEMPT: META.runAttempt,
      },
      { execGit: () => "", log: () => {} },
    ),
    /OPENBOT_SPEC_PATH must identify exactly one safe/,
  );
});

test("main wires env + injected IO end to end", async () => {
  const sent = [];
  const result = await main(
    {
      OPENBOT_WEBHOOK_URL: WEBHOOK.url,
      OPENBOT_WEBHOOK_SECRET: WEBHOOK.secret,
      GITHUB_EVENT_BEFORE: "",
      GITHUB_SHA: META.commit,
      GITHUB_REPOSITORY: META.repository,
      GITHUB_RUN_ID: META.runId,
      GITHUB_RUN_ATTEMPT: META.runAttempt,
    },
    {
      execGit: () => "agents/specs/a.json\0",
      readSpec: () => ({ id: "a" }),
      postEvent: async (event) => {
        sent.push(event);
        return { status: 202, attempts: 1 };
      },
      writeFailures: () => {
        throw new Error("writeFailures must not be called on success");
      },
      log: () => {},
      now: FIXED_NOW,
    },
  );
  assert.equal(result.accepted, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].deliveryId, makeDeliveryId({ ...META, path: "agents/specs/a.json" }));
});
