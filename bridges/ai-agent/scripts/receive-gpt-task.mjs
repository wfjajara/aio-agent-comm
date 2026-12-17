#!/usr/bin/env node
// G2 — Direct task receiver for canal 2 (ORCA_LOCAL): GPT -> AIO Agent Bridge.
// Local-first: binds to loopback only (no public port). The outbound
// connection is initiated by the local machine (git poller or tunneling),
// never by exposing a listener to the internet.
//
// POST /tasks with headers:
//   X-Bridge-Timestamp: <epoch-seconds>
//   X-Bridge-Delivery-Id: <delivery-id>
//   X-Bridge-Signature: sha256=<hex HMAC-SHA256(secret, "<ts>.<id>.<body>")>
//
// Env: BRIDGE_RECEIVE_HOST (default 127.0.0.1), BRIDGE_RECEIVE_PORT (8787),
//      BRIDGE_RECEIVE_SECRET (required), BRIDGE_DATA_DIR, BRIDGE_POLICY_PATH.
//
// Exports verifySignature/handleTaskPayload for tests.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FileStore } from '../src/store/store.js';
import { createPolicy } from '../src/policy/policy.js';
import { TaskService, ValidationError } from '../src/services/taskService.js';
import { OpenCodeRunner } from '../src/runners/opencodeRunner.js';
import { OrcaRunner } from '../src/runners/orcaRunner.js';
import { MockRunner } from '../src/runners/mockRunner.js';

export const TIMESTAMP_TOLERANCE_SEC = 300;

export function verifySignature({ secret, timestamp, deliveryId, body, signature, nowSec = Math.floor(Date.now() / 1000) }) {
  if (!secret) return { ok: false, error: 'receiver secret not configured' };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return { ok: false, error: 'invalid timestamp' };
  if (Math.abs(nowSec - ts) > TIMESTAMP_TOLERANCE_SEC) return { ok: false, error: 'timestamp outside tolerance' };
  if (!deliveryId) return { ok: false, error: 'missing delivery id' };
  const expected = crypto.createHmac('sha256', String(secret))
    .update(`${timestamp}.${deliveryId}.${body}`)
    .digest('hex');
  const provided = String(signature || '').replace(/^sha256=/i, '').trim();
  if (provided.length !== expected.length) return { ok: false, error: 'invalid signature' };
  const ok = crypto.timingSafeEqual(Buffer.from(provided, 'utf8'), Buffer.from(expected, 'utf8'));
  return ok ? { ok: true } : { ok: false, error: 'invalid signature' };
}

export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function loadPolicy(cwd) {
  const policyPath = process.env.BRIDGE_POLICY_PATH || path.join(cwd, '.bridge-policy.json');
  if (fs.existsSync(policyPath)) {
    const raw = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
    return createPolicy({
      allowedDirs: raw.allowedDirs || [],
      executors: raw.executors || ['opencode', 'mock', 'orca'],
      operations: raw.operations || ['inspect', 'run_tests', 'edit', 'custom'],
      maxTimeoutMs: raw.maxTimeoutMs || 900000,
      maxAuthAgeMs: raw.maxAuthAgeMs ?? null,
    });
  }
  return createPolicy({ allowedDirs: [cwd] });
}

export function buildService(cwd) {
  const dataDir = process.env.BRIDGE_DATA_DIR || path.join(cwd, '.bridge-data');
  const store = new FileStore(dataDir);
  const policy = loadPolicy(cwd);
  const runners = {
    mock: new MockRunner(),
    opencode: new OpenCodeRunner({ binary: process.env.OPENCODE_BIN || undefined }),
    orca: new OrcaRunner(),
  };
  return new TaskService({ store, policy, runners });
}

/**
 * Validate and submit a GPT task payload. Enforces canal 2 destination and
 * idempotency by idempotency_key (existing task is returned, never re-run).
 */
export function handleTaskPayload({ service, payload }) {
  if (!payload || typeof payload !== 'object') {
    return { httpStatus: 400, body: { ok: false, error: 'payload must be a JSON object' } };
  }
  const input = payload.task && typeof payload.task === 'object' ? payload.task : payload;
  const destination = input.destination ?? 'ORCA_LOCAL';
  if (destination !== 'ORCA_LOCAL') {
    return { httpStatus: 422, body: { ok: false, error: `destination ${destination} is not handled by the AIO Agent Bridge (canal 2 = ORCA_LOCAL only)` } };
  }
  if (input.idempotency_key) {
    const existing = service.store.listTasks().find((t) => t.idempotency_key === input.idempotency_key);
    if (existing) {
      return {
        httpStatus: 200,
        body: { ok: true, idempotent: true, task_id: existing.id, state: existing.state },
      };
    }
  }
  try {
    const { task, verdict } = service.submit(input);
    return {
      httpStatus: verdict.allowed ? 202 : 201,
      body: { ok: true, task_id: task.id, state: task.state, allowed: verdict.allowed, reasons: verdict.reasons },
    };
  } catch (err) {
    if (err instanceof ValidationError) {
      return { httpStatus: 400, body: { ok: false, error: err.message, details: err.errors } };
    }
    return { httpStatus: 500, body: { ok: false, error: String(err && err.message ? err.message : err) } };
  }
}

export function createReceiver({ service, secret, log = () => {} }) {
  return http.createServer((req, res) => {
    const write = (status, obj) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    if (req.method !== 'POST' || (req.url || '').split('?')[0] !== '/tasks') {
      write(404, { ok: false, error: 'not found' });
      return;
    }
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 1024 * 1024) {
        write(413, { ok: false, error: 'payload too large' });
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const verdict = verifySignature({
        secret,
        timestamp: req.headers['x-bridge-timestamp'],
        deliveryId: req.headers['x-bridge-delivery-id'],
        body,
        signature: req.headers['x-bridge-signature'],
      });
      if (!verdict.ok) {
        log(`REJECT ${verdict.error}`);
        write(401, { ok: false, error: verdict.error });
        return;
      }
      let payload;
      try { payload = JSON.parse(body); } catch {
        write(400, { ok: false, error: 'invalid JSON body' });
        return;
      }
      const out = handleTaskPayload({ service, payload });
      log(`${out.httpStatus} ${out.body.ok ? 'ok' : 'error'} task_id=${out.body.task_id || '-'} state=${out.body.state || '-'}`);
      write(out.httpStatus, out.body);
    });
  });
}

async function main() {
  const cwd = process.cwd();
  const secret = process.env.BRIDGE_RECEIVE_SECRET;
  if (!secret) {
    console.error('Set BRIDGE_RECEIVE_SECRET before starting the receiver.');
    process.exit(2);
  }
  const service = buildService(cwd);
  const host = process.env.BRIDGE_RECEIVE_HOST || '127.0.0.1';
  const port = Number(process.env.BRIDGE_RECEIVE_PORT || 8787);
  const server = createReceiver({ service, secret, log: (m) => console.log(`RECEIVE ${m}`) });
  server.listen(port, host, () => {
    console.log(`AIO Agent Bridge receiver listening on http://${host}:${port}/tasks (loopback only)`);
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((err) => { console.error(`Error: ${err && err.message ? err.message : err}`); process.exit(1); });
}
