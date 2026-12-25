# Drewie vs Clicky's public-source prompt: comparative pilot

Run completed 2026-10-29. **The results do not support claiming Drewie is better than Clicky.** Drewie trails the controlled baseline on visual answers and focused lecture tutoring, while showing a small, uncertain advantage on the sampled broader tutoring tasks. This is evidence about the evaluated configuration, not every Claude/GPT route or the current private Clicky product.

## What actually ran

- 36 fixed cases, 35 images, 72 successful generations; no generation failures excluded.
- Both systems: GPT-5.4 mini through Codex SDK 0.164.0, low reasoning effort, fresh context, no tools, no learning-memory access.
- Drewie: the real lesson-generation prompt, schema, validation and repair pipeline; reviewer disabled.
- Baseline: Clicky's public `companionVoiceResponseSystemPrompt`, pinned to commit `e71105ce091d71dff4d89cf5d8d37ea1df460961`, wrapped only in a one-field text transport schema. Same source images/questions/context. This is a public-prompt reimplementation, not Clicky's complete app or its original Claude model.
- GPT-5.4 blind grading/extraction: 36 primary pair evaluations, then 21 tutoring-pair evaluations with reversed A/B order. The judge belongs to the same provider family as the generating model.
- Drewie's renderer produced 152 step images, with automated layout diagnostics and direct visual inspection of selected failures.

## Sampled scores

| Benchmark / measure | Cases | Drewie | Clicky public-prompt baseline | Difference, paired 95% bootstrap interval |
|---|---:|---:|---:|---:|
| MathVista: final-answer accuracy | 15 | 60.0% (9/15) | 73.3% (11/15) | −13.3 pp [−40.0, +13.3] |
| MMTutorBench: per-item rubric pass rate | 12 | 44.4% | 63.9% | −19.4 pp [−36.1, −2.8] |
| TutorBench: per-item rubric pass rate | 9 | 39.6% | 33.2% | +6.4 pp [−2.5, +12.8] |

These are small, stratified **pilot samples**, not full benchmark or official leaderboard scores. MathVista uses deterministic normalization after answer extraction without gold labels. Tutoring rates are unweighted item-macro averages over the original rubric criteria. Bootstrap intervals quantify variation across these sampled cases, not judge reliability, training-data contamination, model variability, or general superiority. All questions and examples are public; prior model exposure is unknown.

Sampling: three MathVista cases per task; three MMTutorBench cases per selected domain (algebra, analysis/calculus, geometry, statistics); three TutorBench cases per use case. IDs were selected by seeded SHA-256 ranking before scored generation. The public TutorBench release contained 1,473 rows, versus the paper's reported 1,490. Full provenance and adaptation details are in the [protocol](../benchmarks/PROTOCOL.md).

Median generation latency was **8.1 seconds for Drewie versus 4.6 seconds for the baseline** (p90: 11.8 vs 6.8 seconds). These are generation times under three-way concurrent execution, not voice-to-first-drawing latency. Drewie's structured diagrams require more output than the baseline text.

## Judge sensitivity

With response order reversed, MMTutorBench scored 37.5% vs 58.3%, and TutorBench 40.6% vs 37.9%. Direction stayed the same. Across the 314 binary tutoring decisions, 33 changed: **89.5% agreement**. This check combines order sensitivity and stochastic judge variation; it does not isolate either factor. Primary scores above are retained unchanged.

The grader sees flattened captions and visible label text, not the rendered drawing. Visual-label duplication may affect brevity judgments, and it cannot reliably establish geometric correctness. Rendering diagnostics and visual inspection are separate. No teachers or students took part, so this does not measure learning gains.

## Concrete failures worth fixing

