import { randomUUID } from 'node:crypto';
import { memoryClient, memoryStatus } from '../server/memory.js';
if (memoryStatus().backend !== 'local') throw new Error('This check must use local memory.');
const client = memoryClient();
const namespace = `drewie_extraction_test_${randomUUID().replaceAll('-', '')}`;
try {
  await client.add(namespace, { id: 'fixture', content: 'Test learner Alex prefers short visual explanations over audio. Alex is currently studying virtual memory and page tables.',
    supportingContext: 'This is a synthetic test learner, separate from the real user. Extract their explicit learning preferences and current learning topic.',
    taskType: 'memory', dreaming: 'instant' });
  const start = Date.now(); let memories = 0;
  while (Date.now() - start < 120000) {
    const doc = await client.documents.get(namespace, 'fixture', { include: ['memories'] });
    memories = doc.memories?.length || 0;
    if (memories) break;
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  console.log(JSON.stringify({ backend: 'local', derivedMemories: memories, seconds: Math.round((Date.now() - start) / 1000), isolatedTest: true }));
  if (!memories) process.exitCode = 1;
} finally {
  await client.namespaces.delete(namespace);
  console.log('Isolated extraction fixture removed.');
}
