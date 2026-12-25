// The offscreen document owns microphone tracks; the worker owns API access.
globalThis.DrewieVoice = (() => {
  let creating;
  const micURL = chrome.runtime.getURL('microphone.html');
  async function microphone(command, owner) {
    const result = await chrome.runtime.sendMessage({ target: 'drewie-microphone', command, owner });
    if (result?.error) throw new Error(result.error);
    if (!result?.data) throw new Error('The microphone is unavailable. Try again.');
    return result.data;
  }
  async function ensureDocument() {
    if ((await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [micURL] })).length) return;
    if (!creating) creating = chrome.offscreen.createDocument({ url: 'microphone.html', reasons: ['USER_MEDIA'], justification: 'Record the question while the learner circles the page.' }).finally(() => { creating = null; });
    await creating;
  }
  async function owner() { return (await chrome.storage.session.get('voiceOwner')).voiceOwner; }
  async function clear(tabId) {
    if (await owner() === tabId) await chrome.storage.session.remove('voiceOwner');
    await chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
  }
  async function cancelForTab(tabId) {
    if (await owner() !== tabId) return;
    await microphone('cancel', tabId).catch(() => {}); await clear(tabId);
  }
  async function handle(message, sender, api) {
    if (message.target === 'drewie-voice-worker') {
      if (sender.url !== micURL) throw new Error('Unknown microphone sender.');
      await clear(message.tabId);
      await chrome.tabs.sendMessage(message.tabId, { type: 'voice-expired' }).catch(() => {});
      return { ok: true };
    }
    if (message.type === 'voice-permission-ready') {
      if (!sender.url?.startsWith(chrome.runtime.getURL('microphone-setup.html') + '?')) throw new Error('Unknown permission sender.');
      await chrome.tabs.update(message.tabId, { active: true }).catch(() => {});
      await chrome.tabs.sendMessage(message.tabId, { type: 'voice-ready' }).catch(() => {});
      if (sender.tab?.id) await chrome.tabs.remove(sender.tab.id);
      return { ok: true };
    }
    const tabId = sender.tab?.id;
    if (!tabId) throw new Error('Open Drewie on a page first.');
    if (message.type === 'voice-cancel') { await cancelForTab(tabId); return { cancelled: true }; }
    if (message.type === 'voice-start') {
      if (!(await api('/api/voice/status')).configured) throw new Error('Save an OpenAI API key in Model connections to use voice input.');
      if (!(await chrome.storage.local.get('microphoneAllowed')).microphoneAllowed) {
        await chrome.tabs.create({ url: chrome.runtime.getURL(`microphone-setup.html?tab=${tabId}`) });
        return { needsPermission: true };
      }
      if (await owner()) throw new Error('A recording is already active. Stop it before starting another.');
      // Reserve ownership before requesting the device so cancellation can reach a pending permission request.
      await chrome.storage.session.set({ voiceOwner: tabId });
      try {
        await ensureDocument();
        if (await owner() !== tabId) return { cancelled: true };
        const result = await microphone('start', tabId);
        if (await owner() !== tabId) { await microphone('cancel', tabId).catch(() => {}); return { cancelled: true }; }
        await chrome.action.setBadgeText({ tabId, text: 'MIC' }); return result;
      } catch (error) {
        await clear(tabId);
        if (/permission/i.test(error.message)) await chrome.storage.local.remove('microphoneAllowed');
        throw error;
      }
    }
    if (message.type === 'voice-stop') {
      if (await owner() !== tabId) throw new Error('No recording is active in this tab.');
      let audio;
      try { audio = await microphone('stop', tabId); }
      finally { await clear(tabId); }
      return api('/api/voice/transcribe', 'POST', audio, 60000);
    }
    throw new Error('Unknown voice request.');
  }
  return { handle, cancelForTab };
})();
