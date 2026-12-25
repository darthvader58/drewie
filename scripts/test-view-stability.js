import { chromium, expect } from '@playwright/test';

// Isolated UI regression: real overlay/renderer, deterministic model transport.
// This does not claim to be a live model or YouTube test.
const browser = await chromium.launch({ headless: true,
  ...(process.env.DREWIE_TEST_BROWSER ? { executablePath: process.env.DREWIE_TEST_BROWSER } : { channel: 'chromium' }) });
const scene = { title: 'A right triangle', intro: 'Let’s label this triangle.', check: 'Which side is longest?',
  steps: [{ title: 'Three sides', explanation: 'The hypotenuse faces the right angle.', shapes: [
    { kind: 'triangle', x: 200, y: 100, w: 300, h: 250, color: 'mint', text: '' }
  ] }] };
try {
  for (const scenario of ['no-op events', 'video resize', 'actual scroll', 'page resize', 'navigation']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto('http://127.0.0.1:4317/test-video');
    if (scenario === 'page resize') await page.locator('video').evaluate(v => v.remove());
    const screenshot = 'data:image/png;base64,' + (await page.screenshot()).toString('base64');
    await page.evaluate(({ scene, screenshot }) => {
      window.__test = { ready: false, input: null, started: false, captures: 0 };
      window.chrome = { runtime: {
        getURL: () => '/overlay.css',
        sendMessage: async message => {
          let data;
          if (message.type === 'memory-status') data = { configured: false };
          else if (message.type === 'capture') { window.__test.captures++; window.__test.hiddenDuringCapture = getComputedStyle(document.querySelector('drewie-companion')).opacity === '0'; data = { screenshot }; }
          else if (message.type === 'start') {
            window.__test.input = message.input; window.__test.started = true; data = { id: 'regression-job' };
          } else if (message.type === 'poll') data = window.__test.ready
            ? { status: 'done', scene, memory: 'off' } : { status: 'running', message: 'Drawing…' };
          else throw Error('Unexpected test message: ' + message.type);
          return { data };
        }
      } };
      document.body.style.minHeight = '2200px';
    }, { scene, screenshot });
    await page.addScriptTag({ url: '/renderer.js' });
    await page.addScriptTag({ url: '/overlay.js' });
    await page.getByRole('button', { name: 'Open Drewie', exact: true }).click();
    if (scenario === 'no-op events') {
      await page.evaluate(() => {
        window.__test.pageShortcuts = 0;
        document.addEventListener('keydown', () => { window.__test.pageShortcuts++; }, true);
      });
      const question = page.getByRole('textbox', { name: 'What should Drewie explain?' });
      await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('TEXTAREA');
      await page.keyboard.type('Explain why / j k l f t m 123');
      await expect(question).toHaveValue('Explain why / j k l f t m 123');
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type('Why does this work?');
      await page.keyboard.press('Enter');
      await page.keyboard.type('Please draw it.');
      await expect(question).toHaveValue('Why does this work?\nPlease draw it.');
      expect(await page.evaluate(() => window.__test.pageShortcuts)).toBe(0);
      await page.screenshot({ path: 'artifacts/typing-focus-regression.png' });
      console.log('Typing focus passed: document textarea focus, shortcut isolation, select-all, multiline entry.');
    }
    await page.getByRole('button', { name: 'Circle something' }).click();
    await page.mouse.move(180, 180); await page.mouse.down();
    await page.mouse.move(300, 180); await page.mouse.move(300, 280); await page.mouse.move(180, 180); await page.mouse.up();
    await page.getByRole('button', { name: 'Done marking' }).click();
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('TEXTAREA');
    await page.evaluate(() => { window.dispatchEvent(new Event('resize')); window.dispatchEvent(new Event('scroll')); });
    await expect(page.locator('.ink-layer path')).toHaveCount(1);
    await page.getByRole('textbox', { name: 'What should Drewie explain?' }).fill('Explain the circled triangle');
    await page.getByRole('button', { name: 'Draw the idea' }).click();
    await expect.poll(() => page.evaluate(() => window.__test.started)).toBe(true);
    const payload = await page.evaluate(() => ({ marks: window.__test.input.context.markedRegion,
      screenshot: window.__test.input.screenshot?.startsWith('data:image/jpeg'), captures: window.__test.captures }));
    expect(payload.marks.strokeCount).toBe(1); expect(payload.screenshot).toBe(true); expect(payload.captures).toBe(1);
    expect(await page.evaluate(() => window.__test.hiddenDuringCapture)).toBe(true);
    if (scenario === 'video resize' || scenario === 'page resize') {
      await page.setViewportSize({ width: 1240, height: 820 });
      if (scenario === 'video resize') await page.locator('video').evaluate(v => { v.style.width = '760px'; v.style.height = '428px'; window.dispatchEvent(new Event('resize')); });
    } else if (scenario === 'actual scroll') await page.evaluate(() => window.scrollTo(0, 140));
    else if (scenario === 'navigation') await page.evaluate(() => history.pushState({}, '', '/test-video?lesson=another'));
    else await page.evaluate(() => { window.dispatchEvent(new Event('resize')); window.dispatchEvent(new Event('scroll')); });
    await page.evaluate(() => { window.__test.ready = true; });
    if (scenario === 'no-op events' || scenario === 'video resize') {
      await expect(page.locator('.badge')).toHaveText('From this view');
      await expect(page.locator('.board')).toBeVisible();
      await expect(page.locator('.ink-layer path')).toHaveCount(1);
      const rect = await page.locator('video').boundingBox(), ink = await page.locator('.board').boundingBox();
      expect(Math.abs(rect.x - ink.x)).toBeLessThan(1); expect(Math.abs(rect.y - ink.y)).toBeLessThan(1);
      expect(Math.abs(rect.height - ink.height)).toBeLessThan(1);
    } else {
      await expect(page.locator('.badge')).toHaveText('Saved moment');
      await expect(page.locator('.board')).toBeVisible();
      await expect(page.locator('.board')).toHaveAttribute('data-surface', 'capture');
      await expect(page.locator('.snapshot-backdrop')).toBeVisible();
      await expect(page.locator('.status')).toHaveText(scene.intro);
      expect(await page.locator('.snapshot-image').getAttribute('src')).toBeTruthy();
      await page.getByRole('button', { name: 'Hide drawing' }).click();
      await expect(page.locator('.snapshot-backdrop')).toBeHidden();
      console.log('Saved result survives:', scenario);
    }
    console.log('View stability passed:', scenario);
    if (scenario === 'no-op events' || scenario === 'actual scroll') {
      await page.getByRole('button', { name: 'Show sketch', exact: true }).click();
      await page.getByRole('button', { name: 'Circle something' }).click();
      await expect(page.locator('.board')).toBeVisible();
      const drawing = await page.locator('.board').boundingBox();
      const x = drawing.x + drawing.width * 0.3, y = drawing.y + drawing.height * 0.3;
      await page.mouse.move(x, y); await page.mouse.down();
      await page.mouse.move(x + 45, y); await page.mouse.move(x + 45, y + 40); await page.mouse.move(x, y); await page.mouse.up();
      await page.getByRole('button', { name: 'Done marking' }).click();
      await expect(page.locator('.status')).toContainText('Captured.');
      await page.getByRole('textbox', { name: 'What should Drewie explain?' }).fill('Why can’t this side be the hypotenuse?');
      await page.getByRole('button', { name: 'Draw the idea' }).click();
      await expect.poll(() => page.evaluate(() => window.__test.input.question)).toBe('Why can’t this side be the hypotenuse?');
      const follow = await page.evaluate(() => ({ input: window.__test.input, captures: window.__test.captures }));
      expect(follow.input.conversation.turns[0].question).toBe('Explain the circled triangle');
      expect(follow.input.conversation.drawing.shapes[0].kind).toBe('triangle');
      expect(follow.input.screenshot).not.toBe(follow.input.baseScreenshot);
      expect(follow.captures).toBe(1); // Follow-up uses the original source plus current ink.
      expect(follow.input.context.markedRegion.strokeCount).toBe(1);
      expect(follow.input.context.markedRegionOnDrawing.x).toBeCloseTo(300, 0);
      expect(follow.input.context.markedRegionOnDrawing.y).toBeCloseTo(180, 0);
      await expect(page.locator('.explain')).toBeEnabled();
      await expect(page.locator('.board')).toBeVisible();
      await page.screenshot({ path: `artifacts/conversation-${scenario.replaceAll(' ', '-')}.png` });
      await page.getByRole('button', { name: 'New question', exact: true }).click();
      await expect(page.locator('.board')).toBeHidden();
      console.log('Annotation conversation passed:', scenario);
    }
    await page.close();
  }
} finally { await browser.close(); }
