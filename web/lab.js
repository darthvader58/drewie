let token = '', topic = 'attention', openPromise;
const notes = {
  attention: ['TRANSFORMER ARCHITECTURE', 'How does a word find its context?', 'Imagine reading “the cat sat on the mat.” Each token needs information from the other tokens to build a useful representation. Self-attention compares a query with keys, converts similarity scores into weights, and uses those weights to combine values.', 'Attention(Q, K, V) = softmax(QKᵀ / √dₖ + mask)V'],
  moe: ['MIXTURE OF EXPERTS', 'What if every token could choose its helpers?', 'A sparse mixture-of-experts layer routes each token to a small subset of expert networks. A learned router scores the experts, selects a few of them, and combines their outputs with routing weights. The networks learn their specialties rather than being assigned human subject labels.', 'token → router → selected experts → weighted output'],
  memory: ['OPERATING SYSTEMS', 'How does an address find its way to RAM?', 'A program uses virtual addresses. The memory management unit translates a virtual page number into a physical frame number, consulting the TLB and page tables. The offset within the page stays the same. Permissions and valid mappings determine whether access is allowed.', 'virtual page + offset → physical frame + same offset']
};
document.querySelector('.hero-mascot').innerHTML = globalThis.DrewieDrawing.mascot;
async function api(path, method = 'GET', body) {
  const res = await fetch(path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error); return data;
}
globalThis.__DREWIE_LAB__ = { send: async message => {
  if (message.type === 'demo') return api('/api/demo?topic=' + encodeURIComponent(message.topic));
  if (message.type === 'memory-status') return api('/api/memory/status');
  if (message.type === 'memory-note') return api('/api/memory/note', 'POST', { note: message.note });
  if (message.type === 'start') return api('/api/jobs', 'POST', message.input);
  if (message.type === 'poll') return api('/api/jobs/' + message.id);
  if (message.type === 'cancel') return api('/api/jobs/' + message.id, 'DELETE');
  if (message.type === 'settings') { globalThis.__drewie?.close(); document.querySelector('.setup details').open = true; document.getElementById('pairing').focus(); return {}; }
  throw new Error('This action requires the browser extension.');
} };
function openDrewie() {
  if (globalThis.__drewie) return Promise.resolve();
  if (openPromise) return openPromise;
  openPromise = new Promise(resolve => {
    window.addEventListener('drewie-ready', () => { openPromise = null; resolve(); }, { once: true });
    const script = document.createElement('script'); script.src = '/overlay.js'; document.body.append(script);
  });
  return openPromise;
}
document.querySelectorAll('.launch').forEach(button => button.onclick = async () => { await openDrewie(); document.querySelector('drewie-companion').shadowRoot.querySelector('.launcher').click(); });
document.querySelectorAll('[data-topic]').forEach(button => button.onclick = () => {
  topic = button.dataset.topic;
  document.querySelectorAll('[data-topic]').forEach(b => b.classList.toggle('selected', b === button));
  const [subject, title, body, formula] = notes[topic];
  document.getElementById('subject').textContent = subject; document.getElementById('article-title').textContent = title;
  document.getElementById('article-body').textContent = body; document.getElementById('formula').textContent = formula;
});
document.querySelector('.demo-launch').onclick = async () => {
  await openDrewie(); const shadow = document.querySelector('drewie-companion').shadowRoot;
  shadow.querySelector('.launcher').click();
  document.querySelector('drewie-companion textarea').value = topic === 'attention' ? 'Explain attention' : topic === 'moe' ? 'Explain mixture of experts' : 'Explain virtual memory';
  shadow.querySelector('.demo').click();
};
document.getElementById('pair').onclick = async () => {
  token = document.getElementById('pairing').value.trim();
  try { await api('/api/health'); document.getElementById('pair-status').textContent = 'Connected. Open Drewie and choose your drawing model.'; document.getElementById('pairing').value = ''; }
  catch (e) { document.getElementById('pair-status').textContent = e.message; }
};
