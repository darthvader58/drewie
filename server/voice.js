const MIME = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'mp4', 'audio/wav': 'wav' };
export function voiceConfigured() { return Boolean(process.env.DREWIE_OPENAI_API_KEY); }
export async function transcribeVoice(body, { fetcher = fetch, apiKey = process.env.DREWIE_OPENAI_API_KEY } = {}) {
  if (!apiKey) throw new Error('Save an OpenAI API key in Model connections to use voice input.');
  const mime = String(body?.mime || '').split(';')[0];
  if (!MIME[mime] || typeof body.audio !== 'string' || body.audio.length > 4000000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.audio)) throw new Error('Invalid voice recording. Record a question under 90 seconds.');
  const audio = Buffer.from(body.audio, 'base64');
  if (audio.length < 100 || audio.length > 3000000) throw new Error('The recording is empty or too large. Please try again.');
  const form = new FormData();
  form.append('file', new Blob([audio], { type: mime }), `question.${MIME[mime]}`);
  form.append('model', 'gpt-4o-mini-transcribe'); form.append('response_format', 'json');
  const response = await fetcher('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form, signal: AbortSignal.timeout(45000)
  });
  if (!response.ok) throw new Error(`Voice transcription failed (${response.status}). Check your OpenAI API connection and credits.`);
  const result = await response.json();
  const text = typeof result.text === 'string' ? result.text.trim() : '';
  if (!text) throw new Error('I didn’t catch any speech. Please try again.');
  if (text.length > 2000) throw new Error('That question is too long. Please record a shorter question.');
  return { text }; // Audio is never written to disk or learner memory.
}
