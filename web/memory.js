const params = new URLSearchParams(location.hash.slice(1));
document.getElementById('local-token').value = params.get('token') || '';
history.replaceState(null, '', location.pathname);
async function showBackend() {
  try {
    const response = await fetch('/api/memory/status', { headers: { Authorization: `Bearer ${document.getElementById('local-token').value.trim()}` } });
    if (!response.ok) return;
    const state = await response.json();
    document.getElementById('status').textContent = `Supermemory ${state.backend}: ${state.configured ? 'configured' : 'not configured'}. ${state.backend === 'local' ? 'Local storage, embeddings and extraction. No hosted fallback.' : 'Hosted storage and extraction.'}`;
    document.querySelector('label[for="api-key"]').textContent = `Supermemory ${state.backend} API key`;
  } catch { /* The connection form remains available. */ }
}
void showBackend();
document.getElementById('local-token').addEventListener('change', showBackend);
document.querySelector('form').onsubmit = async event => {
  event.preventDefault();
  const status = document.getElementById('status'), button = document.querySelector('button');
  status.textContent = 'Connecting your shared learning memory…'; button.disabled = true;
  try {
    const response = await fetch('/api/memory/config', { method: 'POST', headers: { Authorization: `Bearer ${document.getElementById('local-token').value.trim()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ apiKey: document.getElementById('api-key').value.trim() }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    document.getElementById('api-key').value = '';
    status.textContent = result.seeded ? `Connected! Your confirmed preferences are saved in ${result.namespace}.` : 'Key connected. Initial preferences could not be saved yet; check your Supermemory quota.';
  } catch (error) {
    if (!(error instanceof TypeError)) { status.textContent = error.message; return; }
    // Node's watch mode may restart when .env changes, after the key is saved.
    try {
      await new Promise(resolve => setTimeout(resolve, 1500));
      const response = await fetch('/api/memory/status', { headers: { Authorization: `Bearer ${document.getElementById('local-token').value.trim()}` } });
      const result = await response.json();
      if (!response.ok || !result.configured) throw error;
      document.getElementById('api-key').value = '';
      status.textContent = 'Shared memory is configured. The local service restarted while saving.';
    } catch { status.textContent = error.message; }
  }
  finally { button.disabled = false; }
};
