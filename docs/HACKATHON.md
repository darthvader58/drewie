# Drewie — judge's quick start

Drewie is a Chrome/Chromium extension and local Node.js service. It draws and explains on the page the learner is already viewing. It does not require a hosted teaching website.

## Install the test build

1. Download and extract the release ZIP, or clone the public repository.
2. Install Node.js 22 or newer. In the project directory, run `npm ci`.
3. Copy `.env.example` to `.env`. Configure a Nebius Token Factory API key and exact model IDs as described below. Never put keys in the extension or commit `.env`.
4. Run `npm start`. Leave this terminal running.
5. Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `extension/`.
6. Open Drewie's extension Options. Paste the token from `.runtime/pairing-token` and connect.
7. Open an ordinary webpage or YouTube video, then click Drewie's toolbar icon. Choose **NVIDIA · Nebius** in **My drawing crew & settings**.

## Required hackathon inference

The `nebius` route calls `https://api.tokenfactory.nebius.com/v1/chat/completions`. NVIDIA Nemotron generates the complete teaching narrative and structured drawing steps. It is not just a logo, offline dependency or unused integration.

Set `DREWIE_NEBIUS_API_KEY`, `DREWIE_NEBIUS_MODEL`, and `DREWIE_NEBIUS_VISION_MODEL` in `.env`. For a vision-capable NVIDIA model, both model settings should contain the same exact catalog ID: the question, page context and screenshot go directly to that model. If the NVIDIA model supports only text, a separately configured Nebius vision model first reads the screenshot; Nemotron then receives those explicit observations and creates the drawing. Missing vision configuration fails clearly instead of silently discarding the screenshot. There is no automatic provider fallback.

The implementation is in [server/nebius.js](../server/nebius.js), with geometry validation in [shared/scene.js](../shared/scene.js). Claude Code, Codex and OpenCode remain selectable alternatives, but select the Nebius route to reproduce the hackathon integration.

## Two-minute interaction

1. Open a math article or pause a lecture video. Open Drewie and choose **Circle something**. Mark a term, equation or diagram, then choose **Done marking**.
2. Ask “Draw and explain this with a concrete example.” The capture is saved before inference. Keep scrolling if you wish: the result still belongs to the saved view.
3. Drewie's transparent drawing animates automatically with spoken captions. Try **Pause**, **Replay**, and **2×**.
4. Circle part of Drewie's own drawing. Ask a follow-up such as “Why does this value stay the same?” Drewie receives the drawing and conversation context.
5. Optional voice input: configure an OpenAI API key for transcription, grant microphone permission, and press **Shift + ArrowDown** to start and again to send. Lasso remains usable while recording. Spoken output uses the browser's built-in speech engine.

## Memory and privacy

The core drawing demo works without installing a local memory server; uncheck **Remember my learning across models**. For persistent personal memory, follow [LOCAL_MEMORY.md](LOCAL_MEMORY.md). Drewie deliberately uses local Supermemory with local extraction and no hosted fallback. Cloud drawing models still receive the selected capture and any retrieved context.

Screenshots and submitted moments stay in local `.runtime/captures`, capped at 20 requests and 24 hours. Supermemory stores lesson summaries and explicit preferences, not screenshots or raw audio. The microphone is activated explicitly. Drewie does not monitor all tabs or navigate websites.

## Reproduce checks

```sh
npm test
npm run check
# Browser checks require Playwright Chromium or DREWIE_TEST_BROWSER.
npm run test:voice
npm run test:view
# A real request uses the configured Nebius account and may consume credits:
node --env-file=.env scripts/smoke-model.js nebius
```

Known boundaries: ordinary HTML pages and video theater mode are supported. Browser-internal pages, the built-in PDF viewer, native fullscreen video and desktop apps are outside this build. Explanations may contain model errors; Drewie is a learning aid, not a correctness guarantee. Public benchmark pilots and their limitations are documented separately; no leaderboard or superiority claim is made in this submission.
