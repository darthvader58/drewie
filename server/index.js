import http from 'node:http';
import { readFile, mkdir, writeFile, chmod } from 'node:fs/promises';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import Ajv from 'ajv';
import { sceneSchema, sceneSchemaFor, validateGeometry } from '../shared/scene.js';
import { MAX_TURNS } from '../shared/conversation.js';
import { generateLesson } from './harness.js';
import { captureStore } from './captures.js';
import { connectionStatus, saveProviderKey, setConnectionMode } from './connections.js';
import { demoFor } from './demos.js';
import { transcribeVoice, voiceConfigured } from './voice.js';
import { memoryConfigured, memoryStatus, memoryConnection, memoryNamespace, memoryClient, learningQuery, recallLearning, rememberLesson, SEED } from './memory.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const schemaCheck = new Ajv({ allErrors: true }).compile(sceneSchema);
const stepCheck = new Ajv().compile(sceneSchema.properties.steps.items);
const canvasChecks = new Map();
function checksFor(canvas) {
  if (!canvas) return { scene: schemaCheck, step: stepCheck };
  if (!canvasChecks.has(canvas.height)) {
    const schema = sceneSchemaFor(canvas);
    if (canvasChecks.size >= 16) canvasChecks.clear();
    canvasChecks.set(canvas.height, { scene: new Ajv().compile(schema), step: new Ajv().compile(schema.properties.steps.items) });
  }
  return canvasChecks.get(canvas.height);
}
export function validateScene(scene, canvas) {
  if (!checksFor(canvas).scene(scene)) throw new Error('The model returned an invalid drawing. Try a simpler question.');
  return validateGeometry(scene, canvas?.height);
}
// Steps are shown in order while the rest is still being written. The first
// invalid one stops publishing; the finished lesson then goes through repair.
export function stepPublisher(canvas) {
  const steps = []; let open = true;
  return {
    steps,
    add(step, index) {
      // A model that restarts its draft sends early steps again: keep the first.
      if (!open || index !== steps.length) return;
      try {
        if (!checksFor(canvas).step(step)) throw new Error('Invalid step.');
        steps.push(validateGeometry({ steps: [structuredClone(step)] }, canvas?.height).steps[0]);
      } catch { open = false; }
    },
    // What the learner already saw is final, even if a repair rewrote it.
    finish(scene) { return steps.length ? { ...scene, steps: [...steps, ...scene.steps.slice(steps.length)] } : scene; }
  };
}

export function validateInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid request.');
  if (!['nebius', 'claude', 'codex', 'gpt-opencode', 'opencode', 'demo'].includes(body.harness)) throw new Error('Choose a supported harness.');
  if (body.reviewer && !['same', 'nebius', 'claude', 'codex', 'gpt-opencode', 'opencode'].includes(body.reviewer)) throw new Error('Choose a supported reviewer.');
  if (typeof body.question !== 'string' || !body.question.trim() || body.question.length > 2000) throw new Error('Write a question under 2,000 characters.');
  if (!body.context || typeof body.context !== 'object' || Array.isArray(body.context) || JSON.stringify(body.context).length > 20000) throw new Error('Page context is too large or invalid.');
  if (body.review !== undefined && typeof body.review !== 'boolean') throw new Error('Invalid review setting.');
  if (body.screenshot && (typeof body.screenshot !== 'string' || body.screenshot.length > 3000000 || !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(body.screenshot))) throw new Error('Screenshot must be a PNG or JPEG under 3 MB.');
  if (body.baseScreenshot && (typeof body.baseScreenshot !== 'string' || body.baseScreenshot.length > 3000000 || !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(body.baseScreenshot))) throw new Error('Invalid base capture.');
  let canvas = null;
  if (body.canvas != null) {
    if (!Number.isInteger(body.canvas.height) || body.canvas.height < 300 || body.canvas.height > 2400) throw new Error('Invalid drawing canvas.');
    canvas = { height: body.canvas.height };
  }
  if (body.conversation) {
    const c = body.conversation;
    if (JSON.stringify(c).length > 1250000 || !Array.isArray(c.turns) || c.turns.length > MAX_TURNS || c.turns.some(t => typeof t.question !== 'string' || t.question.length > 2000 || typeof t.answer !== 'string' || t.answer.length > 4000) || typeof c.title !== 'string' || c.title.length > 90 || !checksFor(canvas).step(c.drawing) || (c.sourceChanged !== undefined && typeof c.sourceChanged !== 'boolean')) throw new Error('Invalid drawing conversation.');
    validateGeometry({ steps: [c.drawing] }, canvas?.height);
  }
  if (body.memory !== undefined && typeof body.memory !== 'boolean') throw new Error('Invalid memory setting.');
  return { ...(canvas ? { canvas } : {}), harness: body.harness, question: body.question.trim(), context: body.context, screenshot: body.screenshot || null, baseScreenshot: body.baseScreenshot || null, conversation: body.conversation || null, review: body.review === true, reviewer: body.reviewer || 'same', memory: body.memory === true };
}

