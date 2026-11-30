import { createHmac } from "node:crypto";

const url = process.env.OPENBOT_WEBHOOK_URL;
const secret = process.env.OPENBOT_WEBHOOK_SECRET ?? "";

if (!url || !secret) {
  console.log("probe: missing url or secret");
  process.exit(0);
}

console.log(`probe: secret length ${secret.length}, starts whsec_ ${secret.startsWith("whsec_")}`);

const body = JSON.stringify({
  type: "agent.spec.probe",
  data: { repository: "wfjajara/gpt-openbot-bridge", note: "signature probe" },
});

const rawKey = secret;
const trimmedKey = secret.trim();
const stripped = secret.startsWith("whsec_") ? secret.slice(6) : secret;
let decodedKey = null;
try {
  const buf = Buffer.from(stripped, "base64");
  if (buf.length > 0) decodedKey = buf;
} catch {
  decodedKey = null;
}

const hex = (key, payload) => createHmac("sha256", key).update(payload).digest("hex");
const b64 = (key, payload) => createHmac("sha256", key).update(payload).digest("base64");

const cases = [
  ["raw-tidbody", (t, id) => ({ "X-OpenBot-Signature": `sha256=${hex(rawKey, `${t}.${id}.${body}`)}` })],
  ["trim-tidbody", (t, id) => ({ "X-OpenBot-Signature": `sha256=${hex(trimmedKey, `${t}.${id}.${body}`)}` })],
  ["raw-bodyonly", (t, id) => ({ "X-OpenBot-Signature": `sha256=${hex(rawKey, body)}` })],
  ["raw-tbody", (t, id) => ({ "X-OpenBot-Signature": `sha256=${hex(rawKey, `${t}.${body}`)}` })],
];

if (decodedKey) {
  cases.push(["decoded-tidbody", (t, id) => ({ "X-OpenBot-Signature": `sha256=${hex(decodedKey, `${t}.${id}.${body}`)}` })]);
  cases.push([
    "stdwh-decoded-b64",
    (t, id) => ({
      "webhook-id": id,
      "webhook-timestamp": t,
      "webhook-signature": `v1,${b64(decodedKey, `${id}.${t}.${body}`)}`,
    }),
  ]);
  cases.push([
    "stdwh-raw-b64",
    (t, id) => ({
      "webhook-id": id,
      "webhook-timestamp": t,
      "webhook-signature": `v1,${b64(rawKey, `${id}.${t}.${body}`)}`,
    }),
  ]);
}

for (const [label, headersFn] of cases) {
  const t = String(Math.floor(Date.now() / 1000));
  const id = `probe-${label}-${Date.now()}`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-OpenBot-Timestamp": t,
        "X-OpenBot-Delivery-Id": id,
        ...headersFn(t, id),
      },
      body,
    });
    console.log(`probe ${label}: HTTP ${res.status}`);
  } catch (err) {
    console.log(`probe ${label}: error ${err.message}`);
  }
}
