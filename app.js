'use strict';

(() => {
  const el = id => document.getElementById(id);
  const LANG_KEY = 'handsfree-log.language';
  const PREFS_KEY = 'handsfree-log.prefs';
  const SAMPLE_W = 160;
  const SAMPLE_H = 120;

  const DEFAULT_PREFS = {
    schemaVersion: 1,
    settleMs: 400,
    sensitivity: 'std',
    sharpFloor: 14,
    soundOn: true,
    dupGuard: true,
    demoScene: 'bills',
    sessionTitle: ''
  };

  function safeGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function safeSet(key, val) {
    try { localStorage.setItem(key, val); } catch {}
  }
  function safeRemove(key) {
    try { localStorage.removeItem(key); } catch {}
  }

  function loadPrefs() {
    const raw = safeGet(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_PREFS };
      const settleMs = [300, 400, 600, 900].includes(Number(parsed.settleMs)) ? Number(parsed.settleMs) : 400;
      const sensitivity = ['low', 'std', 'high'].includes(parsed.sensitivity) ? parsed.sensitivity : 'std';
      const sharpFloor = Math.max(4, Math.min(80, Number(parsed.sharpFloor) || 14));
      const demoScene = ['bills', 'receipts', 'parcels'].includes(parsed.demoScene) ? parsed.demoScene : 'bills';
      return {
        schemaVersion: 1,
        settleMs,
        sensitivity,
        sharpFloor,
        soundOn: parsed.soundOn !== false,
        dupGuard: parsed.dupGuard !== false,
        demoScene,
        sessionTitle: typeof parsed.sessionTitle === 'string' ? parsed.sessionTitle.slice(0, 48) : ''
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  let prefs = loadPrefs();
  function savePrefs() {
    safeSet(PREFS_KEY, JSON.stringify({ ...prefs, schemaVersion: 1 }));
  }

  // Global error escape hatch (prevents silent white screens)
  function showErrorBanner(err) {
    const banner = el('errorBanner');
    if (banner) banner.hidden = false;
    console.error('HandsfreeLog error:', err);
  }
  window.addEventListener('error', e => showErrorBanner(e.error || e.message));
  window.addEventListener('unhandledrejection', e => showErrorBanner(e.reason));

  // Language setup (languages.md priority order)
  const languageSelect = el('language');
  let langChoice = matchLanguage(new URLSearchParams(location.search).get('lang'));
  if (!langChoice) langChoice = matchLanguage(safeGet(LANG_KEY));

  languageSelect.add(new Option('', 'auto'));
  for (const [code, pack] of Object.entries(messages)) {
    languageSelect.add(new Option(pack.name, code));
  }

  function currentLang() {
    return langChoice || detectLanguage(navigator.languages, navigator.language);
  }

  function tr(key, vars) {
    const lang = currentLang();
    let text = (messages[lang] && messages[lang][key]) ?? messages.en[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replaceAll('{' + k + '}', String(v));
      }
    }
    return text;
  }

  // Safe DOM formatter supporting **bold** highlights without innerHTML
  function setRichText(node, text) {
    node.replaceChildren();
    const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
    for (const part of parts) {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        const strong = document.createElement('strong');
        strong.textContent = part.slice(2, -2);
        node.appendChild(strong);
      } else if (part) {
        node.appendChild(document.createTextNode(part));
      }
    }
  }

  // Core runtime state
  const viewportWrap = el('viewportWrap');
  const stageCanvas = el('stageCanvas');
  const stageCtx = stageCanvas.getContext('2d', { willReadFrequently: true });
  const cameraVideo = el('cameraVideo');
  const emptyStateEl = el('emptyState');
  const settleStrip = document.querySelector('.settle-strip');
  const settleStripFill = el('settleStripFill');
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = SAMPLE_W;
  sampleCanvas.height = SAMPLE_H;
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  const captureCanvas = document.createElement('canvas');
  const captureCtx = captureCanvas.getContext('2d');
  const MAX_PREVIEW_EDGE = 960;
  const MAX_CAPTURE_EDGE = 2048;

  const demo = DemoScene.createDemoController(stageCanvas);
  demo.setScene(prefs.demoScene);

  const engine = HandsfreeEngine.createStateMachine({
    settleMs: prefs.settleMs,
    sensitivity: prefs.sensitivity,
    sharpFloor: prefs.sharpFloor,
    dupGuard: prefs.dupGuard
  });
  const audio = HandsfreeEngine.createAudioCues();
  audio.setEnabled(prefs.soundOn);

  let mode = 'demo'; // 'demo' | 'camera'
  let cameraStream = null;
  let running = false;
  let prevLuma = null;
  let currLuma = null;
  let latestSharpness = 0;
  let latestMotion = 0;
  let latestSig = null;
  let captures = [];
  let nextNum = 1;
  let sessionStartedAt = 0;
  let undoBuffer = null; // { type: 'clear'|'delete', items, index }
  let clearArmedUntil = 0;
  let clearResetTimer = null;
  let pillOverride = null; // { key, cls, until }
  let blurAlertUntil = 0;
  let toastTimer = null;
  let previewIdx = -1;
  let wakeLock = null;
  let lastElapsedText = '';
  let shareMode = 'none'; // 'native' | 'copy' | 'none'

  window.isAppIdle = () => !running && captures.length === 0;

  // Wake Lock (never uses silent audio!)
  async function requestWakeLock() {
    if (!running || !('wakeLock' in navigator)) return;
    try {
      if (!wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch {}
  }

  function releaseWakeLock() {
    if (wakeLock) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }
  }

  function toast(msg, durationMs) {
    const node = el('toast');
    node.textContent = msg;
    node.hidden = false;
    if (typeof node.showPopover === 'function') {
      try { node.showPopover(); } catch {}
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (typeof node.hidePopover === 'function') {
        try { node.hidePopover(); } catch {}
      }
      node.hidden = true;
    }, durationMs || 1900);
  }

  function resetClearConfirm() {
    clearArmedUntil = 0;
    clearTimeout(clearResetTimer);
    clearResetTimer = null;
    const btn = el('clearBtn');
    btn.classList.remove('confirming');
    btn.textContent = tr('clear');
  }

  function updateShareButtonUi() {
    const btn = el('shareSheet');
    const bar = document.querySelector('.export-bar');
    if (shareMode === 'native') {
      btn.hidden = false;
      btn.textContent = tr('shareBtn');
      bar.classList.add('has-share');
    } else if (shareMode === 'copy') {
      btn.hidden = false;
      btn.textContent = tr('copySheetBtn');
      bar.classList.add('has-share');
    } else {
      btn.hidden = true;
      bar.classList.remove('has-share');
    }
  }

  function updateCountUi() {
    const n = captures.length;
    el('captureBadge').textContent = '#' + String(n).padStart(2, '0');
    el('countLabel').textContent = n === 0 ? tr('itemsZero') : n === 1 ? tr('itemsOne') : tr('itemsMany', { n });
    const empty = n === 0;
    el('exportSheet').disabled = empty;
    el('exportZip').disabled = empty;
    el('shareSheet').disabled = empty;
    el('clearBtn').disabled = empty;
    el('undoBtn').hidden = !undoBuffer;
  }

  function updateCameraHint(key) {
    const hint = el('cameraHint');
    if (!key) {
      hint.hidden = true;
      hint.textContent = '';
    } else {
      hint.textContent = tr(key);
      hint.hidden = false;
    }
  }

  function updateModeUi() {
    const isCam = mode === 'camera';
    el('sourceBadge').textContent = tr(isCam ? 'modeCamera' : 'modeDemo');
    el('sourceToggle').textContent = tr(isCam ? 'useDemo' : 'useCamera');
    el('demoBar').hidden = isCam;
    for (const btn of document.querySelectorAll('.scene-chip')) {
      btn.classList.toggle('active', btn.dataset.scene === prefs.demoScene);
    }
  }

  function updateRunUi() {
    const btn = el('toggleRun');
    btn.classList.toggle('running', running);
    btn.setAttribute('aria-pressed', String(running));
    el('toggleRunLabel').textContent = tr(running ? 'stopAuto' : 'startAuto');
  }

  function updateSoundUi() {
    const btn = el('soundToggle');
    btn.setAttribute('aria-pressed', String(prefs.soundOn));
    btn.textContent = tr(prefs.soundOn ? 'soundOn' : 'soundOff');
  }

  function updateThresholdMarks() {
    const th = engine.getThresholds();
    el('motionMark').style.left = Math.min(96, Math.max(4, th.enter * 2.5)) + '%';
    el('sharpMark').style.left = Math.min(96, Math.max(4, (prefs.sharpFloor / 120) * 100)) + '%';
    el('settleVal').textContent = (prefs.settleMs / 1000).toFixed(1) + 's';
  }

  function syncPrefsForm() {
    el('prefSettle').value = String(prefs.settleMs);
    el('prefSens').value = prefs.sensitivity;
    el('prefSharp').value = String(prefs.sharpFloor);
    el('prefSharpOut').textContent = String(prefs.sharpFloor);
    el('prefDupGuard').checked = prefs.dupGuard;
    el('sessionTitle').value = prefs.sessionTitle;
    updateThresholdMarks();
  }

  function translate() {
    const code = currentLang();
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = tr('appTitle');
    languageSelect.options[0].textContent = tr('auto');
    languageSelect.value = langChoice || 'auto';
    for (const id of ['language', 'help', 'close', 'previewClose']) {
      const node = el(id);
      if (node) node.setAttribute('aria-label', id === 'previewClose' ? tr('close') : tr(id));
    }
    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (key.startsWith('guideStep') || key === 'guideAudioNote') {
        setRichText(node, tr(key));
      } else {
        node.textContent = tr(key);
      }
    }
    el('sessionTitle').placeholder = tr('sessionPlaceholder');
    el('previewNote').placeholder = tr('notePlaceholder');
    el('version').textContent = RELEASE;
    // Preserve dynamic button labels
    resetClearConfirm();
    updateModeUi();
    updateRunUi();
    updateSoundUi();
    updateShareButtonUi();
    updateCountUi();
    renderGallery();
  }

  languageSelect.onchange = () => {
    langChoice = matchLanguage(languageSelect.value);
    if (langChoice) safeSet(LANG_KEY, langChoice);
    else safeRemove(LANG_KEY);
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };
  window.addEventListener('languagechange', () => { if (!langChoice) translate(); });

  function renderGallery() {
    const list = el('captureList');
    list.replaceChildren();
    if (captures.length === 0) {
      emptyStateEl.hidden = false;
      list.appendChild(emptyStateEl);
      return;
    }
    emptyStateEl.hidden = true;
    // Newest first for quick visual confirmation while working
    for (let i = captures.length - 1; i >= 0; i--) {
      const cap = captures[i];
      const card = document.createElement('article');
      card.className = 'shot-card';
      card.dataset.capId = cap.id;
      card.setAttribute('role', 'listitem');

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shot-thumb-btn';
      btn.setAttribute('aria-label', '#' + String(cap.num).padStart(2, '0') + ' ' + HandoverExport.formatTime(cap.date));
      const img = document.createElement('img');
      img.setAttribute('src', cap.dataUrl);
      img.alt = '#' + String(cap.num).padStart(2, '0');
      const badge = document.createElement('span');
      badge.className = 'shot-num';
      badge.textContent = '#' + String(cap.num).padStart(2, '0');
      btn.append(img, badge);
      btn.onclick = () => openPreview(i);

      const meta = document.createElement('div');
      meta.className = 'shot-meta';
      const top = document.createElement('div');
      top.className = 'shot-meta-top';
      const tm = document.createElement('span');
      tm.textContent = HandoverExport.formatTime(cap.date);
      const sp = document.createElement('span');
      sp.className = 'shot-sharp';
      sp.textContent = String(Math.round(cap.sharpness));
      top.append(tm, sp);
      meta.appendChild(top);
      if (cap.note) {
        const nt = document.createElement('div');
        nt.className = 'shot-note';
        nt.textContent = cap.note;
        meta.appendChild(nt);
      }

      card.append(btn, meta);
      list.appendChild(card);
    }
  }

  function updateCardNote(cap) {
    const list = el('captureList');
    const card = list.querySelector('[data-cap-id="' + cap.id + '"]');
    if (!card) return;
    const meta = card.querySelector('.shot-meta');
    if (!meta) return;
    let nt = meta.querySelector('.shot-note');
    if (cap.note) {
      if (!nt) {
        nt = document.createElement('div');
        nt.className = 'shot-note';
        meta.appendChild(nt);
      }
      nt.textContent = cap.note;
    } else if (nt) {
      nt.remove();
    }
  }

  function flashShutter() {
    const f = el('shutterFlash');
    f.classList.add('flash');
    requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('flash')));
  }

  function syncCameraCanvasSize(vw, vh) {
    const scale = Math.min(1, MAX_PREVIEW_EDGE / Math.max(vw, vh));
    const pw = Math.max(160, Math.round(vw * scale));
    const ph = Math.max(120, Math.round(vh * scale));
    if (stageCanvas.width !== pw || stageCanvas.height !== ph) {
      stageCanvas.width = pw;
      stageCanvas.height = ph;
    }
    const ratioStr = vw + ' / ' + vh;
    if (viewportWrap.style.aspectRatio !== ratioStr) {
      viewportWrap.style.aspectRatio = ratioStr;
    }
  }

  function captureFrame(isManual) {
    let dataUrl;
    if (mode === 'camera' && cameraStream && cameraVideo.readyState >= 2 && cameraVideo.videoWidth > 0) {
      const vw = cameraVideo.videoWidth;
      const vh = cameraVideo.videoHeight;
      const scale = Math.min(1, MAX_CAPTURE_EDGE / Math.max(vw, vh));
      const cw = Math.round(vw * scale);
      const ch = Math.round(vh * scale);
      if (captureCanvas.width !== cw || captureCanvas.height !== ch) {
        captureCanvas.width = cw;
        captureCanvas.height = ch;
      }
      captureCtx.drawImage(cameraVideo, 0, 0, cw, ch);
      dataUrl = captureCanvas.toDataURL('image/jpeg', 0.92);
    } else {
      dataUrl = stageCanvas.toDataURL('image/jpeg', 0.88);
    }
    const now = new Date();
    if (captures.length === 0) sessionStartedAt = now.getTime();
    const item = {
      id: now.getTime() + '-' + nextNum,
      num: nextNum++,
      date: now,
      sharpness: latestSharpness,
      source: mode,
      note: '',
      dataUrl
    };
    captures.push(item);
    undoBuffer = null;
    resetClearConfirm();
    if (isManual) engine.registerManualCapture(latestSig);
    flashShutter();
    audio.capture(item.num);
    pillOverride = { key: 'stateCaptured', cls: 'state-capture', until: performance.now() + 900 };
    updateCountUi();
    renderGallery();
    toast(tr('toastCaptured', { n: String(item.num).padStart(2, '0') }), 1400);
  }

  function setStatePill(key, cls) {
    const pill = el('statePill');
    const lbl = el('stateLabel');
    if (pill.dataset.cls !== cls) {
      pill.className = 'state-pill ' + cls;
      pill.dataset.cls = cls;
    }
    const text = tr(key);
    if (lbl.textContent !== text) lbl.textContent = text;
  }

  // Main real-time render & computer-vision loop
  function tick(now) {
    if (mode === 'camera' && cameraStream && cameraVideo.readyState >= 2) {
      const vw = cameraVideo.videoWidth;
      const vh = cameraVideo.videoHeight;
      if (vw && vh) {
        syncCameraCanvasSize(vw, vh);
        stageCtx.drawImage(cameraVideo, 0, 0, stageCanvas.width, stageCanvas.height);
      }
    } else {
      demo.render(now);
    }

    // Downsample to 160x120 grayscale luma for fast MAD + Laplacian sharpness
    sampleCtx.drawImage(stageCanvas, 0, 0, SAMPLE_W, SAMPLE_H);
    const rgba = sampleCtx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;
    currLuma = HandsfreeEngine.rgbaToLuma(rgba, SAMPLE_W, SAMPLE_H, currLuma);
    latestMotion = HandsfreeEngine.computeMotionEnergy(currLuma, prevLuma, SAMPLE_W, SAMPLE_H);
    latestSharpness = HandsfreeEngine.computeLaplacianSharpness(currLuma, SAMPLE_W, SAMPLE_H);
    latestSig = HandsfreeEngine.buildSignature(currLuma, SAMPLE_W, SAMPLE_H);

    // Swap ping-pong buffers without GC churn
    if (!prevLuma) prevLuma = new Float32Array(currLuma);
    else prevLuma.set(currLuma);

    // Run deterministic state machine
    const res = engine.step({ now, motion: latestMotion, sharpness: latestSharpness, sig: latestSig });
    if (res.event === 'handIn') {
      audio.handIn();
    } else if (res.event === 'capture') {
      captureFrame(false);
    } else if (res.event === 'blurReject') {
      audio.blurReject();
      blurAlertUntil = now + 1800;
      pillOverride = { key: 'stateBlur', cls: 'state-blur', until: now + 1300 };
    } else if (res.event === 'blurPersist') {
      audio.blurReject();
    } else if (res.event === 'duplicateSkip') {
      pillOverride = { key: 'stateDuplicate', cls: 'state-idle', until: now + 1100 };
    }

    // Diagnostic telemetry inside Help dialog + lightweight viewfinder indicators on stage
    el('motionVal').textContent = latestMotion.toFixed(1);
    el('motionBar').style.width = Math.min(100, latestMotion * 2.5) + '%';
    el('sharpVal').textContent = String(Math.round(latestSharpness));
    const sharpPct = Math.min(100, (latestSharpness / 120) * 100);
    el('sharpBar').style.width = sharpPct + '%';
    const isBlurry = latestSharpness < prefs.sharpFloor;
    el('sharpBar').classList.toggle('low', isBlurry);
    const progressPct = Math.round(res.progress * 100) + '%';
    el('settleBar').style.width = progressPct;

    // Minimal viewfinder reticle & bottom 4px settle bar
    const focusState = !running ? 'idle' : isBlurry ? 'blur' : 'ok';
    if (viewportWrap.dataset.focus !== focusState) viewportWrap.dataset.focus = focusState;
    const showSettleStrip = res.state === 'settling' && res.progress > 0;
    settleStrip.classList.toggle('active', showSettleStrip);
    settleStripFill.style.width = showSettleStrip ? progressPct : '0%';

    const blurAlertEl = el('blurAlert');
    if (res.state === 'blurHold') {
      blurAlertEl.textContent = tr('blurPersistAlert');
      blurAlertEl.hidden = false;
    } else if (now < blurAlertUntil) {
      blurAlertEl.textContent = tr('blurRejected');
      blurAlertEl.hidden = false;
    } else {
      blurAlertEl.hidden = true;
    }

    if (pillOverride && now < pillOverride.until) {
      setStatePill(pillOverride.key, pillOverride.cls);
    } else {
      pillOverride = null;
      const map = {
        idle: ['stateIdle', 'state-idle'],
        armed: ['stateArmed', 'state-armed'],
        hand: ['stateHand', 'state-hand'],
        settling: ['stateSettling', 'state-settle'],
        blurHold: ['stateBlurHold', 'state-blur'],
        cooldown: ['stateCaptured', 'state-capture']
      };
      const pair = map[res.state] || map.idle;
      setStatePill(pair[0], pair[1]);
    }

    // Session elapsed timer
    if (captures.length > 0 && sessionStartedAt) {
      const secs = Math.floor((Date.now() - sessionStartedAt) / 1000);
      const text = String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
      if (text !== lastElapsedText) {
        el('elapsedLabel').textContent = text;
        lastElapsedText = text;
      }
    } else if (lastElapsedText !== '00:00') {
      el('elapsedLabel').textContent = '00:00';
      lastElapsedText = '00:00';
    }

    requestAnimationFrame(tick);
  }

  // Camera lifecycle
  function stopCamera() {
    if (cameraStream) {
      for (const track of cameraStream.getTracks()) track.stop();
      cameraStream = null;
    }
    cameraVideo.srcObject = null;
    cameraVideo.hidden = true;
    mode = 'demo';
    prevLuma = null;
    viewportWrap.classList.remove('is-camera');
    viewportWrap.style.aspectRatio = '';
    stageCanvas.width = 960;
    stageCanvas.height = 600;
    updateModeUi();
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      updateCameraHint('cameraHintHttps');
      return;
    }
    updateCameraHint('cameraOpening');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false
      });
      cameraStream = stream;
      cameraVideo.srcObject = stream;
      await cameraVideo.play().catch(() => {});
      mode = 'camera';
      prevLuma = null;
      viewportWrap.classList.add('is-camera');
      updateCameraHint('');
      updateModeUi();
    } catch {
      updateCameraHint('cameraHintDenied');
      mode = 'demo';
      viewportWrap.classList.remove('is-camera');
      viewportWrap.style.aspectRatio = '';
      updateModeUi();
    }
  }

  // Controls
  el('toggleRun').onclick = () => {
    audio.unlock();
    running = !running;
    if (running) {
      engine.arm(performance.now());
      requestWakeLock();
    } else {
      engine.disarm();
      releaseWakeLock();
    }
    updateRunUi();
  };

  el('manualSnap').onclick = () => {
    audio.unlock();
    captureFrame(true);
  };

  el('sourceToggle').onclick = () => {
    if (mode === 'camera') {
      stopCamera();
      updateCameraHint('');
    } else {
      startCamera();
    }
  };

  el('soundToggle').onclick = () => {
    prefs.soundOn = !prefs.soundOn;
    audio.setEnabled(prefs.soundOn);
    if (prefs.soundOn) audio.handIn();
    savePrefs();
    updateSoundUi();
  };

  el('demoFlip').onclick = () => {
    audio.unlock();
    if (!running) {
      // Auto-arm on first demo flip so users immediately feel the magic
      running = true;
      engine.arm(performance.now());
      updateRunUi();
      requestWakeLock();
    }
    demo.triggerFlip(performance.now());
  };

  el('demoBlur').onclick = () => {
    audio.unlock();
    if (!running) {
      running = true;
      engine.arm(performance.now());
      updateRunUi();
      requestWakeLock();
    }
    demo.triggerBlur(performance.now());
    // Also nudge motion slightly via flip animation start if static, so hand->settling->blur fires cleanly
    setTimeout(() => demo.triggerFlip(performance.now()), 80);
  };

  for (const btn of document.querySelectorAll('.scene-chip')) {
    btn.onclick = () => {
      prefs.demoScene = btn.dataset.scene;
      demo.setScene(prefs.demoScene);
      savePrefs();
      updateModeUi();
    };
  }

  // Interactive virtual hand dragging directly on the Demo Desk canvas
  let draggingHand = false;
  function updatePointer(ev) {
    if (mode !== 'demo') return;
    const rect = stageCanvas.getBoundingClientRect();
    const nx = (ev.clientX - rect.left) / rect.width;
    const ny = (ev.clientY - rect.top) / rect.height;
    demo.setPointerHand(nx, ny, true);
  }
  stageCanvas.addEventListener('pointerdown', ev => {
    if (mode !== 'demo') return;
    audio.unlock();
    draggingHand = true;
    stageCanvas.setPointerCapture?.(ev.pointerId);
    updatePointer(ev);
  });
  stageCanvas.addEventListener('pointermove', ev => {
    if (!draggingHand || mode !== 'demo') return;
    updatePointer(ev);
  });
  function releasePointer() {
    if (!draggingHand) return;
    draggingHand = false;
    demo.setPointerHand(0, 0, false);
  }
  stageCanvas.addEventListener('pointerup', releasePointer);
  stageCanvas.addEventListener('pointercancel', releasePointer);

  // Clear (in-place two-tap confirm + Undo, R099) & Undo
  el('clearBtn').onclick = () => {
    if (captures.length === 0) return;
    const now = performance.now();
    if (now > clearArmedUntil) {
      clearArmedUntil = now + 3500;
      const btn = el('clearBtn');
      btn.classList.add('confirming');
      btn.textContent = tr('confirmClearBtn');
      clearTimeout(clearResetTimer);
      clearResetTimer = setTimeout(resetClearConfirm, 3550);
      toast(tr('confirmClearAgain', { n: captures.length }), 2800);
      return;
    }
    resetClearConfirm();
    undoBuffer = { type: 'clear', items: captures.slice(), prevNextNum: nextNum, prevStart: sessionStartedAt };
    const n = captures.length;
    captures = [];
    nextNum = 1;
    sessionStartedAt = 0;
    engine.resetCaptures();
    updateCountUi();
    renderGallery();
    toast(tr('toastCleared', { n }), 2600);
  };

  el('undoBtn').onclick = () => {
    if (!undoBuffer) return;
    resetClearConfirm();
    if (undoBuffer.type === 'clear') {
      captures = undoBuffer.items;
      nextNum = undoBuffer.prevNextNum;
      sessionStartedAt = undoBuffer.prevStart;
    } else if (undoBuffer.type === 'delete') {
      captures.splice(undoBuffer.index, 0, undoBuffer.item);
    }
    undoBuffer = null;
    updateCountUi();
    renderGallery();
    toast(tr('toastUndone'), 1500);
  };

  el('sessionTitle').oninput = () => {
    prefs.sessionTitle = el('sessionTitle').value.slice(0, 48);
    savePrefs();
  };

  // Export handlers
  function getExportMeta() {
    return {
      captures,
      title: prefs.sessionTitle.trim() || tr('sheetTitleDefault'),
      footerText: tr('sheetFooter'),
      sharpLabel: tr('sharpShort')
    };
  }

  // Detect native file sharing or desktop clipboard image copy capability
  try {
    if (navigator.canShare && typeof File === 'function') {
      const testFile = new File([new Uint8Array([1])], 't.png', { type: 'image/png' });
      if (navigator.canShare({ files: [testFile] })) {
        shareMode = 'native';
      }
    }
    if (shareMode === 'none' && navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof ClipboardItem === 'function') {
      shareMode = 'copy';
    }
  } catch {}
  updateShareButtonUi();

  el('exportSheet').onclick = async () => {
    if (captures.length === 0) return;
    const btn = el('exportSheet');
    btn.disabled = true;
    try {
      const { blob, filename } = await HandoverExport.exportContactSheetPng(getExportMeta());
      HandoverExport.triggerBlobDownload(blob, filename);
      toast(tr('toastExportedSheet'));
    } catch (err) {
      showErrorBanner(err);
    } finally {
      updateCountUi();
    }
  };

  el('exportZip').onclick = async () => {
    if (captures.length === 0) return;
    const btn = el('exportZip');
    btn.disabled = true;
    try {
      const { blob, filename } = await HandoverExport.exportZipArchive(getExportMeta());
      HandoverExport.triggerBlobDownload(blob, filename);
      toast(tr('toastExportedZip', { n: captures.length }));
    } catch (err) {
      showErrorBanner(err);
    } finally {
      updateCountUi();
    }
  };

  el('shareSheet').onclick = async () => {
    if (captures.length === 0) return;
    const btn = el('shareSheet');
    btn.disabled = true;
    try {
      const { blob, filename } = await HandoverExport.exportContactSheetPng(getExportMeta());
      if (shareMode === 'native') {
        const file = new File([blob], filename, { type: 'image/png' });
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({ title: getExportMeta().title, files: [file] });
          return;
        }
      }
      if (navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof ClipboardItem === 'function') {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          toast(tr('toastSheetCopied'));
          return;
        } catch {}
      }
      HandoverExport.triggerBlobDownload(blob, filename);
      toast(shareMode === 'copy' ? tr('toastCopyFailed') : tr('toastExportedSheet'));
    } catch (err) {
      if (err?.name !== 'AbortError') toast(tr('toastShareFailed'));
    } finally {
      updateCountUi();
    }
  };

  // Lightbox preview dialog
  const previewDialog = el('previewDialog');
  function openPreview(index) {
    if (index < 0 || index >= captures.length) return;
    previewIdx = index;
    const cap = captures[index];
    el('previewHeading').textContent = '#' + String(cap.num).padStart(2, '0');
    el('previewImg').setAttribute('src', cap.dataUrl);
    el('previewTime').textContent = HandoverExport.formatStamp(cap.date);
    el('previewSharp').textContent = tr('sharpShort') + ' ' + Math.round(cap.sharpness);
    el('previewNote').value = cap.note || '';
    el('previewPrev').disabled = index <= 0;
    el('previewNext').disabled = index >= captures.length - 1;
    if (!previewDialog.open) previewDialog.showModal();
  }

  el('previewNote').oninput = () => {
    if (previewIdx >= 0 && captures[previewIdx]) {
      captures[previewIdx].note = el('previewNote').value.slice(0, 80);
      updateCardNote(captures[previewIdx]);
    }
  };
  el('previewPrev').onclick = () => openPreview(previewIdx - 1);
  el('previewNext').onclick = () => openPreview(previewIdx + 1);
  el('previewDelete').onclick = () => {
    if (previewIdx < 0 || !captures[previewIdx]) return;
    const [removed] = captures.splice(previewIdx, 1);
    undoBuffer = { type: 'delete', item: removed, index: previewIdx };
    previewDialog.close();
    previewIdx = -1;
    updateCountUi();
    renderGallery();
    toast(tr('toastDeleted', { n: String(removed.num).padStart(2, '0') }), 2400);
  };

  // Help & Preferences dialog
  const helpDialog = el('helpDialog');
  el('help').onclick = () => helpDialog.showModal();

  el('shareApp').onclick = async () => {
    const shareUrl = location.protocol === 'file:' ? 'https://peterkuo.github.io/handsfree-log/' : location.origin + location.pathname;
    if (navigator.share) {
      try {
        await navigator.share({ title: tr('appTitle'), url: shareUrl });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast(tr('toastCopied'));
    } catch {
      toast(shareUrl, 3200);
    }
  };

  el('prefSettle').onchange = () => {
    prefs.settleMs = Number(el('prefSettle').value);
    engine.setOptions({ settleMs: prefs.settleMs });
    savePrefs();
    updateThresholdMarks();
  };
  el('prefSens').onchange = () => {
    prefs.sensitivity = el('prefSens').value;
    engine.setOptions({ sensitivity: prefs.sensitivity });
    savePrefs();
    updateThresholdMarks();
  };
  el('prefSharp').oninput = () => {
    prefs.sharpFloor = Number(el('prefSharp').value);
    el('prefSharpOut').textContent = String(prefs.sharpFloor);
    engine.setOptions({ sharpFloor: prefs.sharpFloor });
    savePrefs();
    updateThresholdMarks();
  };
  el('prefDupGuard').onchange = () => {
    prefs.dupGuard = el('prefDupGuard').checked;
    engine.setOptions({ dupGuard: prefs.dupGuard });
    savePrefs();
  };
  el('testToneBtn').onclick = () => {
    audio.setEnabled(true);
    audio.testSequence();
    if (!prefs.soundOn) setTimeout(() => audio.setEnabled(false), 1200);
  };

  function resetAllPrefs() {
    prefs = { ...DEFAULT_PREFS };
    safeRemove(PREFS_KEY);
    engine.setOptions({
      settleMs: prefs.settleMs,
      sensitivity: prefs.sensitivity,
      sharpFloor: prefs.sharpFloor,
      dupGuard: prefs.dupGuard
    });
    audio.setEnabled(prefs.soundOn);
    demo.setScene(prefs.demoScene);
    syncPrefsForm();
    updateSoundUi();
    updateModeUi();
    toast(tr('toastPrefsReset'));
  }
  el('resetPrefsBtn').onclick = resetAllPrefs;

  el('errorReload').onclick = () => history.go(0);
  el('errorReset').onclick = () => {
    resetAllPrefs();
    safeRemove(LANG_KEY);
    el('errorBanner').hidden = true;
  };

  // Keyboard shortcuts
  document.addEventListener('keydown', ev => {
    if (ev.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ev.target.tagName)) return;
    if (ev.key === '?') {
      ev.preventDefault();
      if (!helpDialog.open) helpDialog.showModal();
    } else if (ev.code === 'Space' && mode === 'demo' && !helpDialog.open && !previewDialog.open) {
      ev.preventDefault();
      el('demoFlip').click();
    }
  });

  // Visibility & unsaved guard
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') releaseWakeLock();
    else if (running) requestWakeLock();
  });
  window.addEventListener('beforeunload', ev => {
    if (captures.length > 0) {
      ev.preventDefault();
      ev.returnValue = tr('unsavedLeave');
    }
  });

  // Boot
  syncPrefsForm();
  translate();
  updateCameraHint('');
  demo.render(performance.now());
  requestAnimationFrame(tick);
})();
