import http from 'node:http';
import { Readable } from 'node:stream';

// Bound local extraction output and keep inference confined to authenticated
// loopback endpoints. No external provider credentials enter this process.
export function localLlmBridge(token, fetcher = fetch) {
  return http.createServer(async (req, res) => {
    if (req.headers.origin || req.headers.authorization !== `Bearer ${token}`) { res.writeHead(403); return res.end(); }
    if (!['/v1/chat/completions', '/v1/responses'].includes(req.url) || req.method !== 'POST') { res.writeHead(404); return res.end(); }
    const controller = new AbortController();
    res.on('close', () => controller.abort());
    try {
      let bytes = 0; const chunks = [];
      for await (const chunk of req) { bytes += chunk.length; if (bytes > 2000000) throw new Error('Request too large'); chunks.push(chunk); }
      const body = JSON.parse(Buffer.concat(chunks).toString());
      if (req.url === '/v1/responses') { body.reasoning = { effort: 'none' }; body.think = false; body.max_output_tokens = Math.min(body.max_output_tokens || 2048, 2048); }
      else { body.reasoning_effort = 'none'; delete body.reasoning; body.max_tokens = Math.min(body.max_tokens || 2048, 2048); }
      const response = await fetcher('http://127.0.0.1:11435' + req.url, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ollama' },
        body: JSON.stringify(body), signal: AbortSignal.any([controller.signal, AbortSignal.timeout(90000)])
      });
      res.writeHead(response.status, { 'Content-Type': response.headers.get('content-type') || 'application/json' });
      if (response.body) Readable.fromWeb(response.body).on('error', () => res.destroy()).pipe(res); else res.end();
    } catch { if (!res.headersSent) res.writeHead(502); res.end('{"error":"Local extraction model unavailable"}'); }
  });
}
