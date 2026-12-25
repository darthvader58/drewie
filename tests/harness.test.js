import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { runOpenCode } from '../server/harness.js';
import { demos } from '../server/demos.js';

test('OpenCode adapter sends a scoped session, model, image and schema then cleans up', async t => {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    requests.push({ method: req.method, path: req.url, body: raw ? JSON.parse(raw) : null });
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'POST' && req.url === '/session') res.end(JSON.stringify({ id: 'test-session' }));
    else if (req.method === 'POST' && req.url === '/session/test-session/message') res.end(JSON.stringify({ info: { structured: demos.attention }, parts: [] }));
    else if (req.method === 'DELETE' && req.url === '/session/test-session') res.end('true');
    else { res.statusCode = 404; res.end('{}'); }
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const previous = process.env.OPENCODE_URL;
  process.env.OPENCODE_URL = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { if (previous === undefined) delete process.env.OPENCODE_URL; else process.env.OPENCODE_URL = previous; return new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }); });
  const result = await runOpenCode({ prompt: 'Explain attention', screenshot: 'data:image/png;base64,AAAA', model: 'openai/example-model', signal: new AbortController().signal });
  assert.equal(result.title, demos.attention.title);
  assert.deepEqual(requests[0].body.permission, [
    { permission: '*', pattern: '*', action: 'deny' },
    { permission: 'StructuredOutput', pattern: '*', action: 'allow' }
  ]);
  assert.deepEqual(requests[1].body.model, { providerID: 'openai', modelID: 'example-model' });
  assert.equal(requests[1].body.parts[1].type, 'file');
  assert.equal(requests[1].body.format.type, 'json_schema');
  assert.equal(requests[2].method, 'DELETE');
});
