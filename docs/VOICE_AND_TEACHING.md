# Voice, playback and teaching quality

Drewie 0.2.0 follows the public Clicky implementation's separation between microphone capture, transcription, conversation and spoken response. Clicky's public `BuddyDictationManager.swift` manages explicit recording/finalization/cancellation states; `CompanionManager.swift` interrupts pending responses on a new question and uses ElevenLabs TTS. Drewie implements a browser-specific equivalent with an offscreen MediaRecorder, paired local transcription endpoint and browser speech synthesis. It does not copy Clicky's native implementation or claim parity with its current private product.

References reviewed: [Clicky source](https://github.com/farzaa/clicky), [dictation manager](https://github.com/farzaa/clicky/blob/main/leanring-buddy/BuddyDictationManager.swift), [companion manager](https://github.com/farzaa/clicky/blob/main/leanring-buddy/CompanionManager.swift), [Chrome offscreen documents](https://developer.chrome.com/docs/extensions/reference/api/offscreen), [OpenAI speech to text](https://developers.openai.com/api/docs/guides/speech-to-text).

## Teaching changes

The former prompt asked for no voice, 3–5 steps, seven shapes, and captions under 200 characters. The updated prompt permits 4–7 meaningful steps, up to 24 shapes per step, and explanations up to the existing 450-character schema limit. It explicitly requires causal explanations, worked values, stable layout, assumptions, misconception handling and a reasoning check. Follow-ups remain tied to the circled object and preserve relevant geometry. The optional reviewer checks factual claims, arithmetic, source grounding and diagram layout.

These instructions increase the room for explanation; they do not establish that Drewie is more accurate than Clicky. Geometry validation catches bounds and invalid dimensions, not conceptual errors or every label collision. Browser speech voices also differ from Clicky's voice. A useful comparison would give both systems the same source, initial question and circled follow-up, then assess factual accuracy, explanatory completeness, drawing grounding/readability and whether the learner can solve a changed example. A subsequent controlled public-prompt pilot has now been performed; see [the measured benchmark results](BENCHMARK_RESULTS.md). It does not establish superiority over the current Clicky product.

## Verified on 2026-10-29

- 21 unit/integration checks passed, including paired voice endpoints, rejected website origins, payload limits and provider failures.
- Deterministic browser checks passed for autoplay, narration-end advancement, 2× speech and ink, pause/replay, shortcut repeat suppression, lasso conversation and cancellation of late transcripts.
- Actual extension/offscreen MediaRecorder passed start/stop, WebM transport, automatic submission, subsequent recording and cleanup with a synthetic microphone.
- Existing extension and capture/view-stability regressions passed.
- A synthetic spoken sentence was correctly transcribed by the real OpenAI connection; no user microphone audio was recorded.
- Aside loaded version 0.2.0 and generated a live Codex virtual-memory lesson with memory disabled. Autoplay ran, 2× was selected, the microphone control appeared, and the browser reported speech synthesis active. The 4096-byte-page example correctly decomposed 0x1234 into VPN 1 and offset 0x234 and mapped frame 0xA to 0xA234. The lesson distinguished TLB miss from page fault and included permission faults. Screenshot: `artifacts/drewie-voice-2x-aside.png`.

The initial real-user microphone permission and the user's audible playback experience still need their first use. The automated checks do not establish audible voice quality.
