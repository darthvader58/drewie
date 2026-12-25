import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const models = fileURLToPath(new URL('../.runtime/ollama-models/', import.meta.url));
await mkdir(models, { recursive: true, mode: 0o700 });
const child = spawn(process.env.DREWIE_OLLAMA_BIN || 'ollama', ['serve'], {
  env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
    OLLAMA_HOST: '127.0.0.1:11435', OLLAMA_MODELS: models, OLLAMA_NO_CLOUD: '1', OLLAMA_CONTEXT_LENGTH: '8192', OLLAMA_MAX_LOADED_MODELS: '1' },
  stdio: 'inherit'
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code || 0; });
