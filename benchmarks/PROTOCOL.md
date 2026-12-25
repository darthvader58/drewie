# Drewie comparative pilot — protocol v1

This evaluates Drewie's lesson-generation pipeline against the exact public Clicky companion prompt, on the same GPT-5.4 mini model through Codex SDK 0.164.0, low reasoning effort, no external tools, no memory, fresh session per item. It is a prompt/response-format comparison, NOT a test of the current closed-source Clicky application, its native interaction, speech quality, or proprietary drawing implementation.

Both arms receive the identical benchmark question, image bytes and source context. Drewie uses the production generateLesson/validation/repair pipeline and JSON drawing schema; the baseline returns Clicky's spoken text plus optional point tag in a one-field transport envelope. The envelope is the only extra output-format constraint. Output ceilings differ because Drewie's existing schema constrains its captions/steps; no additional length cap is imposed on the baseline. Inputs are sent directly to lesson generation: this bypasses the extension's capture and text-entry UI.

## Fixed sample and scoring

Seed: `drewie-eval-2026-10-29-v1`. Select lowest SHA256(seed + source ID) within each stratum, before scored generation. No performance-based exclusions or retries of wrong answers.

- MathVista: 15 official testmini cases, three per task across all five tasks. Original question/query and image. Answers are excluded from generation and from the extraction judge. Grade extracted final answers against the published answer using deterministic choice/numeric normalization. This is an adapted sampled accuracy, not official full-testmini scoring.
- MMTutorBench: 12 cases, three each from algebra, analysis/calculus, geometry and statistics. Use the published single-current-image-and-question condition, not previous/future frames or reference solutions. Apply every published per-item rubric criterion.
- Scale AI TutorBench: nine cases, three per use case sampled across the available 1,473-row public release. Original problem, prior explanation (where the task supplies it), follow-up and image. Apply every original rubric criterion. The paper describes 1,490 cases; the fetched public release differs.

Use GPT-5.4 at low effort as a blind rubric judge/extractor. A/B order is deterministically balanced by case hash; judge sees no system names. It still may infer style; both generation and grading use the OpenAI family, so this is not independent human evaluation. Each score includes an audit reason. Errors/timeouts remain in denominators. Report item-macro rubric pass rates and paired bootstrap intervals, not a misleading aggregate of unrelated benchmarks. One sampled response per system/item; no significance or broad superiority claim based on small differences.

Rendering checks separately run Drewie's actual renderer on all generated steps, measuring text-label overlap, text extending beyond containing shapes, note-region intrusion and out-of-bounds text. These are heuristics requiring visual inspection, not a published benchmark or Clicky drawing comparison.

Inputs, references and images stay in `benchmarks/data`; outputs, latencies, grades and case results in `benchmarks/results/v1`. Generation prompts never include reference answers or grading rubrics. Local learner memory is not read/written. Snapshot source prompt/schema/renderer and their hashes. Public data are downloaded locally and not vendored into the repository. Preserve upstream licensing: MathVista CC BY-SA 4.0 with source-image rights; MMTutorBench CC BY-NC 4.0; TutorBench see its dataset card. No benchmark material is used for training.

A preflight adapter error (MathVista JSON lacked the HF `query` column) was caught before scored evaluation, stopped, and corrected to use the official HF query. One incomplete/invalid baseline response is archived under `invalid-adapter-preflight`, excluded as malformed input—not based on model performance. The same selected IDs are retained.

## Sources

- https://github.com/lupantech/MathVista
- https://huggingface.co/datasets/AI4Math/MathVista
- https://labs.scale.com/leaderboard/tutorbench
- https://huggingface.co/datasets/ScaleAI/TutorBench
- https://github.com/TangciuYueng/MMTutorBench
- https://huggingface.co/datasets/Tangchiu/mmtutorbench
- https://github.com/farzaa/clicky (commit recorded in manifest)

## Run

`node benchmarks/prepare.js` downloads and freezes the manifest (network required).

`node --env-file=.env benchmarks/run.js generate` resumes absent generation files only.

`node --env-file=.env benchmarks/run.js grade` resumes absent grades only.

`node benchmarks/report.js` computes scores from saved evidence.

Use `BENCH_CONCURRENCY` to bound concurrent requests. Do not overwrite successful runs after prompt tuning; use a new `BENCH_RESULTS` directory and a new holdout set for subsequent evaluation. These commands consume provider API usage. They do not launch the live Clicky app or measure learning gains in students.

## Post-run diagnostics

After the primary run, all 21 tutoring pairs were graded again with reversed A/B order via `node --env-file=.env benchmarks/run.js grade-reverse`. Primary scores were retained unchanged. This is an order/stochastic-sensitivity diagnostic, not an independent evaluator. See the results report for agreement. Renderer diagnostics were refined to exclude empty labels and intentional text outside highlight boxes; original model outputs were unchanged.