1. **Contradictory final answers.** MathVista 179 correctly derives a 20 cm perimeter but ends its check with a contradictory 28 cm answer. MathVista 206 correctly computes scale factor 3 yet names option C, although 3 is option B. The extractor returned no settled answer for both. This needs consistency checking across captions, labels, choices and final checks.
2. **Too much explanation for a hint.** MMTutorBench rewards help with the learner's immediate step. Drewie's multi-step default often gives away subsequent steps or solves beyond the request. Richer teaching should be available when requested; a hint needs a different response length and stopping rule.
3. **Wrong mathematical structure.** In MMTutorBench `xEn7YrfauLo_92`, Drewie says a triangle is equilateral, derives a contradictory 45° interior angle, and uses the renderer's right-triangle primitive. This requires semantic checks and more suitable geometry, not merely prettier styling. [Rendered failure](../benchmarks/results/v1/renders/mmtutor-xEn7YrfauLo_92-step-4.png).
4. **Drawing collisions and weak grounding.** In `eaMqjgDBHCk_165`, multiple labels occupy the same small region. In MathVista 810, circles claimed to mark source objects are clustered away from those objects. Bounds validation alone does not catch either. [Label collision](../benchmarks/results/v1/renders/mmtutor-eaMqjgDBHCk_165-step-4.png) · [Grounding failure](../benchmarks/results/v1/renders/mathvista-810-step-1.png).
5. **The judge misses factual errors too.** Both systems claimed that the real solutions to `x² = 2ˣ` were only 2 and 4 in `eaMqjgDBHCk_165`. There is also a negative root, approximately −0.766664696, when no positive-domain restriction is imposed. The primary judge did not flag this omission. This manual audit note is preserved separately; scores were not silently changed.

## Renderer audit

Of 152 generated steps:

| Heuristic flag | Steps |
|---|---:|
| Label-label overlap exceeding 15% of the smaller label's bounding-box area | 26 |
| Nonempty label beyond its containing box/circle, with 8 px tolerance | 3 |
| Nonempty text beyond the 1000×600 drawing surface | 2 |
| Label extending into the reserved bottom explanation region (below y=440) | 32 |

These flags can co-occur. They are diagnostics, not a validated aesthetic score or a comparative Clicky drawing benchmark. Empty labels and intentionally external highlight labels are excluded. Source imagery is stretched to the declared 1000×600 test surface for render inspection; the local render fixture does not reproduce every live-browser layout condition. Three high-flag frames were inspected; not all 152 frames were manually reviewed.

## Recommended next changes

1. Add explicit hint / explain / deep-dive response modes, selected from the request and conversation.
2. Validate final answers and option letters against the explanation before playback; have a reviewer check contradictions and assumptions.
3. Lay out and measure text before display, resolve label collisions, and verify pointers against the selected/source region.
4. Support general triangles and richer mathematical shapes rather than using a right triangle for every triangle.
5. Re-evaluate the changed build on new held-out IDs before measuring it on these now-known failures. Treat the present cases as regression examples, not an unbiased new test.

No production prompts were tuned after inspecting this pilot. The measured 0.2.0 source files are snapshotted with hashes beside the outputs.

## Relevant external benchmarks

