import { chromium, expect } from '@playwright/test';
import { mkdtemp, cp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { createServer } from '../server/index.js';
import { demos } from '../server/demos.js';

const directory = await mkdtemp(path.join(tmpdir(), 'drewie-recovery-'));
let release, received, aborted = false, context;
const server = createServer({ token: 'recovery-test', captureDirectory: path.join(directory, 'captures'),
  generate: async (input, { signal }) => { received = input; signal.addEventListener('abort', () => { aborted = true; }); return new Promise(resolve => { release = resolve; }); } });
try {
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const extension = path.join(directory, 'extension'); await cp('extension', extension, { recursive: true });
  const manifestPath = path.join(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.host_permissions = [base + '/*', '<all_urls>']; // Test-only capture grant; no toolbar in headless Chromium.
  await writeFile(manifestPath, JSON.stringify(manifest));
  const backgroundPath = path.join(extension, 'background.js');
  await writeFile(backgroundPath, (await readFile(backgroundPath, 'utf8')).replace('http://127.0.0.1:4317', base));
  const launch = () => chromium.launchPersistentContext(path.join(directory, 'profile'), { headless: true,
    ...(process.env.DREWIE_TEST_BROWSER ? { executablePath: process.env.DREWIE_TEST_BROWSER } : { channel: 'chromium' }),
    viewport: { width: 1440, height: 1000 }, args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
  context = await launch();
  let worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await worker.evaluate(() => chrome.storage.local.set({ pairingToken: 'recovery-test' }));
  const inject = async (worker, base) => worker.evaluate(async base => {
    const [tab] = await chrome.tabs.query({ url: base + '/*' });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['renderer.js', 'overlay.js'] });
  }, base);
  const page = await context.newPage(); await page.goto(base + '/test-video'); await inject(worker, base);
  await page.getByRole('button', { name: 'Open Drewie', exact: true }).click();
  await page.getByRole('button', { name: 'Circle something' }).click();
  await page.mouse.move(200, 170); await page.mouse.down(); await page.mouse.move(450, 200); await page.mouse.move(200, 170); await page.mouse.up();
  await page.getByRole('button', { name: 'Done marking' }).click();
  await expect(page.locator('.capture-state')).toContainText('you can keep browsing');
  await page.getByRole('textbox', { name: 'What should Drewie explain?' }).fill('Explain the marked original frame');
  await page.getByRole('button', { name: 'Draw the idea' }).click();
  await expect.poll(() => !!release).toBe(true);
  expect(received.context.markedRegion.strokeCount).toBe(1);
  expect(received.screenshot).toMatch(/^data:image\/jpeg/);
  // Hard navigation destroys the content script; then closing the tab and browser
  // also destroys worker globals. None of these may cancel the captured request.
  await page.goto(base + '/test-video?another-page=1'); await page.close(); await context.close();
  expect(aborted).toBe(false); release(demos.attention);
  context = await launch(); worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  const nextPage = await context.newPage(); await nextPage.goto(base + '/test-video?reopened=1'); await inject(worker, base);
  await nextPage.getByRole('button', { name: 'Open Drewie', exact: true }).click();
  await nextPage.locator('summary').filter({ hasText: 'Saved moments' }).click();
  await expect(nextPage.locator('.saved-item')).toHaveCount(1); await nextPage.locator('.saved-item').click();
  await expect(nextPage.locator('.badge')).toHaveText('Saved moment');
  await expect(nextPage.locator('.snapshot-backdrop')).toBeVisible();
  await expect(nextPage.locator('.board')).toHaveAttribute('data-surface', 'capture');
  await expect(nextPage.locator('.board-title')).toContainText('Attention');
  await expect(nextPage.getByRole('textbox', { name: 'What should Drewie explain?' })).toHaveValue('');
  await nextPage.getByRole('textbox', { name: 'What should Drewie explain?' }).fill('Why this arrow?');
  await nextPage.getByRole('button', { name: 'Draw the idea' }).click();
  await expect.poll(() => received.question).toBe('Why this arrow?');
  expect(received.conversation.turns[0].question).toBe('Explain the marked original frame');
  expect(received.conversation.drawing).toEqual(demos.attention.steps[0]);
  expect(received.baseScreenshot).toMatch(/^data:image\/jpeg/);
  release(demos.attention);
  await expect(nextPage.locator('.explain')).toBeEnabled();
  await mkdir('artifacts', { recursive: true });
  await nextPage.screenshot({ path: 'artifacts/capture-recovery.png' });
  console.log('Captured request, drawing and follow-up conversation recovered after hard navigation, tab close, and browser/worker restart. Deterministic model fixture; no paid inference.');
} finally {
  await context?.close(); await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  await rm(directory, { recursive: true, force: true });
}