const assets = {
  '/connections': ['web/connections.html', 'text/html'],
  '/connections.js': ['web/connections.js', 'text/javascript'],
  '/': ['web/setup.html', 'text/html'],
  '/test-page': ['web/index.html', 'text/html'],
  '/test-video': ['web/video.html', 'text/html'],
  '/test-frame.svg': ['web/test-frame.svg', 'image/svg+xml'],
  '/lab.js': ['web/lab.js', 'text/javascript'],
  '/lab.css': ['web/lab.css', 'text/css'],
  '/renderer.js': ['extension/renderer.js', 'text/javascript'],
  '/overlay.js': ['extension/overlay.js', 'text/javascript'],
  '/overlay.css': ['extension/overlay.css', 'text/css']
  ,'/memory-setup': ['web/memory.html', 'text/html']
  ,'/memory-setup.js': ['web/memory.js', 'text/javascript']
  ,'/options.css': ['extension/options.css', 'text/css']
};
function json(res, status, data) { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); }
async function bodyJSON(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Error('Expected application/json.');
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 6400000) throw new Error('Request too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}
function authorized(req, token) {
  const supplied = Buffer.from(req.headers.authorization || '');
  const expected = Buffer.from(`Bearer ${token}`);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function createServer({ token, generate = generateLesson, transcribe = transcribeVoice, timeoutMs = 120000, captureDirectory } = {}) {
  if (!token) throw new Error('A pairing token is required.');
  const jobs = new Map();
  const captures = captureStore(captureDirectory);
  const server = http.createServer(async (req, res) => {
    const port = req.socket.localPort;
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`];
    if (!hosts.includes(req.headers.host)) return json(res, 403, { error: 'Invalid local host.' });
    const origin = req.headers.origin;
    const trusted = !origin || /^chrome-extension:\/\/[a-p]{32}$/.test(origin) || hosts.some(h => origin === `http://${h}`);
    if (!trusted) return json(res, 403, { error: 'Untrusted origin.' });
    if (origin) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' }); return res.end();
    }
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    try {
      if (req.method === 'GET' && assets[url.pathname]) {
        const [file, type] = assets[url.pathname];
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'" });
        return res.end(await readFile(path.join(root, file)));
      }
      if (req.method === 'GET' && url.pathname === '/api/demo') return json(res, 200, validateScene(demoFor(url.searchParams.get('topic'))));
      if (!authorized(req, token)) return json(res, 401, { error: 'Pair Drewie with the token from .runtime/pairing-token.' });
      if (req.method === 'GET' && url.pathname === '/api/voice/status') return json(res, 200, { configured: voiceConfigured() });
      if (req.method === 'POST' && url.pathname === '/api/voice/transcribe') return json(res, 200, await transcribe(await bodyJSON(req)));
      if (req.method === 'GET' && url.pathname === '/api/connections') return json(res, 200, connectionStatus());
      if (req.method === 'POST' && url.pathname === '/api/connections') return json(res, 200, await saveProviderKey(await bodyJSON(req), path.join(root, '.env')));
      if (req.method === 'POST' && url.pathname === '/api/connections/mode') return json(res, 200, await setConnectionMode(await bodyJSON(req), path.join(root, '.env')));
      if (req.method === 'GET' && url.pathname === '/api/memory/status') return json(res, 200, memoryStatus());
      if (req.method === 'POST' && url.pathname === '/api/memory/config') {
        const body = await bodyJSON(req);
        if (typeof body.apiKey !== 'string' || !/^[A-Za-z0-9_-]{20,300}$/.test(body.apiKey)) throw new Error('Enter a valid Supermemory API key.');
        const client = memoryClient(body.apiKey);
        try { await client.profile(memoryNamespace()); } catch { throw new Error('Could not verify the Supermemory key. Check its namespace permissions and try again.'); }
        const file = path.join(root, '.env');
        let env = ''; try { env = await readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
        const { keyName } = memoryConnection();
        env = env.split('\n').filter(line => !new RegExp(`^\\s*${keyName}\\s*=`).test(line)).join('\n').trimEnd();
        await writeFile(file, `${env}${env ? '\n' : ''}${keyName}=${body.apiKey}\n`, { mode: 0o600 });
        await chmod(file, 0o600); process.env[keyName] = body.apiKey;
        let seeded = false;
        try { await client.add(memoryNamespace(), { id: 'drewie-confirmed-preferences', content: SEED, dreaming: 'instant', metadata: { source: 'drewie', type: 'explicit-preferences' } }); seeded = true; } catch { /* Key remains configured; surface the partial setup. */ }
        return json(res, 200, { configured: true, seeded, namespace: memoryNamespace() });
      }
      if (req.method === 'POST' && url.pathname === '/api/memory/note') {
        if (!memoryConfigured()) throw new Error('Connect Supermemory first.');
        const { note } = await bodyJSON(req);
        if (typeof note !== 'string' || !note.trim() || note.length > 2000) throw new Error('Write a memory note under 2,000 characters.');
        try {
          const saved = await memoryClient().add(memoryNamespace(), { content: `Learner explicitly asked Drewie to remember: ${note}`, id: `drewie-note-${randomUUID()}`, dreaming: 'instant', metadata: { source: 'drewie', type: 'explicit-note' } });
          return json(res, 200, { id: saved.id, status: saved.status });
        } catch { throw new Error('Supermemory could not save that note. Check the connection and quota.'); }
      }
      if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true, model: process.env.DREWIE_MODEL || 'sonnet', opencodeConfigured: !!process.env.DREWIE_OPENCODE_MODEL });
      if (req.method === 'POST' && url.pathname === '/api/jobs') {
        for (const [id, job] of jobs) if (job.status !== 'running' && Date.now() - job.created > 600000) jobs.delete(id);
        if ([...jobs.values()].some(j => j.status === 'running')) return json(res, 429, { error: 'Drewie is finishing another sketch. Cancel it or try again shortly.' });
        if (jobs.size >= 100) jobs.delete(jobs.keys().next().value);
        const input = validateInput(await bodyJSON(req));
        const id = randomUUID(), controller = new AbortController();
        const job = { id, status: 'running', message: 'Captured. You can keep browsing while I draw…', created: Date.now(), controller,
          snapshot: structuredClone(input), steps: [] };
        const publisher = stepPublisher(input.canvas);
        job.steps = publisher.steps;
        // Persist before starting inference; navigation cannot erase this request.
        await captures.save(job);
        jobs.set(id, job);
        const timer = setTimeout(() => {
          if (job.status === 'running') { job.status = 'error'; job.message = 'That took too long. Try a shorter question.'; controller.abort(); }
        }, timeoutMs);
        const work = (async () => {
          if (input.harness === 'demo') return demoFor(input.question);
          if (input.memory && memoryConfigured()) {
            job.message = 'Remembering where we left off…';
            try { input.learningMemory = await recallLearning(learningQuery(input), controller.signal); job.memory = 'recalled'; }
            catch { job.memory = 'recall-unavailable'; }
          } else job.memory = input.memory ? 'not-configured' : 'off';
          controller.signal.throwIfAborted();
          const scene = publisher.finish(validateScene(await generate(input, {
            signal: controller.signal, validate: scene => validateScene(scene, input.canvas),
            onStep: publisher.add,
            onStatus: message => { if (job.status === 'running') job.message = message; }
          }), input.canvas));
          controller.signal.throwIfAborted();
          return scene;
        })();
        Promise.resolve(work).then(scene => {
          if (job.status !== 'running') return;
          job.scene = scene; job.status = 'done'; job.message = 'Ready. Let’s draw this out.';
          clearTimeout(timer);
          if (input.harness === 'demo' || !input.memory || !memoryConfigured()) return;
          // The lesson is already visible; remembering it must not hold it up.
          job.memory = 'saving';
          return captures.save(job).catch(() => {}).then(() => rememberLesson(input, scene, AbortSignal.timeout(20000)))
            .then(saved => { job.memory = 'saved'; job.memoryId = saved.id; }, () => { job.memory = 'save-unavailable'; });
        }).catch(error => {
          if (job.status === 'running') { job.status = 'error'; job.message = String(error.message || 'Could not create this lesson.').slice(0, 500); }
        }).finally(async () => { clearTimeout(timer); await captures.save(job).catch(() => {}); });
        return json(res, 202, { id });
      }
      const match = url.pathname.match(/^\/api\/jobs\/([a-f0-9-]+)$/);
      if (match) {
        const job = jobs.get(match[1]) || await captures.read(match[1]);
        if (!job) return json(res, 404, { error: 'That sketch has expired. Start a new one.' });
        if (req.method === 'DELETE') { job.status = 'cancelled'; job.message = 'Sketch cancelled.'; job.controller?.abort(); await captures.save(job); return json(res, 200, { ok: true }); }
        if (req.method === 'GET') return json(res, 200, { id: job.id, status: job.status, message: job.message, scene: job.scene, steps: job.steps, memory: job.memory,
          ...(url.searchParams.has('snapshot') ? { snapshot: job.snapshot } : {}) });
      }
      return json(res, 404, { error: 'Not found.' });
    } catch (error) { if (!res.headersSent) json(res, 400, { error: error.message }); else res.end(); }
  });
  server.on('close', () => { for (const job of jobs.values()) job.controller.abort(); });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await mkdir(path.join(root, '.runtime'), { recursive: true, mode: 0o700 });
  const tokenPath = path.join(root, '.runtime/pairing-token');
  let token;
  try { token = (await readFile(tokenPath, 'utf8')).trim(); }
  catch { token = randomBytes(32).toString('hex'); await writeFile(tokenPath, token + '\n', { mode: 0o600 }); }
  createServer({ token, captureDirectory: path.join(root, '.runtime', 'captures'), timeoutMs: Number(process.env.DREWIE_TIMEOUT_MS) || 120000 }).listen(4317, '127.0.0.1', () => {
    console.log('Drewie is ready at http://127.0.0.1:4317');
    console.log('Pairing token: .runtime/pairing-token (paste it in extension Settings).');
  });
}
