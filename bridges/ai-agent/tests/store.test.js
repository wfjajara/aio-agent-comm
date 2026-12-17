import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { FileStore } from '../src/store/store.js';

function tmpStore(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return new FileStore(dir);
}

const task = { id: 'task-001', state: 'CREATED', executor: 'mock', created_at: '2026-12-11T00:00:00Z' };

test('task roundtrip, listing order and missing task', (t) => {
  const store = tmpStore(t);
  store.saveTask(task);
  assert.deepEqual(store.getTask('task-001'), task);
  assert.equal(store.getTask('missing'), null);
  store.saveTask({ ...task, id: 'task-002', created_at: '2026-12-12T00:00:00Z' });
  assert.deepEqual(store.listTasks().map((x) => x.id), ['task-001', 'task-002']);
});

test('result roundtrip', (t) => {
  const store = tmpStore(t);
  const result = { task_id: 'task-001', status: 'succeeded', output: 'ok' };
  store.saveResult(result);
  assert.deepEqual(store.getResult('task-001'), result);
  assert.equal(store.getResult('nope'), null);
});

test('events append in order and sessions roundtrip', (t) => {
  const store = tmpStore(t);
  store.appendEvent({ task_id: 'task-001', type: 'task.created', at: '2026-12-11T00:00:00Z', payload: {} });
  store.appendEvent({ task_id: 'task-001', type: 'task.completed', at: '2026-12-11T00:01:00Z', payload: {} });
  assert.deepEqual(store.listEvents('task-001').map((e) => e.type), ['task.created', 'task.completed']);
  assert.deepEqual(store.listEvents('missing-ok'), []);
  store.saveSession('task-001', { executor: 'opencode', session_id: 'sess-1' });
  const session = store.getSession('task-001');
  assert.equal(session.session_id, 'sess-1');
  assert.equal(session.executor, 'opencode');
});

test('unsafe ids are rejected (path traversal guard)', (t) => {
  const store = tmpStore(t);
  assert.throws(() => store.getTask('../escape'), /safe store id/);
  assert.throws(() => store.saveTask({ ...task, id: 'a/b' }), /safe store id/);
  assert.throws(() => store.appendEvent({ task_id: '..', type: 'task.created' }), /safe store id/);
});

test('atomic write leaves no tmp files behind', (t) => {
  const store = tmpStore(t);
  store.saveTask(task);
  const leftovers = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.name.includes('.tmp-')) leftovers.push(p);
    }
  };
  walk(store.dataDir);
  assert.deepEqual(leftovers, []);
});
