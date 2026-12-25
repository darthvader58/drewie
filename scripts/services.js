import { spawn, execFileSync } from 'node:child_process';
import { mkdir, open, readFile, writeFile, unlink } from 'node:fs/promises';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const runtime = path.join(root, '.runtime/services');
const services = [
  { name: 'ollama', port: 11435, script: 'scripts/start-ollama.js' },
  { name: 'memory', port: 6767, script: 'scripts/start-memory.js' },
  { name: 'opencode', port: 4096, script: 'scripts/start-opencode.js' },
  { name: 'drewie', port: 4317, script: 'server/index.js' }
];
const command = process.argv[2] || 'status';
if (!['start', 'stop', 'status'].includes(command)) throw new Error('Use start, stop or status.');
const selected = process.argv[3] ? services.filter(service => service.name === process.argv[3]) : services;
if (!selected.length) throw new Error('Unknown service.');
await mkdir(runtime, { recursive: true, mode: 0o700 });
function listening(port) {
  return new Promise(resolve => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const done = value => { socket.destroy(); resolve(value); };
    socket.once('connect', () => done(true)); socket.once('error', () => done(false)); socket.setTimeout(500, () => done(false));
  });
}
function owned(record, script) {
  try {
    const args = execFileSync('/bin/ps', ['-p', String(record.pid), '-o', 'command='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return args.includes(process.execPath) && args.includes(path.join(root, script));
  } catch { return false; }
}
for (const service of command === 'stop' ? [...selected].reverse() : selected) {
  const recordPath = path.join(runtime, service.name + '.json');
  let record; try { record = JSON.parse(await readFile(recordPath, 'utf8')); } catch {}
  if (command === 'stop') {
    if (record && owned(record, service.script)) { process.kill(-record.pid, 'SIGTERM'); console.log(`${service.name}: stopping`); }
    else console.log(`${service.name}: no owned process to stop`);
    await unlink(recordPath).catch(() => {}); continue;
  }
  if (await listening(service.port)) { console.log(`${service.name}: listening on ${service.port}`); continue; }
  if (command === 'status') { console.log(`${service.name}: stopped`); continue; }
  const log = await open(path.join(runtime, service.name + '.log'), 'a', 0o600);
  const child = spawn(process.execPath, ['--env-file-if-exists=' + path.join(root, '.env'), path.join(root, service.script)], {
    cwd: root, env: process.env, detached: true, stdio: ['ignore', log.fd, log.fd]
  });
  let launchError; child.once('error', error => { launchError = error; });
  child.unref(); await log.close();
  if (child.pid) await writeFile(recordPath, JSON.stringify({ pid: child.pid, script: service.script, started: new Date().toISOString() }), { mode: 0o600 });
  let ready = false;
  for (let n = 0; n < 40 && !launchError; n++) { if (await listening(service.port)) { ready = true; break; } await new Promise(resolve => setTimeout(resolve, 250)); }
  if (!ready) { console.error(`${service.name}: did not start; inspect .runtime/services/${service.name}.log`); process.exitCode = 1; break; }
  console.log(`${service.name}: started on ${service.port}`);
}
