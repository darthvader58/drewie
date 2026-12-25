const pairing = document.getElementById('pairing');
pairing.value = new URLSearchParams(location.hash.slice(1)).get('token') || '';
history.replaceState(null, '', location.pathname);
const status = document.getElementById('status');
async function api(route, method = 'GET', body) {
  const response = await fetch(route, { method, headers: { Authorization: `Bearer ${pairing.value.trim()}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const result = await response.json(); if (!response.ok) throw new Error(result.error); return result;
}
async function check() {
  try { const s = await api('/api/connections'); document.getElementById('connections').textContent = `Nebius: ${s.nebius.apiKeyConfigured ? "API key saved" : "no API key saved"}${s.nebius.model ? " · " + s.nebius.model : " · model not configured"}. Claude: ${s.claude.apiKeyConfigured ? 'API key saved' : 'no API key saved'}. Codex: ${s.codex.apiKeyConfigured ? 'API key saved' : 'no API key saved'}. Saving a key does not switch your selected access mode.`; for (const p of ['claude', 'codex']) document.getElementById(p + '-mode').value = s[p].mode; }
  catch (error) { status.textContent = error.message; }
}
document.getElementById('check').onclick = check;
for (const provider of ['claude', 'codex']) document.getElementById(provider + '-mode').onchange = async event => {
  try { await api('/api/connections/mode', 'POST', { provider, mode: event.target.value }); status.textContent = 'Access mode saved. Test the connection below.'; }
  catch (error) { status.textContent = error.message; await check(); }
};
document.getElementById('key-form').onsubmit = async event => {
  event.preventDefault(); status.textContent = 'Verifying key…';
  try { await api('/api/connections', 'POST', { provider: document.getElementById('provider').value, apiKey: document.getElementById('api-key').value.trim() }); document.getElementById('api-key').value = ''; status.textContent = 'Key verified and saved locally. Run a live test below.'; await check(); }
  catch (error) { status.textContent = error.message; }
};
async function test(harness) {
  const buttons = [...document.querySelectorAll('button')]; buttons.forEach(b => { b.disabled = true; });
  try {
    const { id } = await api('/api/jobs', 'POST', { harness, question: 'Draw one simple right triangle and label the right angle.', context: { title: 'Connection test', visibleText: 'Synthetic connection test only.' }, memory: false });
    let job;
    do { job = await api('/api/jobs/' + id); status.textContent = job.message; if (job.status === 'running') await new Promise(r => setTimeout(r, 1000)); } while (job.status === 'running');
    if (job.status !== 'done') throw new Error(job.message);
    status.textContent = `${({ nebius: 'Nebius', codex: 'Codex', claude: 'Claude' })[harness]} works: generated “${job.scene.title}” (${job.scene.steps.length} steps).`;
  } catch (error) { status.textContent = error.message; }
  finally { buttons.forEach(b => { b.disabled = false; }); }
}
document.getElementById('test-claude').onclick = () => test('claude');
document.getElementById('test-codex').onclick = () => test('codex');
if (pairing.value) void check();

document.getElementById('test-nebius').onclick = () => test('nebius');
