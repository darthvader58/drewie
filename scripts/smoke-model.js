import { writeFile, mkdir } from 'node:fs/promises';
import { generateLesson } from '../server/harness.js';
import { validateScene } from '../server/index.js';
const harness = process.argv[2] || 'codex';
const reviewer = process.argv[3];
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 120000);
try {
  const start = Date.now();
  const scene = await generateLesson({ harness, review: Boolean(reviewer), reviewer, question: 'Explain how virtual memory translates a virtual page to a physical frame. Use three short drawing steps.', context: { title: 'Synthetic test lecture', visibleText: 'A virtual address contains a page number and an offset. Translation maps the page number to a frame while preserving the offset.' } }, { signal: controller.signal, onStatus: console.log, validate: validateScene });
  await mkdir('artifacts', { recursive: true });
  await writeFile(`artifacts/${harness}${reviewer ? '-reviewed-by-' + reviewer : ''}-lesson.json`, JSON.stringify(scene, null, 2));
  console.log(JSON.stringify({ harness, reviewer, title: scene.title, steps: scene.steps.length, seconds: Math.round((Date.now() - start) / 1000) }));
} finally { clearTimeout(timer); }
