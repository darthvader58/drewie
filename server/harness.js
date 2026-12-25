import { sceneSchema } from '../shared/scene.js';
import { SYSTEM, lessonPrompt } from './prompt.js';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runNebius } from './nebius.js';

export async function runCodex({ prompt, screenshot, model, signal, onStatus }) {
  const { Codex } = await import('@openai/codex-sdk');
  const directory = await mkdtemp(path.join(tmpdir(), 'drewie-'));
  try {
    const key = process.env.DREWIE_CODEX_AUTH === 'api' ? process.env.DREWIE_OPENAI_API_KEY : process.env.OPENAI_API_KEY;
    const codex = new Codex({ ...(key ? { apiKey: key } : {}), config: {
      developer_instructions: SYSTEM,
      features: { shell_tool: false, apps: false, plugins: false, hooks: false, multi_agent: false, browser_use: false, computer_use: false },
      mcp_servers: {},
      history: { persistence: 'none' }
    } });
    const thread = codex.startThread({
      ...(model ? { model } : {}), workingDirectory: directory,
      sandboxMode: 'read-only', approvalPolicy: 'never', skipGitRepoCheck: true,
      networkAccessEnabled: false, webSearchMode: 'disabled', modelReasoningEffort: ['low', 'medium', 'high'].includes(process.env.DREWIE_REASONING_EFFORT) ? process.env.DREWIE_REASONING_EFFORT : 'medium'
    });
    const input = [{ type: 'text', text: prompt }];
    if (screenshot) {
      const [, mime, data] = screenshot.match(/^data:(image\/(?:jpeg|png));base64,(.+)$/s);
      const imagePath = path.join(directory, mime === 'image/png' ? 'viewport.png' : 'viewport.jpg');
      await writeFile(imagePath, Buffer.from(data, 'base64'), { mode: 0o600 });
      input.push({ type: 'local_image', path: imagePath });
    }
    onStatus?.('Drewie is sketching with Codex…');
    const turn = await thread.run(input, { outputSchema: sceneSchema, signal });
    return JSON.parse(turn.finalResponse);
  } finally { await rm(directory, { recursive: true, force: true }); }
}

export async function runClaude({ prompt, screenshot, model, signal, onStatus }) {
  const { query } = await import('@anthropic-ai/claude-agent-sdk');
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) controller.abort();
  async function* messages() {
    const content = [{ type: 'text', text: prompt }];
    if (screenshot) {
      const [, media_type, data] = screenshot.match(/^data:(image\/(?:jpeg|png));base64,(.+)$/s);
      content.push({ type: 'image', source: { type: 'base64', media_type, data } });
    }
    yield { type: 'user', session_id: '', parent_tool_use_id: null, message: { role: 'user', content } };
  }
  try {
    let output;
    for await (const message of query({
      prompt: messages(),
      options: {
        model, systemPrompt: SYSTEM, tools: [], settingSources: [],
        ...(process.env.DREWIE_CLAUDE_AUTH === 'api' ? { env: { ...process.env, ANTHROPIC_API_KEY: process.env.DREWIE_ANTHROPIC_API_KEY } } : {}),
        permissionMode: 'dontAsk', persistSession: false,
        maxTurns: 4, abortController: controller,
        outputFormat: { type: 'json_schema', schema: sceneSchema }
      }
    })) {
      if (message.type === 'system' && message.subtype === 'init') onStatus?.('Drewie is sketching the idea…');
      if (message.type === 'result') {
        if (message.subtype !== 'success' || message.is_error) {
          throw new Error(message.errors?.join('; ') || 'Claude could not finish. Check your Claude login and usage limits.');
        }
        output = message.structured_output;
      }
    }
    if (!output) throw new Error('Claude returned no drawing. Check your login with claude auth status.');
    return output;
  } finally { signal.removeEventListener('abort', abort); }
}

