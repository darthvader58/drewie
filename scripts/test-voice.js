import { chromium, expect } from '@playwright/test';
import { demos } from '../server/demos.js';
import { createServer } from '../server/index.js';
import { once } from 'node:events';
import { mkdtemp, cp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const options = { headless: true, ...(process.env.DREWIE_TEST_BROWSER ? { executablePath: process.env.DREWIE_TEST_BROWSER } : { channel: 'chromium' }) };
await mkdir('artifacts', { recursive: true });
const browser = await chromium.launch(options);
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto('http://127.0.0.1:4317/test-video');
  const screenshot = 'data:image/png;base64,' + (await page.screenshot()).toString('base64');
  await page.evaluate(({ scene, screenshot }) => {
    window.testVoice = { utterances: [], messages: [], input: null, deferred: false };
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(text) { this.text = text; } } });
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [{ localService: true, lang: 'en-US' }],
      speak: u => { testVoice.utterances.push(u); u.onstart?.(); },
      cancel: () => { testVoice.utterances.at(-1)?.onerror?.({ error: 'interrupted' }); }
    } });
    window.chrome = { runtime: { getURL: () => '/overlay.css', sendMessage: async m => {
      testVoice.messages.push(m.type); let data = {};
      if (m.type === 'capture') data = { screenshot };
      if (m.type === 'start') { testVoice.input = m.input; data = { id: 'voice-test' }; }
      if (m.type === 'poll') data = { status: 'done', scene, memory: 'off' };
      if (m.type === 'voice-start') data = { recording: true };
      if (m.type === 'voice-stop') {
        if (testVoice.deferred) await new Promise(r => { testVoice.resolve = r; });
        data = { text: 'Why does this arrow go there?' };
      }
      return { data };
    } } };
  }, { scene: demos.attention, screenshot });
  await page.addScriptTag({ url: '/renderer.js' }); await page.addScriptTag({ url: '/overlay.js' });
  await page.getByRole('button', { name: 'Open Drewie', exact: true }).click();
  await page.getByRole('textbox', { name: 'What should Drewie explain?' }).fill('Explain attention');
  await page.getByRole('button', { name: 'Draw the idea' }).click();
  await expect(page.locator('.play')).toHaveText('Pause');
  expect(await page.evaluate(() => testVoice.utterances.length)).toBe(1);
  await page.locator('.speed').selectOption('2');
  expect(await page.evaluate(() => testVoice.utterances.at(-1).rate)).toBe(2);
  await expect(page.locator('.sketch')).toHaveCSS('--stroke-duration', '300ms');
  await page.evaluate(() => testVoice.utterances.at(-1).onend());
  await expect(page.locator('.step-title')).toHaveText(demos.attention.steps[1].title);
  await page.locator('.play').click();
  const before = await page.locator('.step-title').textContent();
  await page.evaluate(() => testVoice.utterances.at(-1).onend());
  await expect(page.locator('.step-title')).toHaveText(before);
  await page.locator('.replay').click(); await expect(page.locator('.play')).toHaveText('Pause');
  await expect(page.locator('.step-title')).toHaveText(demos.attention.steps[0].title);
  await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.mic')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.play')).toHaveText('Play');
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, repeat: true })));
  expect(await page.evaluate(() => testVoice.messages.filter(t => t === 'voice-start').length)).toBe(1);
  await page.getByRole('button', { name: 'Circle something' }).click();
  await page.mouse.move(180, 180); await page.mouse.down(); await page.mouse.move(330, 180); await page.mouse.move(330, 280); await page.mouse.move(180, 180); await page.mouse.up();
  await expect(page.locator('.ink-layer path')).toHaveCount(1);
  await page.screenshot({ path: 'artifacts/voice-lasso.png' });
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(() => page.evaluate(() => testVoice.input?.question)).toBe('Why does this arrow go there?');
  const input = await page.evaluate(() => testVoice.input);
  expect(input.context.markedRegion.strokeCount).toBe(1); expect(input.conversation.turns.length).toBe(1);
  expect(input.conversation.drawing.title).toBe(demos.attention.steps[0].title);
  await expect(page.locator('.play')).toHaveText('Pause');
  // A reply arriving after the user closes Drewie must never submit or speak.
  await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.mic')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => { testVoice.deferred = true; });
  await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.voice-state')).toContainText('Mic off');
  const submissions = await page.evaluate(() => testVoice.messages.filter(t => t === 'start').length);
  await page.getByRole('button', { name: 'Close Drewie' }).click();
  await page.evaluate(() => testVoice.resolve());
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => testVoice.messages.filter(t => t === 'start').length)).toBe(submissions);
  console.log('UI passed: autoplay, speech-end advance, 2× voice + ink, pause/replay, shortcut repeat, lasso follow-up and close cancellation.');
} finally { await browser.close(); }

// Real extension worker + offscreen MediaRecorder, using a synthetic mic and a
// local transcription stub. No real microphone or paid provider used here.
let audioReceived;
process.env.DREWIE_OPENAI_API_KEY = 'synthetic-test-only';
const server = createServer({ token: 'voice-test', generate: async () => demos.attention, transcribe: async body => {
  audioReceived = body; return { text: 'Explain the triangle' };
} });
server.listen(0, '127.0.0.1'); await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;
const directory = await mkdtemp(path.join(tmpdir(), 'drewie-voice-test-'));
let context;
try {
  await cp('extension', directory, { recursive: true });
  const manifest = JSON.parse(await readFile(path.join(directory, 'manifest.json'), 'utf8'));
  manifest.host_permissions = ['<all_urls>']; await writeFile(path.join(directory, 'manifest.json'), JSON.stringify(manifest));
  const bg = await readFile(path.join(directory, 'background.js'), 'utf8');
  await writeFile(path.join(directory, 'background.js'), bg.replace('http://127.0.0.1:4317', base));
  context = await chromium.launchPersistentContext('', { ...options, viewport: { width: 1440, height: 1000 }, args: [`--disable-extensions-except=${directory}`, `--load-extension=${directory}`, '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await worker.evaluate(() => chrome.storage.local.set({ pairingToken: 'voice-test', microphoneAllowed: true }));
  const page = await context.newPage(); await page.goto(base + '/test-video');
  await worker.evaluate(async base => {
    const [tab] = await chrome.tabs.query({ url: base + '/*' });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['renderer.js', 'overlay.js'] });
  }, base);
  await page.getByRole('button', { name: 'Open Drewie', exact: true }).click();
  await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.mic')).toHaveAttribute('aria-pressed', 'true', { timeout: 15000 });
  await page.waitForTimeout(900);
  await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.board-title')).toHaveText(demos.attention.title, { timeout: 15000 });
  expect(audioReceived.mime).toContain('audio/webm'); expect(Buffer.from(audioReceived.audio, 'base64').length).toBeGreaterThan(100);
  expect(await worker.evaluate(async () => (await chrome.storage.session.get('voiceOwner')).voiceOwner)).toBeUndefined();
  await page.locator('.play').click();
  await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.mic')).toHaveAttribute('aria-pressed', 'true');
  expect(await worker.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length)).toBe(1);
  await page.getByRole('button', { name: 'Close Drewie' }).click();
  await expect.poll(() => worker.evaluate(async () => (await chrome.storage.session.get('voiceOwner')).voiceOwner)).toBeUndefined();
  console.log('Real extension passed: offscreen microphone start/stop, WebM transport, auto-submit, repeat recording and close cleanup (synthetic audio).');
} finally {
  await context?.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); await rm(directory, { recursive: true, force: true });
}
