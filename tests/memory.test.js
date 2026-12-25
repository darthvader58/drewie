import test from 'node:test';
import assert from 'node:assert/strict';
import { recallLearning, rememberLesson, lessonMemory, memoryConnection, learningQuery } from '../server/memory.js';
import { generateLesson } from '../server/harness.js';
import { validateScene } from '../server/index.js';
import { demos } from '../server/demos.js';

test('local memory never picks up a hosted credential or remote URL', () => {
  const local = memoryConnection({ SUPERMEMORY_API_KEY: 'hosted-secret' });
  assert.equal(local.backend, 'local'); assert.equal(local.apiKey, undefined);
  assert.equal(local.baseUrl, 'http://127.0.0.1:6767');
  assert.equal(memoryConnection({ SUPERMEMORY_LOCAL_API_KEY: 'local-secret', SUPERMEMORY_API_KEY: 'hosted-secret' }).apiKey, 'local-secret');
  assert.throws(() => memoryConnection({ SUPERMEMORY_BASE_URL: 'https://api.supermemory.ai' }), /loopback/);
  assert.throws(() => memoryConnection({ DREWIE_MEMORY_BACKEND: 'auto' }), /exactly one/);
  assert.equal(memoryConnection({ DREWIE_MEMORY_BACKEND: 'hosted', SUPERMEMORY_API_KEY: 'explicit-hosted' }).apiKey, 'explicit-hosted');
});
test('vague questions recall the current topic without complete page contents', () => {
  assert.equal(learningQuery({ question: 'Explain this', context: { title: 'Virtual memory', selection: 'Page table', visibleText: 'PRIVATE_PAGE' } }), 'Explain this\nVirtual memory\nPage table');
});

test('every memory operation is scoped to the same learner namespace', async () => {
  const calls = [];
  const client = {
    profile: async namespace => { calls.push(['profile', namespace]); return { profile: { static: [{ memory: 'Prefers examples' }], dynamic: [{ memory: 'Studying attention' }] } }; },
    search: async (namespace, request) => { calls.push(['search', namespace]); if (request.filter) return { results: [{ chunk: 'Prefers examples', isInference: false }] }; assert.equal(request.query, 'attention'); return { results: [{ memory: 'Asked about queries', isInference: false }] }; },
    add: async (namespace, request) => { calls.push(['add', namespace]); assert.ok(request.content.includes('NOT proof of understanding')); return { id: 'lesson-1' }; }
  };
  const signal = new AbortController().signal;
  const memory = await recallLearning('attention', signal, client, 'learner-one');
  assert.deepEqual(memory.preferences, ['Prefers examples']);
  await rememberLesson({ question: 'attention', context: {}, harness: 'codex' }, demos.attention, signal, client, 'learner-one');
  assert.deepEqual(calls, [['profile', 'learner-one'], ['search', 'learner-one'], ['search', 'learner-one'], ['add', 'learner-one']]);
});
test('memory persists summaries without screenshot bytes or complete page text', () => {
  const summary = lessonMemory({ question: 'Explain this', context: { visibleText: 'PRIVATE_FULL_PAGE', title: 'Lecture' }, screenshot: 'PRIVATE_IMAGE', harness: 'codex' }, demos.attention);
  assert.ok(!summary.includes('PRIVATE_FULL_PAGE')); assert.ok(!summary.includes('PRIVATE_IMAGE'));
  assert.match(summary, /Unanswered understanding check/);
});
test('planner and reviewer receive identical shared memory across harnesses', async () => {
  const prompts = [];
  const run = async args => { prompts.push(args.prompt); return demos.attention; };
  await generateLesson({ harness: 'codex', reviewer: 'claude', review: true, question: 'Explain this', context: {}, learningMemory: { preferences: ['Use concrete examples'] } }, {
    signal: new AbortController().signal, onStatus: () => {}, validate: validateScene, runners: { codex: run, claude: run }
  });
  assert.equal(prompts.length, 2); prompts.forEach(prompt => assert.match(prompt, /Use concrete examples/));
});
