# Drewie's local memory

Drewie selects exactly one backend with `DREWIE_MEMORY_BACKEND=local` (the default). It never falls back to hosted Supermemory, even if a hosted key remains in `.env`. Missing local service or credentials produce an unavailable-memory status while drawing can continue.

## Installed configuration

- Supermemory server 0.0.9: `.runtime/supermemory/bin/supermemory-server`.
- Encrypted graph, source text and model cache: `.runtime/supermemory/data`.
- Service key: `.runtime/supermemory/data/api-key`, copied privately to `SUPERMEMORY_LOCAL_API_KEY` in `.env`.
- Local embeddings: Xenova/bge-base-en-v1.5, downloaded once.
- Local extraction: Ollama `qwen2.5:7b`, downloaded into `.runtime/ollama-models`, with alias `drewie-memory` configured for 8,192 context tokens and bounded output.
- Ollama binary: `DREWIE_OLLAMA_BIN` in `.env`, or `ollama` on PATH.
- Ports: Ollama 11435, Supermemory 6767 and an authenticated local inference adapter on 11436, all bound to 127.0.0.1. The adapter disables Qwen thinking and caps output at 2,048 tokens.
- Telemetry, update checks and Ollama cloud are disabled. Memory server processes do not inherit provider API keys.

Use `npm run services:start` to start the configured services in the background, `npm run services:status` to check ports, and `npm run services:stop` to stop only launcher-owned processes. This is not a login service: run it again after a Mac restart. Individual foreground commands remain available for debugging. After pulling qwen2.5:7b on a fresh machine, `npm run memory:model` creates the bounded alias.

On another machine, install the official local server and Ollama following the [Supermemory local documentation](https://supermemory.ai/docs/self-hosting/overview). Place the binary at the path above (or adapt the launcher), pull the configured model against port 11435, and configure the generated local key via Drewie's paired memory setup page. The binaries, model downloads and keys are deliberately excluded from git. Server 0.0.9+ is required for SDK v5.

## What is remembered

Explicit preferences and a written record of questions and lessons share one namespace across every harness. Recall combines the user profile with a search grounded in the question, source title and selected text. The source screenshot and complete page contents are not saved in Supermemory. Explaining a topic is not treated as proof that the learner understands it.

Submitted screen captures are separate private local files, bounded to 20 with a 24-hour expiry enforced on reads and saves. They enable saved-moment recovery; they are not long-term memory.

Memory indexing and profile extraction are asynchronous. A searchable document may exist before its profile memories are ready. `node --env-file=.env scripts/check-memory.js` prints the backend, recall counts and whether Drewie context was found, without printing keys or user content.

Explicit notes/preferences are recalled separately from topic search, so they remain available even when the local model has not produced derived profile facts. Local source retrieval and preference persistence are verified. Qwen2.5 passes a direct response check, but an isolated two-minute extraction test produced no derived facts. Automatic profile extraction is not yet verified; source retrieval and generated profiles must not be conflated. `node --env-file=.env scripts/check-local-extraction.js` repeats that check in a temporary namespace and removes the synthetic data afterward.

## Privacy boundary

The memory backend processes text locally. Drawing models still run through the chosen Claude/GPT provider and receive the captured view plus relevant recalled context. No URL ingestion or remote connector is used for memory. The separately installed `codex-supermemory` development plugin currently uses hosted Supermemory; it does not determine Drewie's backend or namespace. Drewie's Codex runs disable CLI hooks and plugins so the coding plugin does not automatically capture drawing conversations into hosted memory.