- [MathVista](https://github.com/lupantech/MathVista): established visual mathematical reasoning; public `testmini` has 1,000 examples. Sample executed here.
- [Scale AI TutorBench](https://labs.scale.com/leaderboard/tutorbench): industry-authored multimodal adaptive explanations, assessment/feedback and active-learning hints. Sample executed here using the [public dataset](https://huggingface.co/datasets/ScaleAI/TutorBench).
- [MMTutorBench](https://github.com/TangciuYueng/MMTutorBench): 770 math-tutoring examples based on lecture frames, with per-item rubrics. Closest match to the paused-video teaching use case. Sample executed here.
- [ScreenSpot-Pro](https://github.com/likaixin2000/ScreenSpot-Pro-GUI-Grounding): useful for later precise pointer grounding on dense screens. Not run; Drewie's task is explaining marked material, not locating UI controls.
- [Design2Code](https://github.com/NoviScl/Design2Code): screenshot-to-webpage fidelity. Not run; indirect inspiration for visual-layout diagnostics, not a valid proxy for teaching-diagram quality.

The selected suite spans reasoning, pedagogy and product-specific rendering. There is no evidence here that one published score alone measures the entire live drawing-tutor experience.

## Reproduce and inspect

- [Protocol and commands](../benchmarks/PROTOCOL.md)
- [Preparation](../benchmarks/prepare.js), [generation/grading](../benchmarks/run.js), [scoring](../benchmarks/report.js), [render audit](../benchmarks/render.js)
- [Frozen inputs and selection manifest](../benchmarks/data/manifest.json)
- [Machine-readable scores and failed criteria](../benchmarks/results/v1/scores.json)
- [Full case report](../benchmarks/results/v1/REPORT.md)
- [Order sensitivity](../benchmarks/results/v1/order-sensitivity.json), [layout metrics](../benchmarks/results/v1/render-audit.json)

Downloaded datasets and generated evidence are ignored by Git, but available locally. Preserve dataset licenses and do not train on these test samples. A malformed-input preflight run is archived separately and documented in the protocol; the selected IDs were unchanged and no incorrect scored results were dropped.

## v2 validation (2026-11-02): offline checks, no new model calls

The pilot's fixes (adaptive step count, answer-consistency rules, new triangle/curve primitives, measured label placement, transcript retrieval) were left unvalidated when the Codex session paused. Everything below reuses saved outputs or public data; it does **not** re-measure tutoring accuracy, which needs a fresh held-out generation run.

### Drawing layout: same 152 v1 steps, re-rendered

| Heuristic (steps affected) | v1 renderer | v2 renderer | v2 + caption-band fit |
|---|---:|---:|---:|
| Overlapping labels | 26 | **0** | **0** |
| Text outside its box/circle | 3 | 9 | **0** |
| Text off the board | 2 | 0 | **0** |
| Text in the caption band | 32 | 0 | **0** |

The v2 renderer clamped labels above the caption band but left boxes the model drew *inside* that band, so the label floated above an empty box (9 steps). `validateGeometry` now lifts, and only if needed uniformly shrinks, the step's ink above y=430. Highlights stay put because they mark real page content. The raw-geometry control (`BENCH_RAW_GEOMETRY=1`) reproduces the 9 failures. These are layout heuristics plus spot visual inspection, not a published drawing benchmark. Evidence: `benchmarks/results/v2/renderer-fit/`.

### Long annotation conversations: LongMemEval-S retrieval

Each of 467 non-abstention LongMemEval-S questions becomes a Drewie-shaped transcript (user/assistant pairs, truncated to Drewie's 2,000/4,000-char caps). It holds the evidence sessions plus seeded distractors, at Drewie's 200-turn cap. Metric: did the turns holding the answer reach the model? No model calls, so this is an upper bound on downstream accuracy, not an accuracy score.

| Strategy at 200 turns | Any evidence turn | All evidence turns | Context sent |
|---|---:|---:|---:|
| Last 6 turns (v1) | 5.1% | 1.3% | 11.8k chars |
| BM25 retrieval, full text (v2) | 81.4% | 57.0% | 23.9k chars |
| Retrieval + query-centred excerpts of older turns (v2.1) | **95.1%** | **80.1%** | 31.8k chars |

v2.1 keeps the six most recent turns verbatim, sends older retrieved turns as ≤1,200-char windows around the query terms (marked with …), and uses a 32k-char / 30-turn budget. Excerpting can cut the fact itself. On the 151 questions whose answer appears verbatim in the evidence, the answer text still reaches the model in 94.0% of cases. Full text at a 48k budget reaches 95.4%, at 50% more context. Multi-session questions (59% all-evidence) remain the weakest type: they need several scattered turns. LongMemEval is chat-assistant memory, a proxy for Drewie's annotation conversations rather than a direct measure. Reproduce with `node benchmarks/long-context.js`; results are in `benchmarks/results/v2/long-context/results.json`.

### Still unmeasured

- Tutoring/answer accuracy after the prompt changes (MathVista, MMTutorBench, TutorBench) on a **new held-out sample**. v1 cases informed the fixes, so re-scoring them would overstate the gain.
- Circled-region grounding on real browser pages: does the explanation address what was lassoed, and does the ink land on it? No published benchmark measures this directly; it needs a purpose-built, clearly labeled interaction test.
