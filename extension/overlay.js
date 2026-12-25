(async () => {
  if (globalThis.__drewie) { globalThis.__drewie.close(); return; }
  const lab = globalThis.__DREWIE_LAB__;
  const send = lab?.send || (async message => {
    const response = await chrome.runtime.sendMessage(message);
    if (response?.error) throw new Error(response.error);
    return response.data;
  });
  const host = document.createElement('drewie-companion');
  const shadow = host.attachShadow({ mode: 'open' });
  const cssURL = lab ? '/overlay.css' : chrome.runtime.getURL('overlay.css');
  const css = await fetch(cssURL).then(r => r.text());
  const style = document.createElement('style'); style.textContent = css; shadow.append(style);
  const root = document.createElement('div'); root.className = 'drewie';
  root.innerHTML = `
    <div class="selection-outline" hidden></div>
    <svg class="ink-layer" aria-label="Circle the confusing part of the page"></svg>
    <button class="launcher" aria-label="Open Drewie">${globalThis.DrewieDrawing.mascot}</button>
    <div class="snapshot-backdrop" hidden><img class="snapshot-image" alt="Saved page at the moment you asked Drewie"><div class="snapshot-label">Captured moment · your live page is underneath</div></div>
    <section class="board" aria-label="Drewie's on-screen drawing" hidden>
      <svg class="sketch"></svg>
      <div class="screen-note"><h3 class="step-title"></h3><p class="explanation"></p></div>
    </section>
    <section class="companion" aria-label="Drewie teaching assistant" hidden>
      <header><div class="mascot">${globalThis.DrewieDrawing.mascot}</div><div><div class="brand">drewie<span style="color:#b699d4">.</span></div><div class="subbrand">your little drawing companion</div></div><button class="icon-button close" aria-label="Close Drewie">×</button></header>
      <div class="eyebrow">BIG IDEAS. LITTLE DOODLES.</div><div class="hello">Shall we draw it out?</div>
      <p class="hint">Select something confusing, or tell me where you're stuck. One tiny step at a time.</p>
      <textarea aria-label="What should Drewie explain?" maxlength="2000" placeholder="Could you draw Pythagoras’ theorem and explain it?"></textarea>
      <div class="row mark-tools"><button class="soft mark">✎ Circle something</button><button class="soft clear-ink" hidden>Clear marks</button></div>
      <div class="row voice-tools"><button class="soft mic" aria-label="Start microphone" aria-pressed="false">● Talk to Drewie</button><span class="voice-state" role="status">Shift + ↓ to talk · again to send</span></div>
      <div class="source"></div>
      <div class="capture-tools"><button class="soft capture-now">Capture this view</button><button class="soft use-live" hidden>Use current page</button><span class="capture-state"></span></div>
      <div class="row"><button class="primary explain">✧ Draw the idea</button><button class="soft cancel" hidden>Stop</button></div>
      <div class="lesson-controls" hidden><div class="row space"><h2 class="board-title"></h2><span class="badge"></span></div><div class="board-footer"><button class="soft prev" aria-label="Previous step">←</button><button class="soft play" aria-label="Play animation">Play</button><button class="soft next" aria-label="Next step">→</button><div class="progress" aria-label="Lesson steps"></div><button class="soft replay">Replay</button><button class="icon-button hide-board" aria-label="Hide drawing">×</button></div><div class="row playback-options"><label>Speed <select class="speed" aria-label="Playback speed"><option value="1">1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label><label><input class="spoken" type="checkbox" checked> Speak while drawing</label></div><div class="check" hidden></div></div>
      <div class="row followups" hidden style="margin-top:9px"><button class="soft simpler">Simpler, please</button><button class="soft show-board">Show sketch</button><button class="soft new-question">New question</button></div>
      <p class="conversation-state privacy" hidden></p>
      <p class="status" role="status" aria-live="polite">I'm here when you need a little clarity.</p>
      <details class="saved-moments"><summary>Saved moments</summary><div class="saved-list"></div><p class="privacy">Stored on this Mac for up to 24 hours · latest 20 requests.</p></details>
      <details class="settings"><summary>My drawing crew & settings</summary>
        <button class="soft demo">Preview ink · prepared example</button>
        <label>Draw with <select class="harness" aria-label="Drawing harness"><option value="nebius">NVIDIA · Nebius</option><option value="claude">Claude · Claude Code</option><option value="codex">GPT · Codex</option><option value="gpt-opencode">GPT · OpenCode</option><option value="opencode">Custom model · OpenCode</option></select></label>
        <label><input type="checkbox" class="review"> Check my explanation with a second agent</label>
        <label>Reviewer <select class="reviewer" aria-label="Review harness"><option value="same">Same harness</option><option value="nebius">NVIDIA · Nebius</option><option value="claude">Claude · Claude Code</option><option value="codex">GPT · Codex</option><option value="gpt-opencode">GPT · OpenCode</option><option value="opencode">Custom model · OpenCode</option></select></label>
        <label><input type="checkbox" class="screenshot" checked> Include a screenshot of this tab</label>
        <label><input type="checkbox" class="pause-video"> Pause video when I ask for help</label>
        <label><input type="checkbox" class="follow"> Follow this page (check every 20 seconds)</label>
        <label><input type="checkbox" class="memory" checked> Remember my learning across models</label>
        <div class="memory-state">Shared memory: checking connection…</div>
        <textarea class="memory-note" maxlength="2000" aria-label="A preference for Drewie to remember" placeholder="Remember: I learn best with concrete examples…"></textarea>
        <button class="soft remember-note">Remember this</button>
        <button class="soft pair" style="margin-top:10px">Connect local service</button>
        <button class="soft connections" style="margin-top:10px">Model connections & tests</button>
      </details>
      <p class="privacy">Capture once, then keep browsing. Your model sees the saved view. Shared memory saves questions and lesson summaries, not screenshots.</p>
    </section>`;
  shadow.append(root); document.documentElement.append(host);
  // Keep text entry visible to browser/site focus detection. A textarea inside
  // shadow DOM makes document.activeElement look like a non-editable custom tag.
  for (const [index, textarea] of [...shadow.querySelectorAll('textarea')].entries()) {
    const slot = document.createElement('slot'); slot.name = `drewie-input-${index}`;
    textarea.slot = slot.name; textarea.replaceWith(slot); host.append(textarea);
  }
  const $ = selector => shadow.querySelector(selector) || host.querySelector(selector);
  let scene, step = 0, playback, jobId, busy = false, closed = false, requestId = 0;
  let lastFingerprint = '', lastQuestion = '', lastMode = 'demo', selected = '', selectedRect;
  let drawing = false, strokes = [], activeStroke, activePath, memoryState = '';
  let surfaceElement = null, surface, lessonAnchor = null;
  let pendingCapture = null, lessonCapture = null, showCaptured = false;
  let conversationTurns = [], conversationAnchor = null, sourceChanged = false;
  let playing = false, playbackGeneration = 0, utterance = null;
  let voiceState = 'idle', voiceGeneration = 0;
  const playbackSpeed = () => Number($('.speed').value) || 1;
  const cancelledRequests = new Set();
  const listeners = [];
  function listen(target, name, fn, options) { target.addEventListener(name, fn, options); listeners.push(() => target.removeEventListener(name, fn, options)); }
  function status(text, error = false) { $('.status').textContent = text; $('.status').classList.toggle('error', error); }
  function setBusy(value) { busy = value; $('.explain').disabled = value; $('.demo').disabled = value; $('.simpler').disabled = value; $('.cancel').hidden = !value; }
  function setDrawing(value) {
    drawing = value; $('.ink-layer').classList.toggle('drawing', value); $('.mark').classList.toggle('active', value);
    $('.mark').textContent = value ? '✓ Done marking' : '✎ Circle something';
    if (value) { chooseSurface(); observedView = readView(); pausePlayback(); if (scene) render(false); status(scene ? 'Circle part of my drawing, then ask your follow-up.' : 'Draw around what confuses you, then tap Done marking.'); }
  }
  function clearInk() { strokes = []; activeStroke = null; activePath = null; $('.ink-layer').replaceChildren(); $('.clear-ink').hidden = true; }
  function markedRegion() {
    const points = strokes.flat(); if (!points.length) return null;
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys), coordinateSystem: 'viewport CSS pixels', strokeCount: strokes.length };
  }
  function logicalRegion(region, area) {
    if (!region || !area?.width || !area?.height) return null;
    return { x: Math.round((region.x - area.x) * 1000 / area.width), y: Math.round((region.y - area.y) * 600 / area.height),
      width: Math.round(region.width * 1000 / area.width), height: Math.round(region.height * 600 / area.height), coordinateSystem: '1000×600 drawing coordinates' };
  }
  async function annotateScreenshot(data, capturedStrokes, viewport, drawingStep, drawingSurface) {
    const img = new Image(); img.src = data; await img.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / img.width);
    canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.scale(canvas.width / viewport.width, canvas.height / viewport.height);
    if (drawingStep) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      globalThis.DrewieDrawing.render(svg, drawingStep, false);
      svg.setAttribute('width', '1000'); svg.setAttribute('height', '600');
      const styles = document.createElementNS('http://www.w3.org/2000/svg', 'style');
      styles.textContent = '.sketch-label{fill:#494152;font:24px sans-serif;paint-order:stroke fill;stroke:#fffdf9;stroke-width:5px;stroke-linejoin:round}';
      svg.prepend(styles);
      const diagram = new Image(); diagram.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
      await diagram.decode();
      ctx.drawImage(diagram, drawingSurface.x, drawingSurface.y, drawingSurface.width, drawingSurface.height);
    }
    ctx.strokeStyle = '#a05ee0'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const points of capturedStrokes) { ctx.beginPath(); points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); }
    return canvas.toDataURL('image/jpeg', 0.8);
  }
  function pausePlayback() {
    playing = false; playbackGeneration++; clearTimeout(playback); playback = null;
    if (utterance) { utterance = null; window.speechSynthesis?.cancel(); }
    $('.play').textContent = 'Play'; $('.play').setAttribute('aria-label', 'Play explanation');
    $('.sketch').getAnimations({ subtree: true }).forEach(animation => animation.pause());
  }
  function playStep() {
    pausePlayback();
    if (!scene || closed || document.hidden || voiceState !== 'idle') return;
    setDrawing(false); playing = true;
    const generation = playbackGeneration, speed = playbackSpeed();
    $('.play').textContent = 'Pause'; $('.play').setAttribute('aria-label', 'Pause explanation');
    render();
    const current = scene.steps[step];
    const text = `${current.title}. ${current.explanation}${step === scene.steps.length - 1 && scene.check ? ' A tiny check: ' + scene.check : ''}`;
    const readingMs = Math.max(3500, text.split(/\s+/).length * 360) / speed;
    const currentPlayback = () => playing && generation === playbackGeneration && !closed;
    const advance = () => {
      if (!currentPlayback()) return;
      utterance = null; clearTimeout(playback);
      if (step < scene.steps.length - 1) { step++; playStep(); } else pausePlayback();
    };
    const silently = () => { if (currentPlayback()) { clearTimeout(playback); playback = setTimeout(advance, readingMs); } };
    if (!$('.spoken').checked) { silently(); return; }
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      status('Speech playback is unavailable in this browser. The drawing will still play.'); silently(); return;
    }
    const speech = new SpeechSynthesisUtterance(text); utterance = speech;
    speech.rate = speed; speech.lang = 'en-US';
    const voices = speechSynthesis.getVoices();
    const voice = voices.find(v => v.localService && /^en[-_]/i.test(v.lang)) || voices.find(v => /^en[-_]/i.test(v.lang));
    if (voice) speech.voice = voice;
    let started = false;
    speech.onstart = () => {
      if (!currentPlayback()) return;
      started = true; clearTimeout(playback); render();
      // A missing browser end event must not leave the lesson stuck forever.
      playback = setTimeout(() => {
        if (!currentPlayback()) return;
        speech.onend = null; speech.onerror = null; speechSynthesis.cancel();
        status('Speech playback stopped responding. Continuing the drawing.'); advance();
      }, Math.max(30000, readingMs * 4));
    };
    speech.onend = advance;
    speech.onerror = () => {
      if (!currentPlayback()) return;
      utterance = null; status('Speech could not play. Tap Play to retry, or continue with the drawing.'); silently();
    };
    playback = setTimeout(() => {
      if (!currentPlayback() || started) return;
      speech.onend = null; speech.onerror = null; speechSynthesis.cancel(); utterance = null;
      status('Speech did not start. The drawing is continuing; tap Play to retry sound.'); silently();
    }, 5000);
    speechSynthesis.speak(speech);
  }
  function setVoiceState(value, text) {
    voiceState = value;
    const recording = value === 'recording';
    $('.mic').textContent = recording ? '■ Send voice question' : value === 'starting' ? 'Opening mic…' : value === 'processing' ? 'Transcribing…' : '● Talk to Drewie';
    $('.mic').setAttribute('aria-label', recording ? 'Stop microphone and send' : 'Start microphone');
    $('.mic').setAttribute('aria-pressed', String(recording));
    $('.mic').disabled = value === 'processing';
    $('.voice-state').textContent = text || 'Shift + ↓ to talk · again to send';
  }
  function cancelVoice() {
    if (voiceState === 'idle') return;
    voiceGeneration++; if (voiceState === 'processing') setBusy(false); setVoiceState('idle');
    void send({ type: 'voice-cancel' }).catch(() => {});
  }
  async function toggleVoice() {
    if (voiceState === 'processing') return;
    if (voiceState === 'starting') { cancelVoice(); return; }
    const generation = ++voiceGeneration;
    if (voiceState === 'recording') {
      setVoiceState('processing', 'Mic off · understanding your question…'); setDrawing(false);
      // Freeze the view immediately, while transcription runs independently.
      const capture = pendingCapture ? Promise.resolve(pendingCapture) : captureMoment();
      const transcript = send({ type: 'voice-stop' });
      setBusy(true);
      try {
        const results = await Promise.allSettled([capture, transcript]);
        if (closed || generation !== voiceGeneration) return;
        if (results[1].status === 'fulfilled') $('textarea').value = results[1].value.text || '';
        for (const result of results) if (result.status === 'rejected') throw result.reason;
        const text = results[1].value.text?.trim();
        if (!text) throw new Error('I didn’t catch any speech. Try again.');
        pendingCapture = results[0].value; setVoiceState('idle'); setBusy(false);
        await explain('live', text);
      } catch (error) {
        if (generation === voiceGeneration && !closed) { status(error.message, true); setVoiceState('idle'); setBusy(false); }
      }
      return;
    }
    pausePlayback();
    $('.companion').hidden = false; $('.launcher').hidden = true;
    setVoiceState('starting', 'Opening microphone…');
    if (busy) await cancel();
    if (closed || generation !== voiceGeneration) return;
    try {
      const result = await send({ type: 'voice-start' });
      if (closed || generation !== voiceGeneration) { void send({ type: 'voice-cancel' }).catch(() => {}); return; }
      if (result.needsPermission) setVoiceState('idle', 'Allow the microphone in the setup tab, then press Shift + ↓ again.');
      else if (result.recording) setVoiceState('recording', 'Listening · circle anything · Shift + ↓ to send');
      else setVoiceState('idle');
    } catch (error) { if (generation === voiceGeneration && !closed) { setVoiceState('idle'); status(error.message, true); } }
  }
  function chooseSurface() {
    const videos = [...document.querySelectorAll('video')].filter(video => {
      const r = video.getBoundingClientRect(); return r.width > 200 && r.height > 120 && r.bottom > 0 && r.top < innerHeight;
    }).sort((a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return y.width * y.height - x.width * x.height; });
    surfaceElement = videos[0] || null;
    positionSurface();
    return surface;
  }
  function positionSurface() {
    if (showCaptured && lessonCapture?.screenshot) {
      const { viewport, drawingSurface: captured } = lessonCapture.context;
      const panelLeft = $('.companion').hidden ? innerWidth - 20 : $('.companion').getBoundingClientRect().left - 16;
      const scale = Math.min(Math.max(240, panelLeft - 24) / viewport.width, (innerHeight - 80) / viewport.height);
      const left = 12, top = Math.max(44, (innerHeight - viewport.height * scale) / 2);
      Object.assign($('.snapshot-image').style, { left: `${left}px`, top: `${top}px`, width: `${viewport.width * scale}px`, height: `${viewport.height * scale}px` });
      surface = { type: 'capture', x: left + captured.x * scale, y: top + captured.y * scale, width: captured.width * scale, height: captured.height * scale };
      Object.assign($('.board').style, { left: `${surface.x}px`, top: `${surface.y}px`, width: `${surface.width}px`, height: `${surface.height}px` });
      $('.board').dataset.surface = 'capture';
      return;
    }
    const rect = surfaceElement?.isConnected ? surfaceElement.getBoundingClientRect() : null;
    const panel = $('.companion').getBoundingClientRect();
    const rightLimit = $('.companion').hidden ? innerWidth - 20 : panel.left - 16;
    if (rect) {
      surface = { type: 'video', x: rect.x, y: rect.y, width: lessonAnchor ? rect.width * lessonAnchor.width : Math.max(200, Math.min(rect.width, rightLimit - rect.x)), height: rect.height };
    } else surface = { type: 'page', x: 20, y: 30, width: Math.max(240, rightLimit - 20), height: Math.max(300, innerHeight - 70) };
    Object.assign($('.board').style, { left: `${surface.x}px`, top: `${surface.y}px`, width: `${surface.width}px`, height: `${surface.height}px` });
    $('.board').dataset.surface = surface.type;
  }
  function render(animate = true) {
    if (!scene) return;
    if (lessonCapture?.screenshot && (!lessonCapture.view || staleView(lessonCapture.view, readView(), false))) showCaptured = true;
    $('.snapshot-backdrop').hidden = !showCaptured;
    if (showCaptured) $('.snapshot-image').src = lessonCapture.screenshot;
    const current = scene.steps[step];
    if (!surface) chooseSurface(); else positionSurface();
    $('.board').hidden = false;
    $('.lesson-controls').hidden = false;
    $('.board-title').textContent = scene.title;
    $('.step-title').textContent = current.title;
    $('.explanation').textContent = current.explanation;
    globalThis.DrewieDrawing.render($('.sketch'), current, animate, playbackSpeed());
    $('.prev').disabled = step === 0; $('.next').disabled = step === scene.steps.length - 1;
    $('.progress').replaceChildren();
    scene.steps.forEach((_, index) => {
      const button = document.createElement('button'); button.className = 'dot' + (index === step ? ' current' : '');
      button.setAttribute('aria-label', `Step ${index + 1}`); button.setAttribute('aria-current', index === step ? 'step' : 'false');
      button.onclick = () => { pausePlayback(); step = index; render(); }; $('.progress').append(button);
    });
    $('.check').hidden = !scene.check || step !== scene.steps.length - 1; $('.check').textContent = 'A tiny check: ' + scene.check;
  }
  function captureSelection() {
    const selection = window.getSelection();
    if (!selection?.rangeCount || !selection.toString().trim() || host.contains(selection.anchorNode)) return;
    selected = selection.toString().slice(0, 2000);
    const r = selection.getRangeAt(0).getBoundingClientRect();
    selectedRect = { x: r.x, y: r.y, width: r.width, height: r.height };
    $('.source').textContent = '↳ ' + selected.slice(0, 90);
  }
  function visibleText() {
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
    const chunks = []; let count = 0, length = 0, n;
    while ((n = walker.nextNode()) && count++ < 6000 && length < 10000) {
      const parent = n.parentElement;
      if (!parent || parent.closest('script,style,noscript,input,textarea,select,[contenteditable],drewie-companion')) continue;
      const text = n.textContent.trim(); if (!text) continue;
      const r = parent.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth || r.width === 0 || r.height === 0) continue;
      if (getComputedStyle(parent).visibility === 'hidden') continue;
      chunks.push(text); length += text.length;
    }
    return chunks.join(' ').slice(0, 10000);
  }
  function context() {
    const video = document.querySelector('video');
    const area = chooseSurface(), region = markedRegion();
    return {
      title: document.title.slice(0, 300),
      url: /(^|\.)youtube\.com$/.test(location.hostname) && location.pathname === '/watch'
        ? sourceURL() : location.origin + location.pathname,
      selection: selected, visibleText: visibleText(),
      markedRegion: region, markedRegionOnDrawing: logicalRegion(region, area),
      drawingSurface: area,
      captions: [...document.querySelectorAll('.ytp-caption-segment')].map(el => el.textContent).join(' ').slice(0, 1500),
      viewport: { width: innerWidth, height: innerHeight, scrollY },
      video: video ? { time: Math.round(video.currentTime), paused: video.paused } : null,
      capturedAt: new Date().toISOString()
    };
  }
  function sourceURL() {
    const url = new URL(location.href);
    if (/(^|\.)youtube\.com$/.test(url.hostname) && url.pathname === '/watch') {
      // Playback/tracking URL updates do not mean the learner changed videos.
      return `${url.origin}${url.pathname}?v=${encodeURIComponent(url.searchParams.get('v') || '')}`;
    }
    return url.href;
  }
  function readView() {
    const video = surfaceElement?.isConnected ? surfaceElement : null;
    const r = video?.getBoundingClientRect();
    return { url: sourceURL(), x: scrollX, y: scrollY, width: innerWidth, height: innerHeight,
      video, source: video?.currentSrc, time: video?.currentTime,
      rect: r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null };
  }
  const differs = (a, b) => Math.abs(a - b) > 2;
  function staleView(before, after, automatic) {
    if (before.url !== after.url || differs(before.x, after.x) || differs(before.y, after.y)) return true;
    if (before.video) {
      return before.video !== after.video || before.source !== after.source ||
        (!automatic && Math.abs(before.time - after.time) > 1) ||
        !after.rect?.width || !after.rect?.height;
    }
    return differs(before.width, after.width) || differs(before.height, after.height);
  }
  function fingerprint(c) { return JSON.stringify([c.url, c.selection, c.visibleText, c.captions, c.video ? Math.floor(c.video.time / 20) : null]); }
  function captureLabel(capture) {
    $('.capture-state').textContent = capture ? `Saved ${new Date(capture.context.capturedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · you can keep browsing` : '';
    $('.use-live').hidden = !capture;
  }
  async function captureMoment() {
    if (scene && lessonCapture) {
      // Preserve the source and geometry. Only the diagram and new marks change.
      render(false);
      const original = lessonCapture.context.drawingSurface;
      const mapped = strokes.map(points => points.map(p => ({
        x: original.x + (p.x - surface.x) * original.width / surface.width,
        y: original.y + (p.y - surface.y) * original.height / surface.height
      })));
      const c = structuredClone(lessonCapture.context);
      const points = mapped.flat();
      c.markedRegion = points.length ? { x: Math.min(...points.map(p => p.x)), y: Math.min(...points.map(p => p.y)),
        width: Math.max(...points.map(p => p.x)) - Math.min(...points.map(p => p.x)), height: Math.max(...points.map(p => p.y)) - Math.min(...points.map(p => p.y)),
        strokeCount: mapped.length, coordinateSystem: 'original captured viewport CSS pixels' } : null;
      c.capturedAt = new Date().toISOString();
      c.markedRegionOnDrawing = logicalRegion(c.markedRegion, original);
      const mark = c.markedRegionOnDrawing;
      c.markedDrawingShapes = mark ? scene.steps[step].shapes.map((s, index) => ({ ...s, index })).filter(s => {
        const left = Math.min(s.x, s.x + s.w), right = Math.max(s.x, s.x + s.w);
        const top = Math.min(s.y, s.y + s.h), bottom = Math.max(s.y, s.y + s.h);
        return right >= mark.x && left <= mark.x + mark.width && bottom >= mark.y && top <= mark.y + mark.height;
      }) : [];
      const baseScreenshot = lessonCapture.baseScreenshot || lessonCapture.screenshot;
      const screenshot = baseScreenshot && $('.screenshot').checked ? await annotateScreenshot(baseScreenshot, mapped, c.viewport, scene.steps[step], original) : null;
      return { context: c, screenshot, baseScreenshot, view: lessonCapture.view,
        conversation: { title: scene.title, drawing: structuredClone(scene.steps[step]), turns: structuredClone(conversationTurns.slice(-200)) } };
    }
    captureSelection(); lessonAnchor = null;
    const c = context(), view = readView();
    const capturedStrokes = strokes.map(points => points.map(p => ({ ...p })));
    let screenshot, baseScreenshot;
    if ($('.screenshot').checked && !lab) {
      // Opacity hides slotted native textareas too; their CSS resets inherited visibility.
      host.style.opacity = '0';
      try {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const raw = (await send({ type: 'capture' })).screenshot;
        baseScreenshot = await annotateScreenshot(raw, [], c.viewport);
        screenshot = await annotateScreenshot(baseScreenshot, capturedStrokes, c.viewport);
      } finally { host.style.opacity = ''; }
    }
    const capture = { context: c, screenshot, baseScreenshot, view, ...(conversationAnchor && conversationTurns.length ? { conversation: { ...conversationAnchor, turns: structuredClone(conversationTurns), sourceChanged } } : {}) };
    captureLabel(capture);
    return capture;
  }
  async function freezeMoment() {
    if (busy) return;
    setBusy(true); status('Saving this moment…');
    try { pendingCapture = await captureMoment(); status('Captured. Write your question; you can keep browsing.'); }
    catch (error) { status(error.message, true); }
    finally { setBusy(false); }
  }
  async function refreshSaved() {
    if (lab) return;
    try {
      const { items } = await send({ type: 'recent' });
      $('.saved-list').replaceChildren();
      for (const item of items) {
        const button = document.createElement('button'); button.className = 'soft saved-item';
        button.textContent = `${new Date(item.created).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${item.title || 'Captured page'}`;
        button.onclick = () => restoreMoment(item.id); $('.saved-list').append(button);
      }
    } catch { /* Local service can be paired from settings. */ }
  }
  async function restoreMoment(id) {
    if (busy) return;
    const request = ++requestId; setBusy(true);
    try {
      let job = await send({ type: 'restore', id });
      if (closed || request !== requestId) return;
      if (!job.snapshot) throw new Error('This older request has no saved capture.');
      pendingCapture = { context: job.snapshot.context, screenshot: job.snapshot.baseScreenshot || job.snapshot.screenshot, baseScreenshot: job.snapshot.baseScreenshot, view: null };
      conversationTurns = job.snapshot.conversation?.turns || [];
      sourceChanged = false; conversationAnchor = null;
      captureLabel(pendingCapture); $('textarea').value = job.snapshot.question; lastQuestion = job.snapshot.question; lastMode = 'live';
      jobId = id;
      while (job.status === 'running' && request === requestId && !closed) {
        status(job.message); await new Promise(resolve => setTimeout(resolve, 1000));
        job = await send({ type: 'poll', id });
      }
      if (closed || request !== requestId) return;
      if (job.status !== 'done') throw new Error(job.message);
      lessonCapture = pendingCapture; scene = job.scene; step = 0; showCaptured = !!lessonCapture.screenshot;
      rememberTurn(job.snapshot.question, scene); pendingCapture = null;
      playStep(); $('.badge').textContent = 'Saved moment'; $('.followups').hidden = false; status(scene.intro);
    } catch (error) { status(error.message, true); }
    finally { if (request === requestId) { jobId = null; setBusy(false); } }
  }
  async function cancel() {
    cancelledRequests.add(requestId); requestId++; const id = jobId; jobId = null; setBusy(false);
    if (id) await send({ type: 'cancel', id }).catch(() => {});
  }
  async function explain(mode = 'live', questionOverride, automatic = false) {
    if (busy || closed) return;
    pausePlayback(); setDrawing(false); captureSelection();
    const question = questionOverride || $('textarea').value.trim() || (selected ? `Explain this: ${selected}` : 'Explain the main concept visible on this page.');
    lastQuestion = question; lastMode = mode;
    const request = ++requestId;
    let capturedView, capturedSurface, capture;
    setBusy(true); status(mode === 'demo' ? 'Opening a prepared sketch…' : 'Taking a little look at the page…');
    try {
      let result;
      if (mode === 'demo') {
        showCaptured = false; lessonCapture = null;
        lessonAnchor = null; chooseSurface();
        result = await send({ type: 'demo', topic: question });
      } else {
        if (strokes.length && (!$('.screenshot').checked || lab)) throw new Error(lab ? 'This development fixture sends only text. Use the extension for questions about circled regions.' : 'Enable screenshots in settings so I can see your circled region.');
        if (!pendingCapture && $('.pause-video').checked && !automatic) document.querySelectorAll('video').forEach(v => v.pause());
        capture = (!automatic && pendingCapture) || await captureMoment();
        pendingCapture = capture;
        const { context: c, screenshot } = capture; lastFingerprint = fingerprint(c);
        capturedView = capture.view; capturedSurface = { ...c.drawingSurface };
        if (request !== requestId || closed) return;
        const started = await send({ type: 'start', input: {
          harness: $('.harness').value, question, context: c, screenshot, baseScreenshot: capture.baseScreenshot, conversation: capture.conversation,
          review: $('.review').checked, reviewer: $('.reviewer').value, memory: $('.memory').checked
        } });
        if (request !== requestId || closed) { if (cancelledRequests.has(request)) await send({ type: 'cancel', id: started.id }); return; }
        jobId = started.id;
        void refreshSaved();
        while (request === requestId && !closed) {
          const job = await send({ type: 'poll', id: jobId });
          if (job.status === 'done') { result = job.scene; memoryState = job.memory; break; }
          if (job.status !== 'running') throw new Error(job.message);
          status(job.message);
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }
      if (!result || request !== requestId || closed) return;
      lessonCapture = capture ? { ...capture, screenshot: capture.baseScreenshot || capture.screenshot } : null;
      showCaptured = !!capture?.screenshot && (!capturedView || staleView(capturedView, readView(), automatic));
      // Model coordinates refer to the captured video. Preserve that mapping if
      // opening a browser sidebar resized the player while the model was working.
      lessonAnchor = capturedView?.video ? { width: capturedSurface.width / capturedView.rect.width } : null;
      scene = result; step = 0; if (!$('.companion').hidden) playStep();
      if (mode !== 'demo') { rememberTurn(question, scene); pendingCapture = null; }
      $('.badge').textContent = mode === 'demo' ? 'Prepared demo' : showCaptured ? 'Saved moment' : 'From this view';
      $('.followups').hidden = false;
      status(scene.intro);
      if (mode !== 'demo') $('.memory-state').textContent = ({ saved: 'Learning saved to Supermemory · shared across models', 'not-configured': 'Memory is not connected yet', 'save-unavailable': 'Lesson ready · memory could not be saved', 'recall-unavailable': 'Previous memory was unavailable', off: 'Memory off for this lesson' })[memoryState] || 'Shared memory ready';
      if (selectedRect && mode !== 'demo' && !showCaptured) {
        const el = $('.selection-outline');
        Object.assign(el.style, { left: `${selectedRect.x - 4}px`, top: `${selectedRect.y - 4}px`, width: `${selectedRect.width + 8}px`, height: `${selectedRect.height + 8}px` });
        el.hidden = false;
      }
    } catch (error) {
      if (request === requestId && !closed) { status(error.message, true); $('.follow').checked = false; }
    } finally { if (request === requestId) { jobId = null; setBusy(false); } }
  }
  function close() {
    closed = true; requestId++; cancelVoice(); pausePlayback(); clearInterval(followTimer);
    listeners.forEach(remove => remove()); host.remove(); delete globalThis.__drewie;
  }
  function hideDrawing() { pausePlayback(); $('.board').hidden = true; $('.snapshot-backdrop').hidden = true; $('.selection-outline').hidden = true; }
  function rememberTurn(question, result) {
    conversationAnchor = { title: result.title, drawing: structuredClone(result.steps[0]) }; sourceChanged = false;
    conversationTurns.push({ question, answer: `${result.title}\n${result.steps.map(s => `${s.title}: ${s.explanation}`).join('\n')}`.slice(0, 4000) });
    conversationTurns = conversationTurns.slice(-200);
    $('.conversation-state').hidden = false;
    $('.conversation-state').textContent = 'Circle my drawing and ask a follow-up. We’ll keep working on this idea.';
    $('textarea').value = ''; $('textarea').placeholder = 'What do you mean by this arrow? Could it work another way?';
  }
  function newQuestion() {
    if (busy) return;
    cancelVoice();
    pendingCapture = null; lessonCapture = null; scene = null; conversationTurns = []; conversationAnchor = null; sourceChanged = false; showCaptured = false;
    captureLabel(null); clearInk(); hideDrawing(); $('.lesson-controls').hidden = true; $('.followups').hidden = true; $('.conversation-state').hidden = true;
    $('textarea').value = ''; $('textarea').placeholder = 'What would you like to understand?';
    status('A fresh question. Circle something on the page.');
  }
  function collapse() { cancelVoice(); setBusy(false); setDrawing(false); hideDrawing(); $('.follow').checked = false; $('.companion').hidden = true; $('.launcher').hidden = false; }
  $('.close').onclick = collapse;
  $('.launcher').onclick = () => { $('.companion').hidden = false; $('.launcher').hidden = true; $('textarea').focus({ preventScroll: true }); void refreshSaved(); };
  $('.mark').onclick = async () => {
    if (busy) return;
    if (!drawing) { pendingCapture = null; captureLabel(null); clearInk(); setDrawing(true); }
    else { setDrawing(false); await freezeMoment(); $('textarea').focus({ preventScroll: true }); }
  };
  $('.capture-now').onclick = () => { setDrawing(false); void freezeMoment(); };
  $('.use-live').onclick = () => {
    if (busy) return;
    if (scene) conversationAnchor = { title: scene.title, drawing: structuredClone(scene.steps[step]) };
    pausePlayback(); setDrawing(false); clearInk(); hideDrawing();
    pendingCapture = null; lessonCapture = null; scene = null; showCaptured = false; sourceChanged = true;
    captureLabel(null); $('.lesson-controls').hidden = true;
    status('Continuing our conversation on the current page. Circle the new part.');
  };
  $('.new-question').onclick = newQuestion;
  $('.clear-ink').onclick = clearInk;
  listen($('.ink-layer'), 'pointerdown', event => {
    if (!drawing || strokes.length >= 6) return;
    event.preventDefault(); $('.ink-layer').setPointerCapture(event.pointerId);
    activeStroke = [{ x: event.clientX, y: event.clientY }]; strokes.push(activeStroke);
    activePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    activePath.setAttribute('d', `M ${event.clientX} ${event.clientY}`); $('.ink-layer').append(activePath);
    $('.clear-ink').hidden = false;
  });
  listen($('.ink-layer'), 'pointermove', event => {
    if (!drawing || !activeStroke || activeStroke.length >= 600) return;
    const previous = activeStroke[activeStroke.length - 1];
    if (Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 3) return;
    activeStroke.push({ x: event.clientX, y: event.clientY });
    activePath.setAttribute('d', activeStroke.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' '));
  });
  const endStroke = () => { activeStroke = null; activePath = null; };
  listen($('.ink-layer'), 'pointerup', endStroke); listen($('.ink-layer'), 'pointercancel', endStroke);
  $('.mic').onclick = toggleVoice;
  $('.explain').onclick = () => { cancelVoice(); void explain(); };
  $('.demo').onclick = () => explain('demo');
  $('.cancel').onclick = async () => { cancelVoice(); await cancel(); status('Paused. We can pick it up whenever you like.'); };
  $('.prev').onclick = () => { pausePlayback(); step = Math.max(0, step - 1); render(); };
  $('.next').onclick = () => { pausePlayback(); step = Math.min(scene.steps.length - 1, step + 1); render(); };
  $('.replay').onclick = () => { step = 0; playStep(); };
  $('.play').onclick = () => {
    if (playing) { pausePlayback(); return; }
    if (scene && step === scene.steps.length - 1) step = 0;
    playStep();
  };
  $('.speed').onchange = () => { if (playing) playStep(); else if (scene) render(false); };
  $('.spoken').onchange = () => { if (playing) playStep(); };
  $('.hide-board').onclick = hideDrawing;
  $('.show-board').onclick = () => render(false);
  $('.simpler').onclick = () => lastMode === 'demo'
    ? status('This is a prepared demo. Choose a model and Draw the idea for a tailored explanation.')
    : explain('live', `Explain more simply, using one concrete example. Previous topic: ${lastQuestion.slice(0, 800)}. Previous explanation: ${scene?.steps[step]?.explanation || ''}`);
  $('.pair').onclick = () => send({ type: 'settings' }).catch(error => status(error.message, true));
  $('.connections').onclick = () => send({ type: 'connections' }).catch(error => status(error.message, true));
  $('.remember-note').onclick = async () => {
    try { await send({ type: 'memory-note', note: $('.memory-note').value }); $('.memory-note').value = ''; status('Saved to our shared memory. Every drawing model can pick it up.'); }
    catch (error) { status(error.message, true); }
  };
  $('.follow').onchange = () => {
    lastFingerprint = '';
    status($('.follow').checked ? 'Following this visible tab every 20 seconds. Turn this off to stop sending context.' : 'Follow mode is off.');
  };
  chooseSurface();
  let observedView = readView();
  function moved(force = false) {
    const next = readView(), previous = observedView;
    const rectChanged = previous.rect && next.rect && ['x', 'y', 'width', 'height'].some(key => differs(previous.rect[key], next.rect[key]));
    if (force !== true && !staleView(previous, next, true) && !rectChanged && !differs(previous.width, next.width) && !differs(previous.height, next.height)) return;
    observedView = next;
    selectedRect = null; $('.selection-outline').hidden = true;
    if (force !== true && previous.video && !staleView(previous, next, true) && previous.rect.width && previous.rect.height) {
      // Keep a circle on its video region when the window/player is resized.
      for (const points of strokes) for (const p of points) {
        p.x = next.rect.x + (p.x - previous.rect.x) * next.rect.width / previous.rect.width;
        p.y = next.rect.y + (p.y - previous.rect.y) * next.rect.height / previous.rect.height;
      }
      [...$('.ink-layer').children].forEach((path, i) => path.setAttribute('d', strokes[i].map((p, j) => `${j ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ')));
    } else clearInk();
    if (scene && showCaptured) positionSurface();
    else if (scene && lessonCapture && staleView(lessonCapture.view || previous, next, false)) { hideDrawing(); status('Your drawing is saved. Tap Show sketch to revisit the captured moment.'); }
    else if (scene && surfaceElement?.isConnected) positionSurface(); else if (scene) $('.board').hidden = true;
  }
  listen(window, 'scroll', moved, { passive: true }); listen(window, 'resize', moved, { passive: true });
  listen(document, 'selectionchange', captureSelection);
  for (const type of ['keydown', 'keypress', 'keyup']) listen(window, type, e => {
    if (e.key === 'ArrowDown' && e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && !e.isComposing) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (type === 'keydown' && !e.repeat) void toggleVoice();
      return;
    }
    if (!e.composedPath().includes(host)) return;
    // Isolate typing from page/extension shortcuts without cancelling native
    // text editing, selection, IME, or browser-level keyboard commands.
    e.stopImmediatePropagation();
    if (type === 'keydown' && e.key === 'Escape' && !e.isComposing) { if (drawing) setDrawing(false); else collapse(); }
  }, true);
  listen(document, 'keydown', e => { if (e.key === 'Escape' && drawing) setDrawing(false); });
  listen(document, 'visibilitychange', () => { if (document.hidden) { pausePlayback(); cancelVoice(); if (!jobId) setBusy(false); } });
  listen(window, 'pagehide', () => { pausePlayback(); cancelVoice(); });
  if (!lab && chrome.runtime.onMessage) {
    const voiceMessage = message => {
      if (message.type === 'voice-ready') setVoiceState('idle', 'Microphone ready · Shift + ↓ to start');
      if (message.type === 'voice-expired') { cancelVoice(); status('Recording stopped after 90 seconds. Try a shorter question.'); }
    };
    chrome.runtime.onMessage.addListener(voiceMessage);
    listeners.push(() => chrome.runtime.onMessage.removeListener(voiceMessage));
  }
  listen(document, 'fullscreenchange', () => {
    const full = document.fullscreenElement;
    if (full && full.tagName !== 'VIDEO') full.append(host);
    else document.documentElement.append(host);
    if (full?.tagName === 'VIDEO') status('Use theater mode or exit native fullscreen to see my drawing.');
    moved();
  });
  let previousURL = sourceURL();
  const followTimer = setInterval(() => {
    if (sourceURL() !== previousURL) { previousURL = sourceURL(); moved(true); selected = ''; $('.source').textContent = document.title; }
    if (closed || busy || voiceState !== 'idle' || playing || document.hidden || !$('.follow').checked) return;
    const c = context(); if (fingerprint(c) !== lastFingerprint) void explain('live', undefined, true);
  }, 20000);
  $('.source').textContent = '↳ ' + document.title;
  if (lab) { $('.screenshot').checked = false; $('.screenshot').disabled = true; }
  captureSelection();
  void refreshSaved();
  send({ type: 'memory-status' }).then(result => { $('.memory-state').textContent = `Supermemory ${result.backend || ''} · ${result.configured ? 'configured across models' : 'not configured'}`; }).catch(() => { $('.memory-state').textContent = 'Connect local service to use shared memory'; });
  globalThis.__drewie = { close };
  if (lab) window.dispatchEvent(new Event('drewie-ready'));
})().catch(error => console.error('Drewie could not open:', error));
