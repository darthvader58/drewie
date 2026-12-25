import { recallLearning, memoryConfigured, memoryNamespace, memoryStatus } from '../server/memory.js';
if (!memoryConfigured()) throw new Error('Supermemory is not configured.');
const memory = await recallLearning('Drewie visual teaching assistant and learning preferences', AbortSignal.timeout(15000));
console.log(JSON.stringify({ ...memoryStatus(), preferences: memory.preferences.length, recentLearning: memory.recentLearning.length, relevantResults: memory.relevant.length, drewieContextFound: /Drewie|visual|learning/i.test(JSON.stringify(memory)) }));
