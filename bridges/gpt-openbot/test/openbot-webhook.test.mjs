import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { getWebhookConfig, postSignedEvent } from "../scripts/openbot-webhook.mjs";

const SECRET = "unit-test-only-secret";
const URL = "https://hooks.example.test/openbot";
const DELIVERY_ID = "unit-test-delivery-001";
const BODY = JSON.stringify({ type: "agent.spec.updated", data: { fixture: true } });
const response = (status) => ({ status });

test("requires an explicit webhook URL and secret", () => {
  assert.throws(() => getWebhookConfig({ OPENBOT_WEBHOOK_SECRET: SECRET }), /OPENBOT_WEBHOOK_URL/);
  assert.throws(() => getWebhookConfig({ OPENBOT_WEBHOOK_URL: URL }), /OPENBOT_WEBHOOK_SECRET/);
});

test("accepts only valid HTTPS URLs without embedded credentials", () => {
  assert.throws(() => getWebhookConfig({ OPENBOT_WEBHOOK_URL: "http://hooks.example.test", OPENBOT_WEBHOOK_SECRET: SECRET }), /HTTPS/);
  assert.throws(() => getWebhookConfig({ OPENBOT_WEBHOOK_URL: "not-a-url", OPENBOT_WEBHOOK_SECRET: SECRET }), /valid HTTPS URL/);
  assert.throws(() => getWebhookConfig({ OPENBOT_WEBHOOK_URL: "https://user:pass@hooks.example.test", OPENBOT_WEBHOOK_SECRET: SECRET }), /embedded credentials/);
  assert.deepEqual(getWebhookConfig({ OPENBOT_WEBHOOK_URL: URL, OPENBOT_WEBHOOK_SECRET: SECRET }), { url: URL, secret: SECRET });
});

test("HTTP 200 and 202 are accepted without retry", async (t) => {
  for (const status of [200, 202]) {
    await t.test(String(status), async () => {
      let calls = 0;
      const result = await postSignedEvent({
        url: URL, secret: SECRET, deliveryId: DELIVERY_ID, body: BODY,
        fetchImpl: async () => { calls += 1; return response(status); },
      });
      assert.deepEqual(result, { status, attempts: 1 });
      assert.equal(calls, 1);
    });
  }
});

test("HTTP 429 fails fast and does not consume more attempts", async () => {
  let calls = 0;
  await assert.rejects(
    postSignedEvent({
      url: URL, secret: SECRET, deliveryId: DELIVERY_ID, body: BODY,
      fetchImpl: async () => { calls += 1; return response(429); },
      sleep: async () => { throw new Error("sleep must not be called"); },
    }),
    /rate-limited.*HTTP 429.*no automatic retry/,
  );
  assert.equal(calls, 1);
});

test("HTTP 503 uses at most two bounded retries with the same delivery ID", async () => {
  let calls = 0;
  const delays = [];
  const ids = [];
  const result = await postSignedEvent({
    url: URL, secret: SECRET, deliveryId: DELIVERY_ID, body: BODY,
    fetchImpl: async (_url, options) => {
      calls += 1;
      ids.push(options.headers["X-OpenBot-Delivery-Id"]);
      return response(calls < 3 ? 503 : 202);
    },
    sleep: async (ms) => { delays.push(ms); },
    now: () => 1_700_000_000_000,
  });
  assert.deepEqual(result, { status: 202, attempts: 3 });
  assert.equal(calls, 3);
  assert.deepEqual(delays, [1000, 2000]);
  assert.deepEqual(ids, [DELIVERY_ID, DELIVERY_ID, DELIVERY_ID]);
});

test("HTTP 503 stops after three total attempts", async () => {
  let calls = 0;
  await assert.rejects(
    postSignedEvent({
      url: URL, secret: SECRET, deliveryId: DELIVERY_ID, body: BODY,
      fetchImpl: async () => { calls += 1; return response(503); },
      sleep: async () => {},
    }),
    /HTTP 503; attempts: 3/,
  );
  assert.equal(calls, 3);
});

test("permanent HTTP errors are not retried", async () => {
  let calls = 0;
  await assert.rejects(
    postSignedEvent({
      url: URL, secret: SECRET, deliveryId: DELIVERY_ID, body: BODY,
      fetchImpl: async () => { calls += 1; return response(400); },
      sleep: async () => { throw new Error("sleep must not be called"); },
    }),
    /HTTP 400; attempts: 1/,
  );
  assert.equal(calls, 1);
});

test("signs requests without exposing the secret in headers", async () => {
  let captured;
  await postSignedEvent({
    url: URL, secret: SECRET, deliveryId: DELIVERY_ID, body: BODY,
    fetchImpl: async (_url, options) => { captured = options; return response(202); },
  });
  assert.match(captured.headers["X-OpenBot-Signature"], /^sha256=[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(captured.headers).includes(SECRET), false);
  // Signed bodies must never be forwarded across a redirect.
  assert.equal(captured.redirect, "error");
  assert.ok(captured.signal instanceof AbortSignal);
});

test("signs the exact timestamp.deliveryId.body payload", async () => {
  let captured;
  const result = await postSignedEvent({
    url: URL, secret: SECRET, deliveryId: DELIVERY_ID, body: BODY,
    fetchImpl: async (_url, options) => { captured = options; return response(202); },
    now: () => 1_700_000_000_000,
  });
  assert.equal(result.status, 202);
  const expected = createHmac("sha256", SECRET)
    .update(`1700000000.${DELIVERY_ID}.${BODY}`)
    .digest("hex");
  assert.equal(captured.headers["X-OpenBot-Timestamp"], "1700000000");
  assert.equal(captured.headers["X-OpenBot-Signature"], `sha256=${expected}`);
});

test("network failures propagate immediately without retry", async () => {
  let calls = 0;
  await assert.rejects(
    postSignedEvent({
      url: URL, secret: SECRET, deliveryId: DELIVERY_ID, body: BODY,
      fetchImpl: async () => { calls += 1; throw new Error("ECONNREFUSED"); },
      sleep: async () => { throw new Error("sleep must not be called"); },
    }),
    /ECONNREFUSED/,
  );
  assert.equal(calls, 1);
});
