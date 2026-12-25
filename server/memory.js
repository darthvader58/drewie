import { Supermemory } from 'supermemory';
import { randomUUID } from 'node:crypto';

export function memoryNamespace() { return process.env.SUPERMEMORY_NAMESPACE || 'drewie_shashwat_learning'; }
export function memoryConnection(env = process.env) {
  const backend = env.DREWIE_MEMORY_BACKEND || 'local';
  if (backend === 'local') {
    const baseUrl = env.SUPERMEMORY_BASE_URL || 'http://127.0.0.1:6767';
    const url = new URL(baseUrl);
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('Local memory must use a loopback HTTP address. Hosted fallback is disabled.');
    }
    return { backend, baseUrl, apiKey: env.SUPERMEMORY_LOCAL_API_KEY, keyName: 'SUPERMEMORY_LOCAL_API_KEY' };
  }
  if (backend === 'hosted') return { backend, baseUrl: 'https://api.supermemory.ai', apiKey: env.SUPERMEMORY_API_KEY, keyName: 'SUPERMEMORY_API_KEY' };
  throw new Error('Choose exactly one memory backend: local or hosted.');
}
export function memoryConfigured() { return Boolean(memoryConnection().apiKey); }
export function memoryStatus() {
  const { backend, baseUrl, apiKey } = memoryConnection();
  return { backend, baseUrl, configured: Boolean(apiKey), namespace: memoryNamespace() };
}
export function memoryClient(apiKey) {
  const connection = memoryConnection();
  if (!(apiKey || connection.apiKey)) throw new Error(`Supermemory ${connection.backend} is not configured.`);
  return new Supermemory({ apiKey: apiKey || connection.apiKey, baseUrl: connection.baseUrl, timeoutInSeconds: 8, maxRetries: 0 });
}
export function learningQuery(input) {
  return [input.question, input.context?.title, input.context?.selection].filter(Boolean).join('\n').slice(0, 2000);
}
export function compactMemory(profile, results) {
  const text = item => String(typeof item === 'string' ? item : item?.memory || '').slice(0, 800);
  return {
    preferences: (profile?.static || []).map(text).filter(Boolean).slice(0, 12),
    recentLearning: (profile?.dynamic || []).map(text).filter(Boolean).slice(0, 12),
    relevant: (results || []).slice(0, 6).map(r => ({ text: String(r.memory || r.chunk || '').slice(0, 1200), inferred: r.isInference === true }))
  };
}
export async function recallLearning(question, signal, client = memoryClient(), namespace = memoryNamespace()) {
  const options = { abortSignal: signal, timeoutInSeconds: 8, maxRetries: 0 };
  const [profile, search, preferences] = await Promise.all([
    client.profile(namespace, {}, options),
    client.search(namespace, { query: question.slice(0, 2000), limit: 6, searchMode: 'hybrid' }, options),
    client.search(namespace, { query: 'The learner’s explicit preferences for explanations, interaction and memory', limit: 6, searchMode: 'hybrid',
      filter: { operator: 'or', operands: [
        { field: 'type', operator: 'eq', value: 'explicit-preferences' },
        { field: 'type', operator: 'eq', value: 'explicit-note' }
      ] } }, options)
  ]);
  const memory = compactMemory(profile.profile, search.results);
  // Explicit statements remain useful while model-derived profiles are forming.
  const stated = (preferences.results || []).filter(r => r.isInference !== true).map(r => String(r.memory || r.chunk || '').slice(0, 1600)).filter(Boolean);
  memory.preferences = [...new Set([...memory.preferences, ...stated])].slice(0, 12);
  return memory;
}
export function lessonMemory(input, scene) {
  return [
    'Learning session with Drewie. This records what was asked and taught, NOT proof of understanding.',
    `Learner asked: ${input.question}`,
    `Source title: ${String(input.context.title || '').slice(0, 300)}`,
    `Source page: ${String(input.context.url || '').slice(0, 500)}`,
    `Video position: ${input.context.video?.time ?? 'not supplied'} seconds.`,
    `Drewie taught: ${scene.title}`,
    ...scene.steps.map(s => `${s.title}: ${s.explanation}`),
    `Unanswered understanding check: ${scene.check}`,
    `Drawing harness: ${input.harness}. Reviewer: ${input.review ? input.reviewer || 'same' : 'none'}.`
  ].join('\n');
}
export async function rememberLesson(input, scene, signal, client = memoryClient(), namespace = memoryNamespace()) {
  return client.add(namespace, {
    id: `drewie-lesson-${randomUUID()}`, content: lessonMemory(input, scene),
    supportingContext: 'Track learning topics, explicit preferences, questions, and explanations. An explanation is not evidence of mastery. Preserve uncertainties. The user is the learner; Drewie is the assistant.',
    metadata: { source: 'drewie', type: 'lesson', harness: input.harness },
    date: new Date().toISOString(), dreaming: 'instant'
  }, { abortSignal: signal });
}
export const SEED = 'The learner is building and using Drewie, a friendly, patient visual teaching assistant. They want spoken and written explanations with animated transparent drawings directly on the existing YouTube video frame, article, Canvas lecture, slide, or research paper. They do not want a separate teaching website or an opaque whiteboard covering the source. Drewie must not navigate; the learner controls navigation. A right-edge button opens the prompt panel, with optional freehand circling of confusing regions. Example: draw a right triangle and explain Pythagoras directly on the video screen. They want shared learning context across Claude Code, GPT via Codex, and models via OpenCode. Other example interests are transformer architecture, mixture of experts, and virtual memory, not established mastery. Browser drawing is the hackathon scope; desktop app drawing is a later goal. Capture the confusing moment immediately so the learner can keep browsing while Drewie thinks. The learner prefers local memory with local extraction and no automatic hosted fallback.';
