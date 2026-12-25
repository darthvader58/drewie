import { chromium, expect } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
const executablePath = process.env.DREWIE_TEST_BROWSER;
const options = { headless: true, ...(executablePath ? { executablePath } : { channel: 'chromium' }) };
await mkdir('artifacts', { recursive: true });
const browser = await chromium.launch(options);
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4317/test-page');
  await page.screenshot({ path: 'artifacts/playground.png', fullPage: true });
  await page.getByRole('button', { name: 'Open Drewie', exact: false }).first().click();
  await expect(page.getByRole('region', { name: 'Drewie teaching assistant' })).toBeVisible();
  await page.getByRole('button', { name: 'Circle something' }).click();
  await page.mouse.move(180, 230); await page.mouse.down();
  for (let n = 0; n <= 40; n++) await page.mouse.move(300 + Math.cos(n / 40 * Math.PI * 2) * 150, 280 + Math.sin(n / 40 * Math.PI * 2) * 80);
  await page.mouse.up();
  await expect(page.locator('.ink-layer path')).toHaveCount(1);
  await page.getByRole('button', { name: 'Done marking' }).click();
  await page.screenshot({ path: 'artifacts/lasso.png' });
  await page.getByRole('button', { name: 'Clear marks' }).click();
  await page.getByRole('textbox', { name: 'What should Drewie explain?' }).fill('Explain attention');
  await page.locator('summary').filter({ hasText: 'My drawing crew' }).click();
  await page.getByRole('button', { name: 'Preview ink' }).click();
  await page.locator('summary').filter({ hasText: 'My drawing crew' }).click();
  await expect(page.getByRole('region', { name: "Drewie's on-screen drawing" })).toBeVisible();
  await expect(page.locator('.board')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('.board')).toHaveCSS('pointer-events', 'none');
  await expect(page.locator('.badge')).toHaveText('Prepared demo');
  await expect(page.locator('.sketch rect')).toHaveCount(3);
  await page.getByRole('button', { name: 'Next step', exact: true }).click();
  await expect(page.locator('.step-title')).toContainText('Queries');
  await expect.poll(() => page.locator('.sketch-shape').last().evaluate(el => getComputedStyle(el).opacity)).toBe('1');
  await page.getByRole('button', { name: 'Step 4', exact: true }).click();
  await expect(page.locator('.check')).toBeVisible();
  await page.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect(page.locator('.step-title')).toContainText('Each token');
  await expect.poll(() => page.locator('.sketch-shape').last().evaluate(el => getComputedStyle(el).opacity)).toBe('1');
  await page.screenshot({ path: 'artifacts/drewie-lesson.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Close Drewie' }).click();
  await expect(page.getByRole('button', { name: 'Open Drewie', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open Drewie', exact: true }).click();
  await page.locator('summary').filter({ hasText: 'My drawing crew' }).click();
  await page.getByRole('combobox', { name: 'Drawing harness' }).selectOption('codex');
  await page.getByRole('combobox', { name: 'Review harness' }).selectOption('claude');
  await expect(page.getByRole('combobox', { name: 'Drawing harness' })).toHaveValue('codex');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Show sketch', exact: true }).click();
  await page.screenshot({ path: 'artifacts/mobile.png' });
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('Playground: launcher, freehand marking, replay, steps, model choices and narrow layout passed.');
} finally { await browser.close(); }

const extension = path.resolve('extension');
const context = await chromium.launchPersistentContext('', { ...options, viewport: { width: 1440, height: 1000 }, args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
try {
  let [worker] = context.serviceWorkers(); if (!worker) worker = await context.waitForEvent('serviceworker');
  const extensionId = new URL(worker.url()).host;
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  await page.getByLabel('Local pairing token').fill((await readFile('.runtime/pairing-token', 'utf8')).trim());
  await page.getByRole('button', { name: 'Connect Drewie' }).click();
  await expect(page.locator('#status')).toContainText('Connected');
  await page.goto('http://127.0.0.1:4317/test-video');
  // Extension has explicit localhost host access; load its real isolated content scripts.
  await worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({ url: 'http://127.0.0.1:4317/*' });
    await chrome.scripting.executeScript({ target: { tabId: tabs[0].id }, files: ['renderer.js', 'overlay.js'] });
  });
  await page.getByRole('button', { name: 'Open Drewie', exact: true }).click();
  await page.getByRole('textbox', { name: 'What should Drewie explain?' }).fill('Explain Pythagoras');
  await page.locator('summary').filter({ hasText: 'My drawing crew' }).click();
  await page.getByRole('button', { name: 'Preview ink' }).click();
  await page.locator('summary').filter({ hasText: 'My drawing crew' }).click();
  await expect(page.locator('.board-title')).toContainText('Pythagoras');
  await page.getByRole('button', { name: 'Next step', exact: true }).click();
  await expect(page.locator('.step-title')).toContainText('longest side');
  await expect(page.locator('.board')).toHaveAttribute('data-surface', 'video');
  await expect(page.locator('.board')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('.board')).toHaveCSS('pointer-events', 'none');
  const videoRect = await page.locator('video').boundingBox(), inkRect = await page.locator('.board').boundingBox();
  if (Math.abs(videoRect.x - inkRect.x) > 1 || Math.abs(videoRect.y - inkRect.y) > 1 || Math.abs(videoRect.height - inkRect.height) > 1) throw new Error('Ink is not attached to the video surface.');
  await page.locator('video').evaluate(video => video.addEventListener('click', () => { video.dataset.receivedClick = 'yes'; }));
  await page.mouse.click(videoRect.x + 300, videoRect.y + 180);
  await expect(page.locator('video')).toHaveAttribute('data-received-click', 'yes');
  await expect.poll(() => page.locator('.sketch-shape').last().evaluate(el => getComputedStyle(el).opacity)).toBe('1');
  await page.screenshot({ path: 'artifacts/extension.png', animations: 'disabled' });
  const capture = await worker.evaluate(async () => {
    try { const data = await chrome.tabs.captureVisibleTab(undefined, { format: 'jpeg', quality: 50 }); return { ok: data.startsWith('data:image/jpeg'), length: data.length }; }
    catch (error) { return { ok: false, reason: error.message }; }
  });
  console.log('Screenshot capability in isolated test:', JSON.stringify(capture));
  console.log('Unpacked extension: pairing, transparent video-attached drawing, page click-through and step controls passed.');
} finally { await context.close(); }
