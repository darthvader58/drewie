# Drewie

A little drawing companion for big ideas. Drewie sits at the right edge of the page you are already using. Open its prompt panel, optionally circle the confusing part, and ask a question. It draws transparent animated ink with spoken and written explanations directly over the current video, article, or paper. There is no separate lesson canvas covering the source.

You can keep browsing while it thinks. Finishing a circle freezes that moment; submitting saves it locally before model execution. If the source moves, Drewie draws on the saved screenshot in an explicitly labeled overlay. **Saved moments** recovers submitted requests after navigation or closing/reopening the browser.

Keep the conversation on the drawing: circle part of Drewie's visible diagram and ask a follow-up or propose an alternative. The next agent sees the current diagram, the new marks and relevant earlier exchanges plus the most recent turns (up to 200 turns retained per thread), and returns revised drawing steps on the same source. **New question** starts fresh. This is turn-based conversation with animated ink; it is not continuous video generation.

Drewie does **not** navigate websites or click through lessons. The learner controls navigation.

## Drewie for Mac (in development)

`mac/` is a native menu bar app that teaches over any app, not just the browser. The Chrome extension below is frozen at its current features.

```sh
npm ci
mac/build.sh --open     # needs Xcode; first launch asks for permissions
```

- **Hold Right ⌥** and ask aloud. Move the pointer around something to point at it; no click needed.
- **Double-tap Right ⌥** for the pen: circle, underline or draw, then double-tap again and type or hold to ask. Esc discards the marks.
- **Tap Right ⌥** to stop and clear. Draw on Drewie's own drawing to ask a follow-up.

Drewie never clicks, types or takes focus. Its drawing layer lets clicks through; the pen layer catches the mouse (including scrolling) only while the pen is on. If the page scrolls or the window moves, the ink fades, the voice continues, and a button offers the drawing on the saved view.

Permissions: **Screen Recording** (one picture of one display per question), **Input Monitoring** (the Right ⌥ key; Drewie sees modifier changes and a count of key presses, never which keys), and **Microphone** (only while you hold the key). Builds are ad-hoc signed, so macOS may ask again after a rebuild unless `DREWIE_SIGN_IDENTITY` names a certificate.

The question, screenshot, app name and window title go to the chosen model. Audio goes to OpenAI for transcription. Checks: `cd mac && xcrun swift test`, and `mac/build/Drewie.app/Contents/MacOS/Drewie --self-test <folder>`, which briefly draws on your screen and confirms focus and clicks are untouched.

**Known gap:** the first step took 8–11 seconds in repeated tests on one circled screenshot with Claude Sonnet; the target is 4.

