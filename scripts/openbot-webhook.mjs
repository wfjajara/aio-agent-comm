import { createHmac } from "node:crypto";

const RETRY_DELAYS_MS = [1000, 2000];

export function getWebhookConfig(env) {
  const rawUrl = String(env.OPENBOT_WEBHOOK_URL ?? "")
    .trim()
    .replace(/^[\"'`<]+|[>\"'`]+$/g, "")
    .trim();
  const secret = String(env.OPENBOT_WEBHOOK_SECRET ?? "")
    .trim()
    .replace(/^[\"'`]+|[\"'`]+$/g, "");

  if (!rawUrl) {
    throw new Error("Set OPENBOT_WEBHOOK_URL in repository Actions secrets.");
  }
  if (!secret) {
    throw new Error("Set OPENBOT_WEBHOOK_SECRET in repository Actions secrets.");
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new Error("OPENBOT_WEBHOOK_URL must be a valid HTTPS URL.");
  }
  if (parsedUrl.protocol !== "https:") {
    throw new Error("OPENBOT_WEBHOOK_URL must use HTTPS.");
  }
  if (parsedUrl.username || parsedUrl.password) {
    throw new Error("OPENBOT_WEBHOOK_URL must not contain embedded credentials.");
  }

  return { url: parsedUrl.toString(), secret };
}

export async function postSignedEvent({
  url,
  secret,
  deliveryId,
  body,
  fetchImpl = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => Date.now(),
}) {
  if (typeof fetchImpl !== "function") {
    throw new Error("A fetch implementation is required.");
  }

  // One initial attempt plus at most two bounded retries for HTTP 503.
  // HTTP 429 fails fast to protect the shared model quota.
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    const timestamp = String(Math.floor(now() / 1000));
    const signature = createHmac("sha256", secret)
      .update(`${timestamp}.${deliveryId}.${body}`)
      .digest("hex");

    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-OpenBot-Timestamp": timestamp,
        "X-OpenBot-Delivery-Id": deliveryId,
        "X-OpenBot-Signature": `sha256=${signature}`,
      },
      body,
      // Never follow redirects: a cross-host/downgrade redirect would forward
      // the signed body and headers to an unintended host (security review
      // 2026-12-13). Anything non-2xx is surfaced by the status policy below.
      redirect: "error",
      // Bound each attempt so a hung endpoint cannot consume the whole job.
      signal: AbortSignal.timeout(10000),
    });

    if (response.status === 200 || response.status === 202) {
      return { status: response.status, attempts: attempt + 1 };
    }

    if (response.status === 429) {
      throw new Error("OpenBot rate-limited the delivery (HTTP 429); no automatic retry was attempted.");
    }

    if (response.status === 503 && attempt < RETRY_DELAYS_MS.length) {
      await sleep(RETRY_DELAYS_MS[attempt]);
      continue;
    }

    throw new Error(`OpenBot rejected the delivery with HTTP ${response.status}; attempts: ${attempt + 1}.`);
  }

  throw new Error("OpenBot did not accept the delivery after the bounded retry policy.");
}
