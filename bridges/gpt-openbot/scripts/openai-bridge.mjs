#!/usr/bin/env node
// OpenAI API layer for the GPT bridge (Option C, primary when funded).
//
// Design contract:
// - The API is an accelerator, never a single point of failure. When the
//   key is missing, the balance is exhausted (HTTP 429
//   credit_balance_exhausted / insufficient_quota), or any call fails, the
//   caller falls back to the current GitHub loop, which keeps working.
// - Cost is bounded by construction: at most one small call per NEW result
//   (the watcher only calls this on first-seen rows), output capped, input
//   truncated. No web search, no containers, no tools are requested.
// - The key is read ONLY from the process environment or the local ignored
//   .env (repo root). It is never logged, never committed, never echoed in
//   errors (error classification uses status/code categories only).
//
// Zero dependencies (Node >= 24 global fetch). Manual checks:
//   node scripts/openai-bridge.mjs ping
//   node scripts/openai-bridge.mjs summarize-latest
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_MODEL = "gpt-6-luna";
const DEFAULT_MAX_OUTPUT = 800;

export function parseEnvFile(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || line.trimStart().startsWith("#")) continue;
    if (out[m[1]] !== undefined) continue; // first occurrence wins
    let value = m[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[m[1]] = value;
  }
  return out;
}

export function loadApiConfig({ root, env = process.env } = {}) {
  let fileEnv = {};
  if (root) {
    try {
      fileEnv = parseEnvFile(fs.readFileSync(path.join(root, ".env"), "utf8"));
    } catch {
      fileEnv = {};
    }
  }
  const key = (env.OPENAI_API_KEY || fileEnv.OPENAI_API_KEY || "").trim();
  const model = (env.BRIDGE_API_MODEL || fileEnv.BRIDGE_API_MODEL || DEFAULT_MODEL).trim();
  const rawMax = Number.parseInt(env.BRIDGE_API_MAX_OUTPUT_TOKENS || fileEnv.BRIDGE_API_MAX_OUTPUT_TOKENS || "", 10);
  const maxOutputTokens = Number.isFinite(rawMax)
    ? Math.min(2000, Math.max(16, rawMax))
    : DEFAULT_MAX_OUTPUT;
  return { key, model, maxOutputTokens };
}

export function classifyApiError(status, bodyText) {
  let code = "";
  try {
    const parsed = JSON.parse(bodyText || "");
    code = String(parsed?.error?.code || parsed?.error?.type || "");
  } catch {
    code = "";
  }
  const hay = `${status} ${code} ${bodyText || ""}`.toLowerCase();
  if (status === 429 && /(credit|quota|insufficient|balance)/.test(hay)) return "insufficient_quota";
  if (status === 401 || status === 403) return "auth";
  if (status >= 500) return "provider_5xx";
  return `http_${status}`;
}

export function extractOutputText(json) {
  if (typeof json?.output_text === "string" && json.output_text.trim()) return json.output_text.trim();
  const parts = [];
  for (const item of json?.output || []) {
    for (const content of item?.content || []) {
      if (typeof content?.text === "string") parts.push(content.text);
      else if (typeof content?.output_text === "string") parts.push(content.output_text);
    }
  }
  return parts.join("").trim();
}

export function truncate(text, max = 6000) {
  const value = String(text || "");
  return value.length <= max ? value : `${value.slice(0, max)}\n[truncado]`;
}

