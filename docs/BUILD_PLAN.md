# Drewie: 12-hour hackathon plan

The demo: watch a lecture, tap Drewie at the right edge, optionally circle a term, and ask “draw and explain Pythagoras' theorem.” Drewie draws a triangle, side labels, and equations directly on the existing video frame, then adds a short written explanation. The source stays visible. Switch from Claude to Codex and have the second model remember the same learning preferences through Supermemory.

| Time budget | Deliverable | Acceptance |
| --- | --- | --- |
| Hours 0–2 | Extension launcher, prompt panel, freehand marking | Circle an actual page region without navigating away |
| Hours 2–4 | Screenshot/context capture and local agent service | Send marked viewport + question to one real model |
| Hours 4–6 | Validated drawing format and renderer | Return a readable 3–5 step explanation with replay |
| Hours 6–8 | Claude/Codex/OpenCode routes and optional reviewer | Switch harnesses without changing the UI or drawing format |
| Hours 8–10 | Supermemory profile, retrieval, lesson save | Both agents receive the same learner context |
| Hours 10–12 | Real browser testing, error handling, demo rehearsal | Complete the lecture → circle → prompt → sketch flow reliably |

Implemented foundations: all of the above have code. Claude and Codex text generation, a real Claude-to-Codex review handoff, screenshot-to-Codex-to-renderer, and Supermemory retrieval have been tested live. The vision test uses a temporary extension copy with screenshot access; the shipped extension requires toolbar activation. OpenCode's HTTP contract is tested locally, but a running server/provider connection is still needed for live validation.

Keep out of the hackathon: desktop overlays, automatic navigation, full-video transcription, perfect equation typesetting, unlimited agents, agent-generated executable code, and a multi-user cloud account system. The model chooses a teaching plan; deterministic browser code handles the animation.

Rehearsal subjects: attention (Q/K/V and weighted sums), sparse MoE (routing and selected experts), and virtual memory (page number versus offset). Use prepared demos only as clearly labeled fallbacks, never as evidence that live page understanding worked.
