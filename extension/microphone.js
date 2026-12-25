let recorder, stream, chunks = [], owner, deadline, generation = 0;
function release() { clearTimeout(deadline); stream?.getTracks().forEach(track => track.stop()); stream = null; }
async function cancel() {
  generation++; release(); if (recorder?.state === 'recording') recorder.stop();
  recorder = null; chunks = []; owner = null;
}
async function handle(message) {
  if (message.command === 'start') {
    if (owner) throw new Error('Drewie’s microphone is already in use in another tab.');
    const current = ++generation; owner = message.owner;
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      if (current !== generation) { media.getTracks().forEach(track => track.stop()); throw new Error('Recording cancelled.'); }
      stream = media; chunks = [];
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32000 });
      recorder.ondataavailable = event => { if (current === generation && event.data.size) chunks.push(event.data); };
      recorder.start(250);
      deadline = setTimeout(async () => { const tabId = owner; await cancel(); chrome.runtime.sendMessage({ target: 'drewie-voice-worker', event: 'expired', tabId }).catch(() => {}); }, 90000);
      return { recording: true };
    } catch (error) { await cancel(); throw new Error(error.name === 'NotAllowedError' ? 'Microphone permission was denied. Open Drewie microphone setup and allow access.' : error.message); }
  }
  if (message.owner !== owner) throw new Error('This recording belongs to another tab.');
  if (message.command === 'cancel') { await cancel(); return { cancelled: true }; }
  if (message.command === 'stop') {
    if (!recorder || recorder.state !== 'recording') throw new Error('No recording is active.');
    clearTimeout(deadline);
    const current = recorder, currentGeneration = generation;
    try {
      await new Promise((resolve, reject) => { current.onstop = resolve; current.onerror = () => reject(new Error('Microphone recording failed.')); current.stop(); release(); });
      if (currentGeneration !== generation) throw new Error('Recording cancelled.');
      const blob = new Blob(chunks, { type: current.mimeType });
      if (blob.size > 3000000) throw new Error('Recording is too large. Try a shorter question.');
      const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob); });
      return { audio: data.split(',')[1], mime: current.mimeType };
    } finally { if (currentGeneration === generation) await cancel(); }
  }
  throw new Error('Unknown microphone command.');
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.target !== 'drewie-microphone' || sender.id !== chrome.runtime.id) return;
  handle(message).then(data => respond({ data })).catch(error => respond({ error: error.message })); return true;
});
