import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { captureStore } from '../server/captures.js';
import { createServer } from '../server/index.js';
import { demos } from '../server/demos.js';

test('capture is persisted before inference and result survives a service restart', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'drewie-captures-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const startServer = async generate => {
    const server = createServer({ token: 'test', captureDirectory: directory, generate });
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const request = (route, method = 'GET', body) => fetch(`http://127.0.0.1:${server.address().port}${route}`, { method, headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const close = () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    t.after(close); return { request, close };
  };
  let release;
  const first = await startServer(async input => {
    const files = (await readdir(directory)).filter(f => f.endsWith('.json'));
    assert.equal(files.length, 1);
    const record = JSON.parse(await readFile(path.join(directory, files[0]), 'utf8'));
    assert.equal(record.snapshot.screenshot, input.screenshot);
    assert.equal((await stat(path.join(directory, files[0]))).mode & 0o777, 0o600);
    return new Promise(resolve => { release = resolve; });
  });
  const input = { harness: 'codex', question: 'What is circled?', context: { title: 'Original page', markedRegion: { x: 10, y: 20 } }, screenshot: 'data:image/png;base64,YWJj' };
  const { id } = await (await first.request('/api/jobs', 'POST', input)).json();
  while (!release) await new Promise(r => setTimeout(r, 5));
  release(demos.attention);
  const store = captureStore(directory);
  let stored;
  for (let n = 0; n < 100; n++) { stored = await store.read(id); if (stored?.status === 'done') break; await new Promise(r => setTimeout(r, 5)); }
  assert.equal(stored.status, 'done');
  assert.equal((await (await first.request('/api/jobs/' + id)).json()).snapshot, undefined);
  await first.close();
  const second = await startServer(() => { throw Error('Restoring must not call the model again'); });
  const recovered = await (await second.request(`/api/jobs/${id}?snapshot=1`)).json();
  assert.equal(recovered.scene.title, demos.attention.title);
  assert.equal(recovered.snapshot.context.title, 'Original page');
  assert.equal(recovered.snapshot.screenshot, input.screenshot);
});

test('capture store bounds retention and never treats interrupted work as completed', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'drewie-retention-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = captureStore(directory, { limit: 2 });
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  for (let i = 0; i < ids.length; i++) await store.save({ id: ids[i], status: 'running', created: Date.now() + i, snapshot: { question: 'Saved' } });
  assert.equal(await store.read(ids[0]), null);
  assert.equal((await store.read(ids[2])).status, 'error');
  assert.equal((await store.read(ids[2])).snapshot.question, 'Saved');
  assert.equal(await store.read('../../secrets'), null);
});
