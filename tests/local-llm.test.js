import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { localLlmBridge } from '../server/local-llm.js';

test('local inference adapter rejects unpaired websites and confines inference to Ollama', async t => {
  const calls = [];
  const server = localLlmBridge('test-token', async (url, request) => {
    calls.push({ url, body: JSON.parse(request.body) });
    return Response.json({ ok: true });
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (route, extraHeaders = {}) => fetch(base + route, { method: 'POST', headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json', ...extraHeaders }, body: JSON.stringify({ model: 'drewie-memory', messages: [], max_tokens: 90000, reasoning_effort: 'high' }) });
  assert.equal((await request('/v1/chat/completions', { Origin: 'https://example.com' })).status, 403);
  assert.equal((await request('/v1/chat/completions', { Authorization: 'wrong' })).status, 403);
  assert.equal((await request('/admin')).status, 404);
  assert.equal(calls.length, 0);
  assert.equal((await request('/v1/chat/completions')).status, 200);
  assert.equal(calls[0].url, 'http://127.0.0.1:11435/v1/chat/completions');
  assert.equal(calls[0].body.reasoning_effort, 'none'); assert.equal(calls[0].body.max_tokens, 2048);
});
