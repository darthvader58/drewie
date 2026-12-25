const base = 'http://127.0.0.1:11435';
async function post(route, body) {
  const response = await fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Local model setup failed (${response.status}). Start Ollama and pull qwen2.5:7b first.`);
  return response.json();
}
await post('/api/show', { model: 'qwen2.5:7b' });
await post('/api/create', { model: 'drewie-memory', from: 'qwen2.5:7b',
  parameters: { num_ctx: 8192, num_predict: 2048 }, stream: false });
console.log('drewie-memory configured: Qwen2.5 7B, 8K context, bounded extraction.');