export async function runOpenCode({ prompt, screenshot, model, signal }) {
  if (!model || !model.includes('/')) throw new Error('Set DREWIE_OPENCODE_MODEL to a provider/model ID in .env first.');
  const baseUrl = process.env.OPENCODE_URL || 'http://127.0.0.1:4096';
  const url = new URL(baseUrl);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw new Error('OpenCode must run on localhost.');
  const { createOpencodeClient } = await import('@opencode-ai/sdk/v2');
  let password = process.env.OPENCODE_SERVER_PASSWORD;
  if (!password) try { password = (await readFile(new URL('../.runtime/opencode/password', import.meta.url), 'utf8')).trim(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const headers = password ? { Authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}` } : {};
  const client = createOpencodeClient({ baseUrl, headers, throwOnError: true });
  const { data: session } = await client.session.create({
    title: 'Drewie lesson', permission: [
      { permission: '*', pattern: '*', action: 'deny' },
      // OpenCode delivers JSON through this output-only tool. No external tools are allowed.
      { permission: 'StructuredOutput', pattern: '*', action: 'allow' }
    ]
  }, { signal });
  const abort = () => { void client.session.abort({ sessionID: session.id }).catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    signal.throwIfAborted();
    const slash = model.indexOf('/');
    const parts = [{ type: 'text', text: prompt }];
    if (screenshot) parts.push({ type: 'file', mime: screenshot.startsWith('data:image/png') ? 'image/png' : 'image/jpeg', url: screenshot });
    const { data } = await client.session.prompt({
      sessionID: session.id, system: `${SYSTEM}\nFor OpenCode, submit the scene through the StructuredOutput tool. That output-only tool is permitted; all external tools remain disabled.`,
      model: { providerID: model.slice(0, slash), modelID: model.slice(slash + 1) },
      parts, format: { type: 'json_schema', schema: sceneSchema, retryCount: 1 }
    }, { signal });
    if (data.info.error) throw new Error(data.info.error.data?.message || data.info.error.name);
    if (!data.info.structured) throw new Error('OpenCode returned no structured drawing.');
    return data.info.structured;
  } finally {
    signal.removeEventListener('abort', abort);
    await client.session.delete({ sessionID: session.id }).catch(() => {});
  }
}

export function modelFor(harness, review = false) {
  if (harness === 'nebius') return (review && process.env.DREWIE_NEBIUS_REVIEW_MODEL) || process.env.DREWIE_NEBIUS_MODEL;
  if (harness === 'claude') return (review && process.env.DREWIE_REVIEW_MODEL) || process.env.DREWIE_MODEL || 'sonnet';
  if (harness === 'codex') return (review && process.env.DREWIE_CODEX_REVIEW_MODEL) || process.env.DREWIE_CODEX_MODEL;
  if (harness === 'gpt-opencode') return process.env.DREWIE_GPT_MODEL;
  return (review && process.env.DREWIE_OPENCODE_REVIEW_MODEL) || process.env.DREWIE_OPENCODE_MODEL;
}

export async function generateLesson(input, { signal, onStatus, validate, runners } = {}) {
  const route = harness => runners?.[harness] || ({ nebius: runNebius, claude: runClaude, codex: runCodex, opencode: runOpenCode, 'gpt-opencode': runOpenCode })[harness];
  const run = route(input.harness);
  const model = modelFor(input.harness);
  const prompt = lessonPrompt(input);
  const validatedRun = async (runner, args) => {
    const draft = await runner(args);
    try { return validate(draft); }
    catch (error) {
      signal.throwIfAborted();
      onStatus('Adjusting the drawing so every shape fits…');
      const fixed = await runner({ ...args, prompt: `${args.prompt}\n\nRepair this drawing before returning it. Validation error: ${error.message}. Only arrows and lines may have negative width/height. All other shapes require nonnegative dimensions and all endpoints must stay inside 1000×600. Preserve the explanation and return the complete corrected scene.\n${JSON.stringify(draft).slice(0, 60000)}` });
      return validate(fixed);
    }
  };
  onStatus('Looking for the idea behind the page…');
  let scene = await validatedRun(run, { prompt, screenshot: input.screenshot, model, signal, onStatus });
  if (input.review) {
    onStatus('A second Drewie is checking the explanation…');
    const reviewer = input.reviewer === 'same' || !input.reviewer ? input.harness : input.reviewer;
    const reviewModel = modelFor(reviewer, true);
    scene = await validatedRun(route(reviewer), {
      prompt: `${prompt}\n\nReview this draft for conceptual errors, misleading simplifications, arithmetic mistakes, missing assumptions, whether it answers the actual circled question, and diagram readability. Check arrow endpoints and label collisions. Ensure the worked example explains why each operation occurs, and correct any unsupported claims about the screenshot. Return a corrected complete scene in the same schema.\n${JSON.stringify(scene)}`,
      screenshot: input.screenshot, model: reviewModel, signal, onStatus
    });
  }
  return scene;
}
