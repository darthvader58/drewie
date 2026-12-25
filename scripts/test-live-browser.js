import { chromium, expect } from '@playwright/test';
import { cp, mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const directory = await mkdtemp(path.join(tmpdir(), 'drewie-vision-test-'));
const harness = process.env.DREWIE_TEST_HARNESS || 'codex';
const extension = path.join(directory, 'extension');
await cp('extension', extension, { recursive: true });
// Test-only permission: automation cannot click Chrome's real action button to grant activeTab.
// The shipped manifest remains activeTab-only for website access.
const manifest = JSON.parse(await readFile(path.join(extension, 'manifest.json'), 'utf8'));
manifest.host_permissions.push('<all_urls>');
await writeFile(path.join(extension, 'manifest.json'), JSON.stringify(manifest));
const context = await chromium.launchPersistentContext('', {
  headless: true, ...(process.env.DREWIE_TEST_BROWSER ? { executablePath: process.env.DREWIE_TEST_BROWSER } : { channel: 'chromium' }),
  viewport: { width: 1440, height: 1000 }, args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
});
try {
  let [worker] = context.serviceWorkers(); if (!worker) worker = await context.waitForEvent('serviceworker');
  const token = (await readFile('.runtime/pairing-token', 'utf8')).trim();
  await worker.evaluate(token => chrome.storage.local.set({ pairingToken: token }), token);
  const page = await context.newPage(); await page.goto('http://127.0.0.1:4317/test-video');
  await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'http://127.0.0.1:4317/*' });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['renderer.js', 'overlay.js'] });
  });
  await page.getByRole('button', { name: 'Open Drewie', exact: true }).click();
  await page.getByRole('button', { name: 'Circle something' }).click();
  const frame = await page.locator('video').boundingBox();
  const cx = frame.x + 340, cy = frame.y + 50;
  await page.mouse.move(cx + 260, cy); await page.mouse.down();
  for (let n = 1; n <= 50; n++) await page.mouse.move(cx + Math.cos(n / 50 * Math.PI * 2) * 260, cy + Math.sin(n / 50 * Math.PI * 2) * 48);
  await page.mouse.up(); await page.getByRole('button', { name: 'Done marking' }).click();
  await page.getByRole('textbox', { name: 'What should Drewie explain?' }).fill('Could you draw Pythagoras’ theorem directly on this video and explain it? Draw a right triangle, label its sides, then show a 3–4–5 example. Use three short steps.');
  await page.locator('summary').filter({ hasText: 'My drawing crew' }).click();
  await page.getByRole('combobox', { name: 'Drawing harness' }).selectOption(harness);
  await page.locator('.memory').uncheck(); // Synthetic tests must not become learner history.
  await page.locator('summary').filter({ hasText: 'My drawing crew' }).click();
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/live-question.png', animations: 'disabled' });
  const start = Date.now();
  await page.getByRole('button', { name: 'Draw the idea' }).click();
  await expect.poll(async () => {
    const error = await page.locator('.status').getAttribute('class');
    if (error.includes('error')) throw new Error(await page.locator('.status').textContent());
    return page.locator('.badge').textContent();
  }, { timeout: 130000, intervals: [1000] }).toBe('From this view');
  await expect.poll(() => page.locator('.sketch-shape').last().evaluate(el => getComputedStyle(el).opacity)).toBe('1');
  await expect(page.locator('.board')).toHaveAttribute('data-surface', 'video');
  await expect(page.locator('.board')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('.board')).toHaveCSS('pointer-events', 'none');
  await page.screenshot({ path: `artifacts/live-${harness}-vision.png`, animations: 'disabled' });
  console.log(JSON.stringify({ liveVision: true, harness, title: await page.locator('.board-title').textContent(), seconds: Math.round((Date.now() - start) / 1000), memorySaving: false, testOnlyCapturePermission: true }));
} finally { await context.close(); await rm(directory, { recursive: true, force: true }); }
