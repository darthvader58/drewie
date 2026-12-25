import test from 'node:test';
import assert from 'node:assert/strict';
import { runNebius } from '../server/nebius.js';
import { validateInput, validateScene } from '../server/index.js';
import { demos } from '../server/demos.js';

test('Nebius NVIDIA vision route sends actual pixels and returns renderable teaching steps', async t => {
  const original = { key: process.env.DREWIE_NEBIUS_API_KEY, vision: process.env.DREWIE_NEBIUS_VISION_MODEL };
  t.after(() => {
    for (const [name, value] of [['DREWIE_NEBIUS_API_KEY', original.key], ['DREWIE_NEBIUS_VISION_MODEL', original.vision]]) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  });
  process.env.DREWIE_NEBIUS_API_KEY = 'synthetic-nebius-key';
  process.env.DREWIE_NEBIUS_VISION_MODEL = 'nvidia/test-vision';
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, ...options, body: JSON.parse(options.body) });
    return Response.json({ choices: [{ message: { content: JSON.stringify(demos.memory) }, finish_reason: 'stop' }] });
  };
  const args = { model: 'nvidia/test-vision', prompt: 'Explain the circled page table.', screenshot: 'data:image/png;base64,AAAA', signal: new AbortController().signal, fetcher };
  const scene = await runNebius(args);
  validateScene(scene);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.tokenfactory.nebius.com/v1/chat/completions');
  assert.equal(calls[0].body.model, 'nvidia/test-vision');
  assert.equal(calls[0].body.messages[1].content[1].image_url.url, args.screenshot);
  assert.equal(calls[0].body.response_format.json_schema.schema.properties.steps.type, 'array');
  assert.equal(validateInput({ harness: 'nebius', reviewer: 'nebius', question: 'Why?', context: {} }).harness, 'nebius');
  await assert.rejects(runNebius({ ...args, fetcher: async () => Response.json({ private: 'secret' }, { status: 402 }) }), error => error.message.includes('402') && !error.message.includes('secret'));
  await assert.rejects(runNebius({ ...args, fetcher: async () => Response.json({ choices: [{ finish_reason: 'length' }] }) }), /response limit/);
  delete process.env.DREWIE_NEBIUS_VISION_MODEL;
  await assert.rejects(runNebius(args), /vision-capable/);
});

test('text-only NVIDIA receives explicit visual observations instead of silently losing the capture', async t => {
  const names = ['DREWIE_NEBIUS_API_KEY', 'DREWIE_NEBIUS_VISION_MODEL'];
  const old = names.map(name => process.env[name]);
  t.after(() => names.forEach((name, i) => { if (old[i] === undefined) delete process.env[name]; else process.env[name] = old[i]; }));
  process.env.DREWIE_NEBIUS_API_KEY = 'synthetic-key';
  process.env.DREWIE_NEBIUS_VISION_MODEL = 'test/vision';
  const calls = [];
  await runNebius({ model: 'nvidia/test-reasoner', prompt: 'Why the offset?', screenshot: 'data:image/png;base64,AAAA', signal: new AbortController().signal,
    fetcher: async (url, options) => {
      const body = JSON.parse(options.body); calls.push(body);
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(calls.length === 1 ? { markedContent: 'offset = 564', visibleContent: 'Page table', observations: [], uncertainties: '' } : demos.memory) } }] });
    }
  });
  assert.deepEqual(calls.map(c => c.model), ['test/vision', 'nvidia/test-reasoner']);
  assert.match(calls[1].messages[1].content, /offset = 564/);
  assert.match(calls[1].messages[1].content, /did not receive image pixels/);
});