Inspired by [Clicky](https://github.com/farzaa/clicky) and [Sentient OS](https://github.com/Sentient-OS-Labs/sentient-os). Drewie's code is its own.

## Run locally

Requires Node.js 22+ and a Chromium browser.

```sh
npm ci
npm run services:start
```

For the configured machine, this starts Drewie, OpenCode, Ollama and local Supermemory in the background. Use `npm run services:status` to check them and `npm run services:stop` to stop only the processes this launcher owns. Logs and process records are private files under `.runtime/services`. They survive closing a terminal; automatic launch after a Mac restart is not installed. On a fresh checkout, install/configure local memory first, or use `npm start` for just the drawing API.

Open [local setup](http://127.0.0.1:4317) for installation instructions. The teaching interaction happens in the extension on your existing browser tab. A clearly labeled prepared ink preview is available inside extension settings; it does not call a model or save memories.

## Install the extension

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and select this repository's `extension` directory.
3. Open the extension's **Options** page. Copy the contents of `.runtime/pairing-token` into the pairing field and connect. This is a local service token, not a model API key.
4. Pin Drewie. On a normal website, click the extension icon once to grant access to that tab. A little Drewie button appears on the right.
5. Tap Drewie, choose **Circle something**, draw around the confusing region, and tap **Done marking**. Type a question and choose **Draw the idea**.
6. Use **My drawing crew & settings** to select the drawing model and optional reviewer. Enable screenshots for questions about circled regions. On video pages, the ink is positioned over the visible video element; elsewhere it draws over the current page. The transparent drawing layer lets clicks pass through to the source.

The shortcut is `Alt+Shift+D`. Escape finishes marking or collapses the panel. Closing the panel leaves the right-edge button available. Clicking the extension toolbar icon again removes Drewie from the page.

## Voice and automatic playback

New explanations play automatically. **Pause**, **Replay**, and the **1× / 1.5× / 2×** speed selector control speech and ink together. Steps advance when their narration finishes; silent playback uses a reading timer. Resuming or changing speed restarts the current step. **Speak while drawing** turns narration on or off. Voice quality depends on the browser/OS voices; this build does not use Clicky's ElevenLabs voice.

With Drewie loaded on the focused page, **Shift + ArrowDown** (or **Talk to Drewie**) starts recording and interrupts narration. Press again to stop and submit. Circle the source or Drewie's current drawing while talking; those marks and the conversation accompany the question. On first use, Drewie opens an extension setup tab for browser microphone permission. Allow it, return to the page, then start recording. The shortcut is page-scoped, not an OS-global shortcut.

Voice transcription uses the saved `DREWIE_OPENAI_API_KEY` and `gpt-4o-mini-transcribe`, regardless of the drawing harness. A Claude/Codex subscription alone does not supply transcription API credits. The extension records in an offscreen document so the lasso stays usable. Raw audio goes to OpenAI through the paired local service, is capped at 90 seconds, and is not written to disk or memory. Transcripts become ordinary questions and follow the lesson's memory setting. Closing Drewie, hiding the tab, or navigating stops/discards an active recording. A 90-second timeout also stops/discards it. If sound cannot play, Drewie reports it and continues with timed drawings.

After upgrading from 0.1.0, reload the unpacked extension in `chrome://extensions` to load the offscreen permission and worker. Reopen Drewie on the source tab.

## Model routes

| Choice | Connection | Model configuration |
| --- | --- | --- |
| NVIDIA · Nebius | Nebius Token Factory API | `DREWIE_NEBIUS_MODEL` and `DREWIE_NEBIUS_VISION_MODEL` |
| Claude · Claude Code | Local Claude Code login or saved Anthropic API key | `DREWIE_MODEL`, default `sonnet` |
| GPT · Codex | Local Codex login or saved OpenAI API key | `DREWIE_CODEX_MODEL`, otherwise your Codex default |
| GPT · OpenCode | Your local OpenCode server and connected OpenAI provider | `DREWIE_GPT_MODEL=provider/model-id` |
| Custom model · OpenCode | Your local OpenCode server and connected provider | `DREWIE_OPENCODE_MODEL=provider/model-id` |

Copy `.env.example` to `.env` only if `.env` does not already exist. **Do not overwrite an existing Supermemory key.** Set exact model IDs supported by your account rather than guessing a model name. Restart the service after editing configuration.

Use **Model connections & tests** in Drewie's settings to verify/save provider keys or run a small live connection test. Keys are stored in local `.env`, never the content script. Saving a key does not switch access modes: choose **Local login** or **Saved API key** per provider. API credits are separate from subscriptions. Anthropic documents API-key authentication for third-party Agent SDK products; do not offer subscription-login access to a distributed product without their approval.

OpenCode 1.19.4 is installed with this project. Run `npm run start:opencode` in another terminal. It reuses `DREWIE_OPENAI_API_KEY`, isolates config/data in `.runtime/opencode`, and binds a password-protected server to 127.0.0.1:4096. The supplied launcher enables only OpenAI; other providers need deliberate configuration. External session tools are denied; only OpenCode's output-only `StructuredOutput` tool is allowed. Drewie uses the official SDK v2 interface. Claude and Codex do not need OpenCode running.

The reviewer can use another harness. For example, select **Claude · Claude Code** to draw and **GPT · Codex** to review. These are two independent agent runs coordinated by Drewie, with the same captured context and learning memory. They are not a claim that Claude natively spawns GPT subagents. Review is sequential and adds latency and model usage.

## Shared learning memory

This build chooses **Supermemory local**, using server 0.0.9 and SDK v5. Storage, embeddings and memory extraction run on this Mac; telemetry and update checks are disabled. There is no automatic hosted fallback. One learner namespace, `drewie_shashwat_learning`, is shared by every drawing model. The local service key is stored as `SUPERMEMORY_LOCAL_API_KEY`; a hosted credential cannot satisfy local configuration.

The background launcher handles these services. To run them individually in foreground terminals:

```sh
npm run start:ollama   # local extraction model, 127.0.0.1:11435
npm run start:memory   # local Supermemory, 127.0.0.1:6767
npm run start:opencode # optional GPT/OpenCode route, 127.0.0.1:4096
npm start             # Drewie API, 127.0.0.1:4317
```

On this machine the local server and `qwen2.5:7b` model are installed under `.runtime`; the Ollama executable is configured in `.env`. These ignored binaries/models are not part of a fresh checkout. See [local memory setup](docs/LOCAL_MEMORY.md). Local memory does not make cloud drawing models local: the chosen Claude/GPT provider receives the question, screenshot and retrieved learning context to generate the drawing.

Before a live lesson, Drewie retrieves the learner profile and relevant past context. After generation and optional review, it saves the question, source title/page, video timestamp if available, lesson summary, and unanswered understanding check. Screenshots and full page text are not stored in Supermemory. Drawing an explanation does not mark a topic as mastered. Memory can be turned off per lesson, and explicit preferences can be saved with **Remember this**.

Memory extraction is asynchronous. A saved lesson may take time to appear in profile/search results. Memory outages are surfaced in the panel and do not prevent a lesson; they never switch to hosted storage. The service does not provide a multi-user login system; use a different server/profile configuration for another learner. The local Supermemory UI is at http://127.0.0.1:6767. The separately installed **codex-supermemory** coding integration currently uses its own hosted credentials; it is not Drewie's memory backend.

The dedicated key is stored in ignored `.env` with owner-only permissions. The extension stores only the local pairing token. Claude/Codex/OpenCode retain their own credential and transcript policies; Drewie's temporary Codex image file is removed after each run. API keys are never sent to content scripts.

## What the MVP covers

- Expandable right-edge companion, text prompts, selected text, and freehand page marking.
- Visible-tab screenshots with user marks composited into the image; viewport bounds accompany the request.
- Transparent SVG ink directly on the source screen, including right triangles, lines, arrows, labels, highlights, circles, and optional boxes. Step controls stay in the prompt panel; short explanations appear over the source.
- Step navigation, replay, pause, follow-up simplification, and a comprehension question.
- A real Claude Agent SDK adapter, Codex SDK adapter, and OpenCode SDK adapter.
- Shared Supermemory recall/save and an optional second model reviewing the lesson.
- Opt-in page following every 20 seconds while the tab is visible. This is periodic context refresh, not continuous video understanding.
- Cancellation, immutable local captures, recovery after navigation/browser restart, local API pairing, and validation of model-generated geometry.

Drawings are staged ink animations over the source, not generated videos or a model moving a mouse each frame. Model reasoning takes seconds; the renderer animates locally. Claude and Codex have both passed live text-generation checks, and a real Claude-draws/Codex-reviews run passed in 45 seconds. These are measurements, not latency guarantees.

## Current boundaries

- The extension is activated per tab using the toolbar icon; it does not monitor all browsing.
- It sees the current viewport and accessible top-level text, not an entire video/paper or unseen Canvas pages. Current visible YouTube captions are included when available. No full transcript downloader is implemented.
- Cross-origin embedded content can be seen in a screenshot, but its DOM text is not read. There is no special Canvas integration yet.
- Browser-internal pages and the built-in PDF viewer may reject content-script injection. Use an ordinary HTML PDF viewer for the hackathon; a dedicated PDF viewer and desktop overlay are later work.
- Native video fullscreen cannot contain the page overlay. Use theater mode or exit native fullscreen.
- Results belong to the captured moment. Page movement changes where they are presented, not whether they are delivered. Submitted captures are private local files under `.runtime/captures`, bounded to 20; 24-hour expiry is enforced on reads/new saves. A draft captured before submission lives in the current overlay. Follow mode is off by default and stops when Drewie is collapsed; submitted work continues unless explicitly stopped.
- No desktop capture/overlay, automatic navigation, arbitrary code execution in the page, or account sync UI.

## Verification

```sh
npm test
npm run check
npm run test:browser
npm run test:view
npm run test:recovery
npm run test:voice
node scripts/smoke-model.js codex
node --env-file=.env scripts/check-memory.js
```

Browser tests need Playwright Chromium installed (`npx playwright install chromium`), or set `DREWIE_TEST_BROWSER` to a Chromium executable. Screenshots are written to ignored `artifacts/`. `smoke-model.js` makes a real model request using synthetic lecture context; normal unit/browser demo tests do not consume model usage. `check-memory.js` reads the dedicated learner namespace and prints counts, not secrets.

`test:view` uses the actual overlay with a deterministic model transport to check typing focus and delivery on the saved image after scrolling, resizing, and navigation. `test:recovery` verifies the actual extension background and storage through hard navigation, tab closure, and browser restart using a local fake model. These tests do not consume model usage or save learning memory.

`npm run test:live` runs a real Codex vision request against a synthetic video frame about Pythagoras and checks that its output is transparent and attached to the video. Because headless automation cannot grant `activeTab` by clicking the actual browser toolbar, this test loads a temporary extension copy with screenshot access. The shipped manifest is unchanged. The test does not store its synthetic lesson in Supermemory. `/test-page` and `/test-video` are development fixtures, not product destinations.

`test:voice` verifies autoplay, speech completion, 2× timing, interruption, lasso follow-ups, and late-response cancellation with deterministic speech events. It also runs the real extension/offscreen MediaRecorder using a synthetic microphone and a local transcription stub. It does not record the user or call a paid provider.

See [the 12-hour build plan](docs/BUILD_PLAN.md) and [architecture](docs/ARCHITECTURE.md).
Set `DREWIE_TEST_HARNESS=opencode` when running `test:live` to verify the OpenCode vision route instead.
The [capture design and Clicky analysis](docs/CLICKY_AND_CAPTURE_DESIGN.md) describes the revised lifecycle and desktop boundary.

## Comparative evaluation

A 36-case comparative pilot against Clicky's public-source prompt is complete. Both arms used GPT-5.4 mini through Codex. Drewie scored 60.0% vs 73.3% on the MathVista sample, 44.4% vs 63.9% on MMTutorBench rubric criteria, and 39.6% vs 33.2% on TutorBench. These are small, adapted samples, not official leaderboard scores or a comparison against the current private Clicky app. See [measured results, failures and limitations](docs/BENCHMARK_RESULTS.md) and the [reproducible protocol](benchmarks/PROTOCOL.md).

## Primary references

- [Claude Agent SDK subagents](https://code.claude.com/docs/en/agent-sdk/subagents)
- [Claude Agent SDK structured output](https://code.claude.com/docs/en/agent-sdk/structured-outputs)
- [Codex SDK](https://learn.chatgpt.com/docs/codex-sdk)
- [OpenCode SDK](https://docs.opencode.ai/docs/sdk/)
- [OpenCode providers](https://docs.opencode.ai/docs/providers/)
- [Supermemory documentation](https://supermemory.ai/docs)
- [Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)
