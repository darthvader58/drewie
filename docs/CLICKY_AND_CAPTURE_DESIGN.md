# Drewie: capture first, answer later

The browser extension is the current product. A question owns a captured moment, not a live DOM. Scrolling, resuming a video, navigating, closing the source tab, or dismissing Drewie must not invalidate a submitted request.

## What the public Clicky source demonstrates

Reviewed the public repository on 2026-10-27, particularly [CompanionManager.swift](https://github.com/farzaa/clicky/blob/main/leanring-buddy/CompanionManager.swift), [CompanionScreenCaptureUtility.swift](https://github.com/farzaa/clicky/blob/main/leanring-buddy/CompanionScreenCaptureUtility.swift), and its [architecture description](https://github.com/farzaa/clicky/blob/main/AGENTS.md). The public README says newer development is private; these findings concern this public version.

Clicky's manager captures screen images before invoking its vision API, labels images with pixel dimensions, and carries recent question/answer history. The response's pointing coordinates are mapped from image pixels into desktop coordinates. Its native overlay avoids taking keyboard focus. Provider secrets live behind a proxy rather than in the client binary. These are useful patterns for Drewie: independent capture data, explicit coordinate mappings, remembered context, and separation of credentials from UI.

This implementation uses original browser code; no Clicky source was copied. Speech, native global shortcuts, and operating-system overlays are outside the browser milestone.

## Implemented browser flow

1. Circle a region and finish marking, or select **Capture this view**. Drewie freezes the screenshot, marks, timestamp, selected text, video position, and drawing surface. The small capture is retained in the current overlay while the user types.
2. **Draw the idea** submits that capture. The local service writes the immutable request to `.runtime/captures/<id>.json` before starting a model. Files use mode 0600 and the directory mode 0700.
3. The extension stores request IDs and titles in its own local storage. Model work belongs to the service, not the content script or service worker lifetime.
4. If the captured view is still in place, draw transparent ink directly over it. If it has changed, show the original screenshot with the drawing in a clearly labeled **Captured moment** overlay. Closing the drawing returns to the live page.
5. **Saved moments** can reopen the request from another page after navigation or browser restart. In-flight requests continue; an interrupted local service leaves a saved capture that can be resubmitted. Reopening a completed answer does not call the model again.

Recent captures are bounded to 20 and expire after 24 hours. Expired files are removed on reads/new saves; if the service is stopped, physical cleanup waits until it runs again. Supermemory receives question/lesson summaries, not captured pixels. Local captures are distinct from long-term learning memory.

Chrome's activeTab access still requires invoking Drewie on a new site. Browser-internal pages, some PDF viewers, and protected surfaces cannot accept ordinary extension scripts. “Any browser page” means normal pages where Chrome permits extension injection; the desktop roadmap requires an additional native capture host.

## Connections

**Model connections & tests** opens a local configuration page. Provider keys are verified and stored in `.env` with mode 0600. Local CLI login and saved API-key access are independent choices for each harness; saving a key does not change the active mode. API usage uses the provider's API account, separately from subscription access.

## Next desktop boundary

Keep the same capture/context/scene contracts. A future native host replaces tab capture with desktop capture and the browser overlay with a native overlay; it also owns the global shortcut and operating-system permissions. Broader actions such as editing forms or controlling applications should be implemented as explicit tools. Current drawing models have no navigation or shell tools.

## What “better than Clicky” means for Drewie

These are product goals, not a claim of benchmark superiority over Clicky:

- **Precise visual questions:** a lasso and frozen source view define what the learner means by “this.”
- **Durable answers:** scrolling, navigation, and tab closure do not throw away submitted work; saved moments reopen without another model call.
- **Explanations that unfold:** short animated steps, labels, diagrams and a final understanding check, drawn on the original source.
- **A continuous learning thread:** one local Supermemory namespace across Claude, Codex and OpenCode. Remember explicit preferences and past questions; never infer mastery from merely showing an answer.
- **User-controlled workspace:** no autonomous navigation. The current version explains; desktop actions need separate, explicitly scoped tools later.

The next quality milestone should compare actual diagrams against a small curriculum (Pythagoras, virtual memory, attention, mixture of experts) for correctness, label legibility, lasso relevance and response time. Annotation follow-ups are implemented: the current step, new marks, original source and last six exchanges travel together. Drawings are replaced with revised complete steps, preserving source coordinates; the old diagram is not baked into the background. A dedicated comprehension-answer and mastery-tracking flow remains future work.
