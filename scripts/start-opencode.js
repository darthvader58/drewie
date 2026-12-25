import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const runtime = path.join(root, '.runtime/opencode');
for (const dir of ['work', 'config', 'data', 'cache']) await mkdir(path.join(runtime, dir), { recursive: true, mode: 0o700 });
const passwordFile = path.join(runtime, 'password');
let password;
try { password = (await readFile(passwordFile, 'utf8')).trim(); }
catch (error) { if (error.code !== 'ENOENT') throw error; password = randomBytes(32).toString('hex'); await writeFile(passwordFile, password, { mode: 0o600 }); }
if (!process.env.DREWIE_OPENAI_API_KEY) throw new Error('Save an OpenAI key in Drewie’s Model connections first.');
const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
  XDG_CONFIG_HOME: path.join(runtime, 'config'), XDG_DATA_HOME: path.join(runtime, 'data'), XDG_CACHE_HOME: path.join(runtime, 'cache'),
  OPENAI_API_KEY: process.env.DREWIE_OPENAI_API_KEY,
  OPENCODE_SERVER_PASSWORD: password, OPENCODE_SERVER_USERNAME: 'opencode',
  OPENCODE_DISABLE_AUTOUPDATE: 'true', OPENCODE_DISABLE_DEFAULT_PLUGINS: 'true',
  OPENCODE_DISABLE_CLAUDE_CODE: 'true', OPENCODE_DISABLE_PROJECT_CONFIG: 'true',
  OPENCODE_CONFIG_CONTENT: JSON.stringify({ enabled_providers: ['openai'], permission: { '*': 'deny' }, share: 'disabled', mcp: {} }) };
const child = spawn(path.join(root, 'node_modules/.bin/opencode'), ['serve', '--hostname', '127.0.0.1', '--port', '4096'], {
  cwd: path.join(runtime, 'work'), env, stdio: 'inherit'
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code || 0; });
