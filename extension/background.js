importScripts('voice-background.js');
const BASE = 'http://127.0.0.1:4317';
const activeJobs = new Map();

async function api(path, method = 'GET', body, timeout = 15000) {
  const { pairingToken } = await chrome.storage.local.get('pairingToken');
  const response = await fetch(BASE + path, {
    method, headers: { Authorization: `Bearer ${pairingToken || ''}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(timeout)
  }).catch(() => { throw new Error('Start Drewie’s local service with npm start, then try again.'); });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Drewie could not connect.');
  return result;
}

chrome.action.onClicked.addListener(async tab => {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['renderer.js', 'overlay.js'] });
    await chrome.action.setBadgeText({ tabId: tab.id, text: '' });
  } catch {
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    await chrome.action.setTitle({ tabId: tab.id, title: 'Drewie cannot draw on this browser page. Try a normal website. For setup, right-click → Options.' });
  }
});

async function handle(message, sender) {
  if (sender.id !== chrome.runtime.id) throw new Error('Unknown sender.');
  if (message.type?.startsWith('voice-') || message.target === 'drewie-voice-worker') return DrewieVoice.handle(message, sender, api);
  if (message.type === 'settings') { await chrome.runtime.openOptionsPage(); return { ok: true }; }
  if (message.type === 'connections') {
    const { pairingToken } = await chrome.storage.local.get('pairingToken');
    await chrome.tabs.create({ url: BASE + '/connections#token=' + encodeURIComponent(pairingToken || '') });
    return { ok: true };
  }
  if (message.type === 'health') return api('/api/health');
  if (message.type === 'memory-status') return api('/api/memory/status');
  if (message.type === 'memory-note') return api('/api/memory/note', 'POST', { note: message.note });
  if (message.type === 'demo') return api(`/api/demo?topic=${encodeURIComponent(String(message.topic || '').slice(0, 200))}`);
  const tab = sender.tab;
  if (!tab) throw new Error('Open Drewie on a page first.');
  if (message.type === 'recent') return { items: (await chrome.storage.local.get('recentJobs')).recentJobs || [] };
  if (message.type === 'restore') {
    const items = (await chrome.storage.local.get('recentJobs')).recentJobs || [];
    if (!items.some(item => item.id === message.id)) throw new Error('Unknown saved moment.');
    const job = await api(`/api/jobs/${encodeURIComponent(message.id)}?snapshot=1`);
    activeJobs.set(tab.id, job.id);
    await chrome.storage.session.set({ [`job:${tab.id}`]: job.id });
    return job;
  }
  if (message.type === 'capture') {
    const [active] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
    if (active?.id !== tab.id) throw new Error('Switch back to the page you want Drewie to see.');
    const data = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 65 });
    const [stillActive] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
    if (stillActive?.id !== tab.id) throw new Error('The active tab changed. Try again.');
    return { screenshot: data };
  }
  if (message.type === 'start') {
    const result = await api('/api/jobs', 'POST', message.input);
    activeJobs.set(tab.id, result.id);
    // Persist ownership because MV3 workers may be suspended between polls.
    await chrome.storage.session.set({ [`job:${tab.id}`]: result.id });
    const { recentJobs = [] } = await chrome.storage.local.get('recentJobs');
    await chrome.storage.local.set({ recentJobs: [{ id: result.id, title: message.input.context.title, created: Date.now() }, ...recentJobs].slice(0, 20) });
    return result;
  }
  if (message.type === 'poll' || message.type === 'cancel') {
    const id = activeJobs.get(tab.id) || (await chrome.storage.session.get(`job:${tab.id}`))[`job:${tab.id}`];
    if (id !== message.id) throw new Error('This sketch belongs to another tab.');
    return api(`/api/jobs/${encodeURIComponent(id)}`, message.type === 'cancel' ? 'DELETE' : 'GET');
  }
  throw new Error('Unknown Drewie request.');
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.target === 'drewie-microphone') return;
  handle(message, sender).then(data => respond({ data })).catch(error => respond({ error: error.message }));
  return true;
});

chrome.tabs.onRemoved.addListener(async tabId => {
  await DrewieVoice.cancelForTab(tabId);
  const key = `job:${tabId}`;
  const id = activeJobs.get(tabId) || (await chrome.storage.session.get(key))[key];
  // A closed source tab must not cancel a saved capture's model request.
  activeJobs.delete(tabId);
  await chrome.storage.session.remove(key);
});
