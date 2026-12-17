#!/usr/bin/env node
// G3 — Direct result return for canal 2 (ORCA_LOCAL).
// Reads task + result from the local store and emits a versioned return
// envelope. Can print to stdout and/or POST to BRIDGE_RETURN_URL (HMAC
// signed when BRIDGE_RETURN_SECRET is set). Writes an append-only channel
// event (G6 observability) under <dataDir>/channel-events.jsonl.
//
//   node scripts/return-result.mjs <taskId>
//
// Env: BRIDGE_DATA_DIR, BRIDGE_RETURN_URL, BRIDGE_RETURN_SECRET.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FileStore } from '../src/store/store.js';
import { createReturnEnvelope } from '../src/contracts/returnContract.js';

export function appendChannelEvent(dataDir, event) {
  const dir = path.resolve(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'channel-events.jsonl');
  const line = { channel: 'orca_local', ...event, at: event.at || new Date().toISOString() };
  fs.appendFileSync(file, `${JSON.stringify(line)}\n`, 'utf8');
  return line;
}

export async function emitReturn({ dataDir, taskId, fetchImpl = globalThis.fetch, env = process.env }) {
  const store = new FileStore(dataDir);
  const task = store.getTask(taskId);
  if (!task) throw new Error(`task not found: ${taskId}`);
  const result = store.getResult(taskId);
  const envelope = createReturnEnvelope({ task, result });
  appendChannelEvent(dataDir, {
    event: 'return.emitted',
    task_id: task.id,
    correlation_id: envelope.correlation_id,
    state: envelope.status,
    at: envelope.at,
  });
  const url = env.BRIDGE_RETURN_URL;
  if (url) {
    const body = JSON.stringify(envelope);
    const headers = { 'Content-Type': 'application/json' };
    const secret = env.BRIDGE_RETURN_SECRET;
    if (secret) {
      const timestamp = String(Math.floor(Date.now() / 1000));
      const deliveryId = `return-${task.id}`;
      const { createHmac } = await import('node:crypto');
      const sig = createHmac('sha256', secret).update(`${timestamp}.${deliveryId}.${body}`).digest('hex');
      headers['X-Bridge-Timestamp'] = timestamp;
      headers['X-Bridge-Delivery-Id'] = deliveryId;
      headers['X-Bridge-Signature'] = `sha256=${sig}`;
    }
    const res = await fetchImpl(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`return POST failed: HTTP ${res.status}`);
  }
  return envelope;
}

async function main() {
  const taskId = process.argv[2];
  if (!taskId) { console.error('usage: return-result.mjs <taskId>'); process.exit(2); }
  const dataDir = process.env.BRIDGE_DATA_DIR || path.join(process.cwd(), '.bridge-data');
  const envelope = await emitReturn({ dataDir, taskId });
  console.log(JSON.stringify(envelope, null, 2));
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((err) => { console.error(`Error: ${err && err.message ? err.message : err}`); process.exit(1); });
}