export async function summarizeWithApi({ config, input, instructions, maxOutputTokens, fetchImpl = fetch, timeoutMs = 20000 }) {
  if (!config?.key) return { ok: false, error: "missing_key" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.key}`,
      },
      body: JSON.stringify({
        model: config.model,
        instructions,
        input,
        max_output_tokens: maxOutputTokens || config.maxOutputTokens,
        store: false,
      }),
      signal: controller.signal,
    });
    const bodyText = await response.text();
    if (!response.ok) {
      return { ok: false, error: classifyApiError(response.status, bodyText), status: response.status };
    }
    let json;
    try {
      json = JSON.parse(bodyText);
    } catch {
      return { ok: false, error: "invalid_json" };
    }
    const text = extractOutputText(json);
    if (!text) {
      return {
        ok: false,
        error: "empty_output",
        apiStatus: json.status || "",
        usage: {
          inputTokens: json.usage?.input_tokens ?? 0,
          outputTokens: json.usage?.output_tokens ?? 0,
        },
      };
    }
    return {
      ok: true,
      text,
      model: config.model,
      usage: {
        inputTokens: json.usage?.input_tokens ?? 0,
        outputTokens: json.usage?.output_tokens ?? 0,
      },
    };
  } catch (err) {
    return { ok: false, error: err?.name === "AbortError" ? "timeout" : "network" };
  } finally {
    clearTimeout(timer);
  }
}

function gitShow(root, refPath) {
  let prefix = "";
  try {
    prefix = execFileSync("git", ["rev-parse", "--show-prefix"], { cwd: root, encoding: "utf8", timeout: 30000 }).trim();
  } catch {}
  return execFileSync("git", ["show", `origin/main:${prefix}${refPath}`], { cwd: root, encoding: "utf8", timeout: 30000 });
}

export async function summarizeResult({ root, row, config, fetchImpl }) {
  const files = row.files || [];
  const mdPath = files.find((f) => f.endsWith(".md")) || files[0];
  let excerpt = "";
  if (mdPath) {
    try {
      excerpt = truncate(gitShow(root, mdPath), 6000);
    } catch {
      excerpt = "";
    }
  }
  const input =
    `Retorno do OpenBot (result@1)\n` +
    `spec: ${row.specId}\npath: ${row.specPath}\nsha: ${row.specSha}\nstatus: ${row.status}\n\n${excerpt}`;
  return summarizeWithApi({
    config,
    fetchImpl,
    instructions:
      "Você resume retornos da ponte GPT-OpenBot para o CEO, em português simples. " +
      "Use SOMENTE o retorno informado: o que foi feito, o status, as evidências principais " +
      "e o próximo passo sugerido. Não invente nada além do texto. Máximo 120 palavras, em um único parágrafo.",
    input,
  });
}

async function main() {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const config = loadApiConfig({ root });
  const command = process.argv[2] || "ping";

  if (command === "ping") {
    if (!config.key) {
      console.log("API_FALLBACK reason=missing_key (configure OPENAI_API_KEY no .env local do repo; sistema atual segue via GitHub)");
      return 0;
    }
    const res = await summarizeWithApi({
      config,
      instructions: "Reply with exactly OK.",
      input: "ping",
      maxOutputTokens: Math.max(config.maxOutputTokens, 256),
    });
    if (res.ok) {
      console.log(`API_OK model=${res.model} in=${res.usage.inputTokens} out=${res.usage.outputTokens} text=${res.text.replace(/\s+/g, " ").slice(0, 80)}`);
    } else {
      const detail = res.apiStatus ? ` apiStatus=${res.apiStatus} outTokens=${res.usage?.outputTokens ?? 0}` : "";
      console.log(`API_FALLBACK reason=${res.error}${detail} (configure saldo/chave; sistema atual segue via GitHub)`);
    }
    return 0;
  }

  if (command === "summarize-latest") {
    if (!config.key) {
      console.log("API_FALLBACK reason=missing_key (configure OPENAI_API_KEY no .env local do repo; sistema atual segue via GitHub)");
      return 0;
    }
    execFileSync("git", ["fetch", "--quiet", "origin", "main"], { cwd: root, timeout: 30000 });
    const statusText = gitShow(root, "results/STATUS.md");
    let last = null;
    for (const line of statusText.split(/\r?\n/)) {
      const m = line.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/);
      if (m && m[1] !== "spec_id" && !m[1].startsWith("---")) {
        last = { specId: m[1], specPath: m[2], specSha: m[3], status: m[4], files: m[5].split(",").map((s) => s.trim()).filter(Boolean) };
      }
    }
    if (!last) {
      console.log("API_FALLBACK reason=no_results");
      return 0;
    }
    const res = await summarizeResult({ root, row: last, config });
    if (res.ok) {
      console.log(`API_OK model=${res.model} in=${res.usage.inputTokens} out=${res.usage.outputTokens} spec=${last.specId}`);
      console.log(res.text);
    } else {
      console.log(`API_FALLBACK reason=${res.error} spec=${last.specId} (sistema atual segue via GitHub)`);
    }
    return 0;
  }

  console.error("usage: node scripts/openai-bridge.mjs ping|summarize-latest");
  return 2;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  process.exitCode = await main();
}
