import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { transcribeVoice } from '../server/voice.js';
import { createServer } from '../server/index.js';
const recording = { audio: Buffer.alloc(150, 1).toString('base64'), mime: 'audio/webm;codecs=opus' };
test('voice sends bounded audio to transcription and returns only the transcript', async () => {
  const result = await transcribeVoice(recording, { apiKey: 'test-key', fetcher: async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/audio/transcriptions');
    assert.equal(options.headers.Authorization, 'Bearer test-key');
    assert.equal(options.body.get('model'), 'gpt-4o-mini-transcribe');
    assert.equal(options.body.get('file').type, 'audio/webm');
    assert.equal(options.body.get('file').size, 150);
    return Response.json({ text: ' Explain this arrow. ' });
  } });
  assert.deepEqual(result, { text: 'Explain this arrow.' });
});
test('voice rejects missing credentials, invalid payloads, failed providers and empty speech', async () => {
  await assert.rejects(transcribeVoice(recording, { apiKey: '' }), /API key/);
  for (const value of [{ ...recording, mime: 'text/html' }, { ...recording, audio: '!' }, { ...recording, audio: 'a'.repeat(4000001) }, { ...recording, audio: 'YQ==' }]) {
    await assert.rejects(transcribeVoice(value, { apiKey: 'test', fetcher: () => { throw Error('must not send'); } }), /recording|Recording/);
  }
  await assert.rejects(transcribeVoice(recording, { apiKey: 'test', fetcher: async () => new Response('secret error', { status: 401 }) }), /failed \(401\)/);
  await assert.rejects(transcribeVoice(recording, { apiKey: 'test', fetcher: async () => Response.json({ text: ' ' }) }), /catch any speech/);
});
test('transcription endpoint requires pairing and rejects website origins before touching audio', async t => {
  let calls = 0;
  const server = createServer({ token: 'test', transcribe: async data => { calls++; assert.deepEqual(data, recording); return { text: 'hello' }; } });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const url = `http://127.0.0.1:${server.address().port}/api/voice/transcribe`;
  const options = { method: 'POST', body: JSON.stringify(recording), headers: { 'Content-Type': 'application/json' } };
  assert.equal((await fetch(url, options)).status, 401);
  assert.equal((await fetch(url, { ...options, headers: { ...options.headers, Authorization: 'Bearer test', Origin: 'https://evil.test' } })).status, 403);
  assert.equal(calls, 0);
  assert.deepEqual(await (await fetch(url, { ...options, headers: { ...options.headers, Authorization: 'Bearer test' } })).json(), { text: 'hello' });
  assert.equal(calls, 1);
});
