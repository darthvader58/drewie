# Architecture

The browser is the learner's workspace. Drewie observes only what the learner shares and draws explanations over that workspace. It has no navigation role.

```text
Right-edge Drewie button → prompt panel + freehand marks
                     ↓
Visible-tab screenshot + marked-region bounds + visible text + question
                     ↓
Paired localhost service (one active lesson, cancellation, deadline)
                     ↓
Supermemory learner profile + relevant learning history
                     ↓
Drawing agent: Claude Code | Codex | OpenCode
                     ↓
Optional reviewing agent: independently selected harness
                     ↓
Schema + geometry validation → transparent ink on the original video/page
                     ↓
Supermemory: question, taught concepts, unanswered understanding check
```

`server/harness.js` is the harness boundary; `shared/scene.js` is the rendering contract. Models emit triangles, lines, highlights, boxes, circles, arrows, and text in logical 1000×600 coordinates. The browser maps these coordinates onto the visible video element or page surface. The output has no background, border, or enclosing sketchboard, and receives no pointer events. Short written explanations sit over the source; playback controls stay in Drewie's prompt panel. There is no model-authored JavaScript, HTML, or SVG execution. `server/memory.js` owns the learner namespace so model switching never changes the identity used for recall and persistence.

Claude uses the Claude Agent SDK with built-in tools disabled. Codex uses an isolated temporary working directory, read-only sandbox, shell/apps/plugins disabled, disabled web search, and structured output. OpenCode uses a local server and denied session tool permissions. SDK/CLI configuration and provider support can still vary; keep integration tests tied to installed versions. The application coordinates the planner and reviewer itself rather than depending on each harness's native subagent orchestration.

The localhost API accepts paired requests, checks Host and Origin, limits payload sizes, and returns job IDs immediately so Chrome's service worker does not wait through a model turn. Request ownership is maintained per tab. Page content and memory are explicitly treated as untrusted reference data in prompts. Schema validation rejects unsupported primitives and out-of-bounds drawings; text is inserted with textContent.

## Captured drawing conversations

Submitted requests persist locally before inference. A request carries a clean base screenshot separately from its annotated model image. A follow-up composites the current drawing and new user marks onto the original base image, and includes the current step's structured geometry plus up to six prior exchanges. Lasso coordinates are mapped into the original drawing coordinates, including when a saved screenshot has been resized. Returning scenes replace earlier ink without leaving old annotations baked into the backdrop. Invalid geometry gets one bounded model repair pass. Saved moments restore the source and conversational context after navigation.

Memory is explicitly selected as local Supermemory. Recall reads derived profiles, relevant lesson history and explicit preferences; preferences remain available through local semantic retrieval while profile extraction is pending. Missing local service never activates a hosted fallback.

## Desktop adapter

Keep the `CaptureContext → Scene` contract. Add a desktop capture adapter for the selected window and a transparent always-on-top overlay with a drawing/input mode. The existing local service, model routes, learning namespace, and scene renderer remain reusable. Desktop permissions, per-monitor coordinates, app focus, and click-through behavior are separate work. Browser navigation remains under the learner's control.

## Next quality improvements

Use crop-specific vision input alongside the full frame, improve mathematical typesetting, support arrows attached to individual page elements, preserve lessons as a local notebook, evaluate diagram correctness on a small curriculum, and add a deliberate comprehension-answer loop before recording mastery. Current output attaches to the video surface as a whole; tracking individual moving objects inside video is not implemented.
