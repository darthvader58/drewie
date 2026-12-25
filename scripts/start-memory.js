import { spawn } from 'node:child_process';
import { mkdir, open } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { localLlmBridge } from '../server/local-llm.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const data = path.join(root, '.runtime/supermemory/data');
await mkdir(data, { recursive: true, mode: 0o700 });
const log = await open(path.join(root, '.runtime/supermemory/server.log'), 'a', 0o600);
const bridgeToken = randomBytes(32).toString('hex');
const bridge = localLlmBridge(bridgeToken);
await new Promise((resolve, reject) => { bridge.once('error', reject); bridge.listen(11436, '127.0.0.1', resolve); });
// Do not pass hosted provider credentials into the private memory process.
const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
  SUPERMEMORY_DATA_DIR: data, SUPERMEMORY_HOST: '127.0.0.1', SUPERMEMORY_PORT: '6767',
  OPENAI_BASE_URL: 'http://127.0.0.1:11436/v1', OPENAI_API_KEY: bridgeToken,
  OPENAI_MODEL: process.env.DREWIE_MEMORY_MODEL || 'drewie-memory',
  SUPERMEMORY_DISABLE_TELEMETRY: '1', SUPERMEMORY_NO_UPDATE_CHECK: '1', SUPERMEMORY_NO_OPEN: '1',
  SUPERMEMORY_HIDE_API_KEY_IN_LOGS: '1', SUPERMEMORY_INGEST_CONCURRENCY: '1',
  SUPERMEMORY_EMBEDDING_RAM_LIMIT: '512mb' };
const child = spawn(path.join(root, '.runtime/supermemory/bin/supermemory-server'), [], {
  cwd: root, env, stdio: ['ignore', log.fd, log.fd]
});
console.log('Supermemory local: http://127.0.0.1:6767 · private log: .runtime/supermemory/server.log');
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { bridge.closeAllConnections(); child.kill(signal); });
child.on('error', error => { console.error(error.message); process.exitCode = 1; bridge.close(); });
child.on('exit', code => { process.exitCode = code || 0; bridge.close(); void log.close(); });
