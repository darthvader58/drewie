import test from 'node:test';
import assert from 'node:assert/strict';
import { validateInput } from '../server/index.js';
import { lessonPrompt } from '../server/prompt.js';
import { demos } from '../server/demos.js';
import { generateLesson } from '../server/harness.js';
import { validateScene } from '../server/index.js';

test('follow-ups include prior exchange and the actual displayed drawing', () => {
  const input = validateInput({ harness: 'opencode', question: 'Why this arrow?', context: {},
    conversation: { title: demos.attention.title, drawing: demos.attention.steps[0], turns: [{ question: 'Explain attention', answer: 'Each token supplies information.' }] } });
  const prompt = lessonPrompt(input);
  assert.match(prompt, /Why this arrow/); assert.match(prompt, /Each token supplies information/);
  assert.match(prompt, /complete replacement steps/); assert.match(prompt, /"shapes"/);
  assert.throws(() => validateInput({ ...input, conversation: { ...input.conversation, turns: Array(201).fill({ question: 'q', answer: 'a' }) } }), /Invalid drawing conversation/);
  assert.throws(() => validateInput({ ...input, conversation: { ...input.conversation, drawing: { ...input.conversation.drawing, shapes: [{ kind: 'script', x: 1 }] } } }), /Invalid drawing conversation/);
});

test('a model repairs invalid geometry before the drawing is published', async () => {
  const invalid = structuredClone(demos.attention);
  invalid.steps[0].shapes[0].w = -30;
  let calls = 0;
  const result = await generateLesson({ harness: 'opencode', question: 'Explain attention', context: {} }, {
    signal: new AbortController().signal, onStatus: () => {}, validate: validateScene,
    runners: { opencode: async ({ prompt }) => {
      calls++;
      if (calls === 1) return invalid;
      assert.match(prompt, /Repair this drawing/);
      return demos.attention;
    } }
  });
  assert.equal(calls, 2); assert.equal(result.title, demos.attention.title);
});
