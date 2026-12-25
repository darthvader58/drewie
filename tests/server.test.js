import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { createServer, validateScene, validateInput } from '../server/index.js';
import { demos } from '../server/demos.js';
import { generateLesson } from '../server/harness.js';

const input = { harness: 'codex', question: 'Explain attention', context: { title: 'Test lecture' } };
async function fixture(t, options = {}) {
  const server = createServer({ token: 'test-token', ...options });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (route, options = {}) => fetch(base + route, { ...options, headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json', ...options.headers } });
  return { base, request };
}
test('all prepared lessons conform to the render contract and stay on the board', () => {
  for (const scene of Object.values(demos)) assert.equal(validateScene(scene), scene);
  const malicious = structuredClone(demos.attention); malicious.steps[0].shapes[0].kind = 'script';
  assert.throws(() => validateScene(malicious));
  const overflow = structuredClone(demos.memory); overflow.steps[0].shapes[0].x = 950;
  assert.throws(() => validateScene(overflow), /beyond/);
});
test('diagrams that spill into the caption band are fitted above it without moving source highlights', () => {
  const scene = { title: 'Fit', intro: '', check: '', steps: [{ title: 'Low', explanation: 'x', shapes: [
    { kind: 'box', x: 100, y: 60, w: 200, h: 80, text: 'Top', color: 'mint' },
    { kind: 'box', x: 100, y: 470, w: 250, h: 70, text: 'u = W(log 25)', color: 'peach' },
    { kind: 'highlight', x: 600, y: 500, w: 200, h: 60, text: '', color: 'purple' }
  ] }] };
  const [top, low, highlight] = validateScene(scene).steps[0].shapes;
  assert.ok(low.y + low.h <= 430, 'box leaves the caption band');
  assert.ok(top.y >= 10 && top.y <= 60, 'the diagram shifts up before it shrinks');
  assert.ok(low.w >= 250 * 0.85, 'shapes shrink only as much as the band requires');
  assert.ok(Math.abs(low.w / low.h - 250 / 70) < 0.01, 'shapes keep their proportions');
  assert.deepEqual([highlight.x, highlight.y], [600, 500], 'highlights still mark real page content');
  const fitted = structuredClone(scene.steps[0].shapes);
  assert.deepEqual(validateScene(scene).steps[0].shapes, fitted, 'fitting is idempotent');
});
test('input bounds and supported harnesses are enforced', () => {
  for (const harness of ['claude', 'codex', 'gpt-opencode', 'opencode']) assert.equal(validateInput({ ...input, harness }).harness, harness);
  for (const bad of [{ question: '' }, { harness: 'shell' }, { reviewer: 'shell' }, { screenshot: 'https://private.test' }, { question: 'x'.repeat(2001) }, { context: 'not an object' }]) assert.throws(() => validateInput({ ...input, ...bad }));
});
test('local API rejects missing token, untrusted origins, and DNS rebinding hosts', async t => {
  const { base, request } = await fixture(t);
  assert.equal((await fetch(base + '/api/health')).status, 401);
  assert.equal((await request('/api/health', { headers: { Origin: 'https://malicious.test' } })).status, 403);
  const reboundStatus = await new Promise((resolve, reject) => {
    http.get(base + '/api/health', { headers: { Host: 'malicious.test', Authorization: 'Bearer test-token' } }, response => { response.resume(); resolve(response.statusCode); }).on('error', reject);
  });
  assert.equal(reboundStatus, 403);
  assert.equal((await request('/api/health')).status, 200);
  assert.equal((await fetch(base + '/api/demo?topic=memory')).status, 200);
});
test('real job pipeline publishes a validated scene and status', async t => {
  const { request } = await fixture(t, { generate: async (_, { onStatus }) => { onStatus('drawing'); return demos.attention; } });
  const start = await request('/api/jobs', { method: 'POST', body: JSON.stringify(input) });
  assert.equal(start.status, 202);
  const { id } = await start.json();
  const job = await (await request('/api/jobs/' + id)).json();
  assert.equal(job.status, 'done'); assert.equal(job.scene.title, demos.attention.title);
});
test('cancellation aborts work and prevents a late result from becoming visible', async t => {
  let finish, aborted = false;
  const { request } = await fixture(t, { generate: async (_, { signal }) => { signal.addEventListener('abort', () => { aborted = true; }); return new Promise(resolve => { finish = resolve; }); } });
  const { id } = await (await request('/api/jobs', { method: 'POST', body: JSON.stringify(input) })).json();
  assert.equal((await request('/api/jobs', { method: 'POST', body: JSON.stringify(input) })).status, 429);
  await request('/api/jobs/' + id, { method: 'DELETE' });
  finish(demos.attention);
  const job = await (await request('/api/jobs/' + id)).json();
  assert.equal(aborted, true); assert.equal(job.status, 'cancelled'); assert.equal(job.scene, undefined);
});
test('timeouts cancel model execution', async t => {
  let aborted = false;
  const { request } = await fixture(t, { timeoutMs: 25, generate: async (_, { signal }) => new Promise(resolve => { signal.addEventListener('abort', () => { aborted = true; resolve(demos.attention); }); }) });
  const { id } = await (await request('/api/jobs', { method: 'POST', body: JSON.stringify(input) })).json();
  await new Promise(resolve => setTimeout(resolve, 40));
  const job = await (await request('/api/jobs/' + id)).json();
  assert.equal(job.status, 'error'); assert.equal(aborted, true);
});
test('a Claude planner can hand its draft to a Codex reviewer', async () => {
  const calls = [];
  const result = await generateLesson({ ...input, harness: 'claude', review: true, reviewer: 'codex' }, {
    signal: new AbortController().signal, onStatus: () => {}, validate: validateScene,
    runners: {
      claude: async args => { calls.push(['claude', args]); return demos.attention; },
      codex: async args => { calls.push(['codex', args]); return demos.memory; }
    }
  });
  assert.deepEqual(calls.map(c => c[0]), ['claude', 'codex']);
  assert.match(calls[1][1].prompt, /Review this draft/);
  assert.match(calls[1][1].prompt, /Attention, one connection/);
  assert.equal(result.title, demos.memory.title);
});
