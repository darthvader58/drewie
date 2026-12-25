import { readFile, writeFile, chmod } from 'node:fs/promises';
import { NEBIUS_API, nebiusKey } from './nebius.js';

export function connectionStatus() {
  return { nebius: { apiKeyConfigured: !!nebiusKey(), mode: 'api', model: process.env.DREWIE_NEBIUS_MODEL || null, visionModel: process.env.DREWIE_NEBIUS_VISION_MODEL || null }, claude: { apiKeyConfigured: !!process.env.DREWIE_ANTHROPIC_API_KEY, mode: process.env.DREWIE_CLAUDE_AUTH || 'local' }, codex: { apiKeyConfigured: !!process.env.DREWIE_OPENAI_API_KEY, mode: process.env.DREWIE_CODEX_AUTH || 'local' } };
}

async function saveEnv(name, value, file) {
  let env = ''; try { env = await readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  env = env.split('\n').filter(line => !new RegExp(`^\\s*${name}\\s*=`).test(line)).join('\n').trimEnd();
  await writeFile(file, `${env}${env ? '\n' : ''}${name}=${value}\n`, { mode: 0o600 });
  await chmod(file, 0o600); process.env[name] = value;
}

export async function setConnectionMode({ provider, mode }, file) {
  if (!['claude', 'codex'].includes(provider) || !['local', 'api'].includes(mode)) throw new Error('Choose local login or API key.');
  if (mode === 'api' && !connectionStatus()[provider].apiKeyConfigured) throw new Error('Save a provider API key first.');
  await saveEnv(provider === 'claude' ? 'DREWIE_CLAUDE_AUTH' : 'DREWIE_CODEX_AUTH', mode, file);
  return { mode };
}

export async function saveProviderKey({ provider, apiKey }, file, fetcher = fetch) {
  if (provider === 'nebius') {
    if (typeof apiKey !== 'string' || !/^[A-Za-z0-9._-]{20,4096}$/.test(apiKey)) throw new Error('Enter a valid Nebius API key.');
    const response = await fetcher(`${NEBIUS_API}/models`, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`Could not verify this Nebius key (${response.status}). Check its project access.`);
    await saveEnv('DREWIE_NEBIUS_API_KEY', apiKey, file);
    return { configured: true };
  }
  if (!['claude', 'codex'].includes(provider) || typeof apiKey !== 'string' || !/^sk-[A-Za-z0-9_-]{16,500}$/.test(apiKey)) throw new Error('Enter a valid provider API key.');
  const claude = provider === 'claude';
  const response = await fetcher(claude ? 'https://api.anthropic.com/v1/models?limit=1' : 'https://api.openai.com/v1/models', {
    headers: claude ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' } : { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`Could not verify this ${claude ? 'Anthropic' : 'OpenAI'} key (${response.status}). Check its permissions and account access.`);
  await saveEnv(claude ? 'DREWIE_ANTHROPIC_API_KEY' : 'DREWIE_OPENAI_API_KEY', apiKey, file);
  return { configured: true };
}
