document.getElementById('allow').onclick = async () => {
  const button = document.getElementById('allow'), status = document.getElementById('status'); button.disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    stream.getTracks().forEach(track => track.stop());
    await chrome.storage.local.set({ microphoneAllowed: true });
    status.textContent = 'Microphone ready. Returning to your page…';
    await chrome.runtime.sendMessage({ type: 'voice-permission-ready', tabId: Number(new URLSearchParams(location.search).get('tab')) });
  } catch (error) { status.textContent = 'Microphone access was not granted. Allow it in browser settings, then try again.'; button.disabled = false; }
};
