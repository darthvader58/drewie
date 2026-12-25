import test from 'node:test';
import assert from 'node:assert/strict';
import { stepReader } from '../shared/partial-scene.js';
import { sceneSchemaFor, sceneSchema, validateGeometry } from '../shared/scene.js';
import { systemFor, SYSTEM } from '../server/prompt.js';
import { createServer, stepPublisher, validateInput } from '../server/index.js';

const shape = (over = {}) => ({ kind: 'circle', x: 100, y: 100, w: 80, h: 80, text: '', color: 'mint', cue: 'this circle', ...over });
const step = (title, over) => ({ title, explanation: 'Look at this circle.', shapes: [shape(over)] });
const scene = { title: 'A "steps": [ trap', intro: 'Hi \\ {[', steps: [step('one } ]'), step('two \\" {'), step('three')], check: '' };
const canvas = { height: 650 };

test('finished steps are read from partial JSON at any chunk size', () => {
  const text = JSON.stringify(scene, null, 1);
  for (const size of [1, 7, 64, text.length]) {
    const seen = [], feed = stepReader((s, i) => seen.push([s, i]));
    for (let i = 0; i < text.length; i += size) feed(text.slice(i, i + size));
    assert.deepEqual(seen, scene.steps.map((s, i) => [s, i]));
  }
  const early = [], feed = stepReader(s => early.push(s.title));
  feed(text.slice(0, text.indexOf('two') + 3));
  assert.deepEqual(early, ['one } ]'], 'the first step is ready before the lesson is');
});

test('published steps stay in order, stop at the first bad one, and are never rewritten', () => {
  const publisher = stepPublisher(canvas);
  publisher.add(step('one'), 0); publisher.add(step('one again'), 0);
  publisher.add(step('bad', { x: 950, w: 400 }), 1); publisher.add(step('three'), 2);
  assert.deepEqual(publisher.steps.map(s => s.title), ['one']);
  const final = publisher.finish({ ...scene, steps: [step('rewritten'), step('fixed'), step('three')] });
  assert.deepEqual(final.steps.map(s => s.title), ['one', 'fixed', 'three']);
});

test('a desktop canvas uses the display proportions and leaves the browser contract alone', () => {
  const tall = sceneSchemaFor(canvas).properties.steps.items.properties.shapes.items;
  assert.equal(tall.properties.y.maximum, 610); assert.ok(tall.required.includes('cue'));
  assert.equal(sceneSchemaFor(null), sceneSchema);
  assert.ok(!sceneSchema.properties.steps.items.properties.shapes.items.required.includes('cue'));
  const low = { steps: [step('low', { kind: 'highlight', y: 560, h: 70 })] };
  assert.doesNotThrow(() => validateGeometry(structuredClone(low), 650));
  assert.throws(() => validateGeometry(low), /beyond/);
  assert.equal(systemFor(null), SYSTEM);
  assert.doesNotMatch(systemFor(canvas), /1000×600|600 high|y=50\.\.420/);
  for (const height of [0, 299, 5000, 610.5, '650']) assert.throws(() => validateInput({ harness: 'claude', question: 'x', context: {}, canvas: { height } }));
});

test('the first step is available over the API while the lesson is still being written', async t => {
  let finish;
  const app = createServer({ token: 'test-token', generate: async (input, { onStep }) => {
    assert.deepEqual(input.canvas, canvas);
    onStep(structuredClone(scene.steps[0]), 0);
    await new Promise(resolve => { finish = resolve; });
    return structuredClone(scene);
  } });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve)); t.after(() => app.close());
  const { port } = app.address();
  const base = `http://127.0.0.1:${port}`, headers = { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' };
  const response = await fetch(base + '/api/jobs', { method: 'POST', headers, body: JSON.stringify({ harness: 'claude', question: 'Why?', context: {}, canvas, memory: false }) });
  assert.equal(response.status, 202, await response.clone().text());
  const { id } = await response.json();
  const get = async () => (await fetch(`${base}/api/jobs/${id}`, { headers })).json();
  const early = await get();
  assert.equal(early.status, 'running'); assert.deepEqual(early.steps.map(s => s.title), ['one } ]']);
  finish(); await new Promise(resolve => setTimeout(resolve, 20));
  const done = await get();
  assert.equal(done.status, 'done'); assert.equal(done.scene.steps.length, 3);
});
