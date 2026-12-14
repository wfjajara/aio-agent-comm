import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyApiError,
  extractOutputText,
  parseEnvFile,
  summarizeWithApi,
} from "../scripts/openai-bridge.mjs";

test("parseEnvFile: first occurrence wins, quotes stripped, comments skipped", () => {
  const parsed = parseEnvFile(
    [
      "# comment",
      "OPENAI_API_KEY=first",
      'OPENAI_API_KEY="second"',
      "BRIDGE_API_MODEL='gpt-6-luna'",
      "EMPTY=",
      "not a kv line",
    ].join("\n"),
  );
  assert.equal(parsed.OPENAI_API_KEY, "first");
  assert.equal(parsed.BRIDGE_API_MODEL, "gpt-6-luna");
  assert.equal(parsed.EMPTY, "");
});

test("classifyApiError: exhausted balance is insufficient_quota (fallback trigger)", () => {
  const body = JSON.stringify({ error: { code: "credit_balance_exhausted", message: "x" } });
  assert.equal(classifyApiError(429, body), "insufficient_quota");
  assert.equal(classifyApiError(429, JSON.stringify({ error: { code: "insufficient_quota" } })), "insufficient_quota");
  assert.equal(classifyApiError(401, "{}"), "auth");
  assert.equal(classifyApiError(503, "oops"), "provider_5xx");
  assert.equal(classifyApiError(400, "{}"), "http_400");
});

test("extractOutputText: output_text and nested content shapes", () => {
  assert.equal(extractOutputText({ output_text: "hello" }), "hello");
  assert.equal(
    extractOutputText({ output: [{ content: [{ type: "output_text", text: "a" }, { text: "b" }] }] }),
    "ab",
  );
  assert.equal(extractOutputText({}), "");
});

test("summarizeWithApi: missing key never calls fetch (GitHub fallback path)", async () => {
  const res = await summarizeWithApi({
    config: { key: "", model: "gpt-6-luna", maxOutputTokens: 800 },
    input: "x",
    fetchImpl: async () => {
      throw new Error("fetch must not be called without a key");
    },
  });
  assert.deepEqual(res, { ok: false, error: "missing_key" });
});

test("summarizeWithApi: success parses text and usage via injected fetch", async () => {
  const res = await summarizeWithApi({
    config: { key: "sk-test", model: "gpt-6-luna", maxOutputTokens: 800 },
    input: "hello",
    instructions: "be brief",
    fetchImpl: async (url, init) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      const payload = JSON.parse(init.body);
      assert.equal(payload.model, "gpt-6-luna");
      assert.equal(payload.store, false);
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({ output_text: "resumo ok", usage: { input_tokens: 10, output_tokens: 3 } }),
      };
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.text, "resumo ok");
  assert.deepEqual(res.usage, { inputTokens: 10, outputTokens: 3 });
});

test("summarizeWithApi: 429 exhausted balance maps to fallback reason, no throw", async () => {
  const res = await summarizeWithApi({
    config: { key: "sk-test", model: "gpt-6-luna", maxOutputTokens: 800 },
    input: "hello",
    fetchImpl: async () => ({
      ok: false,
      status: 429,
      text: async () => JSON.stringify({ error: { code: "credit_balance_exhausted" } }),
    }),
  });
  assert.equal(res.ok, false);
  assert.equal(res.error, "insufficient_quota");
  assert.equal(res.status, 429);
});
