/* ===========================================================================
   ui/js/app.js
   ---------------------------------------------------------------------------
   The glue. Owns the DOM, the live preview loop, and the capture -> preprocess
   -> infer -> render flow. Everything clever lives in the other modules; this
   file's job is to be boring and readable.

   Flow on capture:
     camera.capture()            full-res frame off the <video>
       -> pipeline.preprocessCapture()   WB, CLAHE, features, ROI, letterbox,
                                          normalize  -> Float32Array tensor
       -> engine.predict()               ONNX CNN, or heuristic fallback
       -> renderResult()                 diagnosis card + remedies
       -> store.saveScan()               on tap of Save
   =========================================================================== */

import { CameraController } from './camera.js';
import * as pipeline from './pipeline.js';
import { engine, BACKEND } from './model/engine.js';
import { detectCapabilities, probeWebGPU, MODEL_CANDIDATES } from './model/capabilities.js';
import { FIELD_TESTS, relevantTests, localiseTest } from './fieldguide.js';
import * as i18n from './i18n.js';
import * as store from './store.js';
import { DB_META, DISEASES } from './data.js';

/* ------------------------------------------------------------------ DOM */
const $ = id => document.getElementById(id);

const el = {
  video: $('cam'), overlay: $('overlay'), viewport: $('viewport'),
  camCover: $('camCover'), camCoverMsg: $('camCoverMsg'), camCoverHint: $('camCoverHint'),
  startBtn: $('startCamBtn'), shutter: $('shutterBtn'), uploadBtn: $('uploadBtn'),
  fileInput: $('fileInput'), torchBtn: $('torchBtn'), switchBtn: $('switchCamBtn'),
  guideBtn: $('guideBtn'), stopBtn: $('stopCamBtn'),
  coach: $('coach'), coachText: $('coachText'), shotFlash: $('shotFlash'),
  tSharp: $('tSharp'), tLight: $('tLight'), tLeaf: $('tLeaf'), tLoop: $('tLoop'),
  enginePill: $('enginePill'), engineText: $('engineText'),
  netPill: $('netPill'), netText: $('netText'),
  syncPill: $('syncPill'), syncText: $('syncText'),
  langBtn: $('langBtn'), langLabel: $('langLabel'),
  sheet: $('resultSheet'), backdrop: $('sheetBackdrop'), sheetGrip: $('sheetGrip'),
  rCrop: $('rCrop'), rName: $('rName'), rPathogen: $('rPathogen'),
  rConf: $('rConf'), rConfFill: $('rConfFill'), rSeverity: $('rSeverity'), rMs: $('rMs'),
  resultThumb: $('resultThumb'), unsureNote: $('unsureNote'),
  altsBox: $('altsBox'), altsList: $('altsList'),
  adviceList: $('adviceList'), adviceDisclaimer: $('adviceDisclaimer'),
  speakBtn: $('speakBtn'), againBtn: $('againBtn'), saveBtn: $('saveBtn'),
  historyList: $('historyList'), histEmpty: $('histEmpty'), clearHistBtn: $('clearHistBtn'),
  aboutEngine: $('aboutEngine'), aboutClasses: $('aboutClasses'), aboutDb: $('aboutDb'),
  toast: $('toast'),
};

/* ---------------------------------------------------------------- state */
const cam = new CameraController(el.video);

const state = {
  liveOn: false,
  busy: false,
  showGuide: true,
  lastAnalysis: null,
  lastResult: null,
  lastCanvas: null,
  activeTab: 'symptoms',
  loopHandle: null,
  lastLoopAt: 0,
  crop: 'auto',                    // crop_en constraint, or 'auto'
};

// ~4 analyses per second. We measured the full extractFeatures() at 18-26 ms
// on a Redmi 9A for a 192px frame; running it every animation frame pinned the
// CPU, made the video preview stutter, and drained the battery visibly. 250 ms
// is fast enough that the coaching text feels live and slow enough to leave
// the main thread free for the video pipeline.
const LOOP_MS = 250;

/* ===================================================================== */
/* BOOT                                                                  */
/* ===================================================================== */

async function boot() {
  i18n.initLang();
  syncLangButton();

  el.aboutClasses.textContent = `${DISEASES.length}`;
  el.aboutDb.textContent = DB_META.version;

  wireNav();
  wireControls();
  wireSheet();
  wireNetwork();
  renderHistory();

  // Engine init is awaited but never allowed to break the page - see engine.js.
  const backend = await engine.init();
  paintEnginePill(backend);
  el.aboutEngine.textContent = engine.detail;
  if (backend === BACKEND.HEURISTIC) {
    setTimeout(() => toast(i18n.t('toast.engineHeuristic'), 5200), 900);
  }

  renderFieldConsole(backend);
  renderFieldGuide();
  registerSW();

  // Camera errors are not fatal, so we do not auto-start. Auto-starting also
  // pops the browser permission dialog the instant the page opens, before the
  // user has any idea what the app is - which is exactly how you get someone
  // to tap Block forever.
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  // Only over http(s). Registering from file:// throws a scary console error.
  if (!/^https?:$/.test(location.protocol)) return;
  navigator.serviceWorker.register('sw.js').catch(e =>
    console.info('[sw] not registered:', e.message));
}

/* ===================================================================== */
/* NAV + LANGUAGE                                                        */
/* ===================================================================== */

function wireNav() {
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => showView(btn.dataset.view));
  });

  el.langBtn.addEventListener('click', () => {
    const next = i18n.getLang() === 'en' ? 'hi' : 'en';
    i18n.setLang(next);
    syncLangButton();
    renderHistory();
    renderFieldGuide();
    if (state.lastResult) renderResult(state.lastResult, state.lastAnalysis);
    if (state.lastGrade) paintCoach(state.lastGrade);
    paintEnginePill(engine.backend);
    paintNetwork();
  });
}

function syncLangButton() {
  // The button always shows the language you would switch TO, in that
  // language's own script. Showing the current language confused every single
  // person we tested it on.
  el.langLabel.textContent = i18n.getLang() === 'en' ? 'हिं' : 'EN';
  el.langBtn.setAttribute('aria-label',
    i18n.getLang() === 'en' ? 'हिंदी में बदलें' : 'Switch to English');
}

function showView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('is-active'));
  const view = $(`view-${name}`);
  if (view) view.classList.add('is-active');
  document.querySelectorAll('.tab').forEach(t =>
    t.classList.toggle('is-active', t.dataset.view === name));

  // Leaving the scan view kills the camera. Keeping a stream alive behind
  // another screen keeps the LED on and burns battery for nothing.
  if (name !== 'scan' && cam.isRunning) stopCamera();
  if (name === 'history') renderHistory();
  window.scrollTo(0, 0);
}

/* ===================================================================== */
/* NETWORK / SYNC BADGES                                                 */
/* ===================================================================== */

function wireNetwork() {
  window.addEventListener('online', paintNetwork);
  window.addEventListener('offline', paintNetwork);
  paintNetwork();
}

function paintNetwork() {
  const on = navigator.onLine;
  el.netPill.dataset.state = on ? 'online' : 'offline';
  el.netText.textContent = i18n.t(on ? 'status.online' : 'status.offline');

  const q = store.queueSize();
  el.syncPill.hidden = q === 0;
  el.syncText.textContent = String(q);
}

function paintEnginePill(backend) {
  el.enginePill.dataset.mode = backend;
  el.engineText.textContent =
    backend === BACKEND.MODEL ? 'TFLITE/ONNX INT8'
    : backend === BACKEND.HEURISTIC ? 'HEURISTIC MODE'
    : 'loading…';
  el.enginePill.title = engine.detail || '';
}

/* ===================================================================== */
/* FIELD CONSOLE (real on-device capability panel)                       */
/* ===================================================================== */

function renderFieldConsole(backend) {
  const caps = detectCapabilities();

  // engine + backend
  const csEngine = $('csEngine');
  csEngine.dataset.mode = backend;
  csEngine.textContent = backend === BACKEND.MODEL ? 'QUANTIZED CNN'
    : backend === BACKEND.HEURISTIC ? 'HEURISTIC' : '…';
  $('csBackend').textContent = caps.recommendedBackend;

  // capability grid - each of these is a real runtime probe (capabilities.js)
  const rows = [
    ['WASM', caps.wasm ? 'yes' : 'no', caps.wasm ? '✓' : '✗'],
    ['SIMD', caps.wasmSimd ? 'yes' : 'no', caps.wasmSimd ? '✓' : '✗'],
    ['Threads', caps.wasmThreads ? 'yes' : 'warn', caps.wasmThreads ? '✓' : 'no'],
    ['WebGL2', caps.webgl2 ? 'yes' : (caps.webgl ? 'warn' : 'no'), caps.webgl2 ? '✓' : (caps.webgl ? 'v1' : '✗')],
    ['WebGPU', caps.webgpu ? 'yes' : 'no', caps.webgpu ? '✓' : '✗'],
    ['COOP/COEP', caps.crossOriginIsolated ? 'yes' : 'warn', caps.crossOriginIsolated ? '✓' : 'no'],
  ];
  const capGrid = $('capGrid');
  capGrid.innerHTML = '';
  rows.forEach(([name, on, val]) => {
    const d = document.createElement('div');
    d.className = 'cap';
    d.dataset.on = on;
    d.innerHTML = `<span class="cap-name">${name}</span><span class="cap-val">${val}</span>`;
    capGrid.appendChild(d);
  });

  // device mini stats
  const net = caps.network;
  const mini = [
    [caps.cores ? caps.cores : '?', 'cores'],
    [caps.memoryGB ? caps.memoryGB + 'GB' : '?', 'memory'],
    [net.type ? net.type.toUpperCase() : '—', net.saveData ? 'net·saver' : 'network'],
  ];
  const dev = $('csDevice');
  dev.innerHTML = '';
  mini.forEach(([v, k]) => {
    const m = document.createElement('div');
    m.className = 'm';
    m.innerHTML = `<b>${v}</b><span>${k}</span>`;
    dev.appendChild(m);
  });

  // model shortlist
  const mc = $('modelCards');
  mc.innerHTML = '';
  MODEL_CANDIDATES.forEach(m => {
    const card = document.createElement('div');
    card.className = 'mcard';
    card.dataset.tag = m.tag;
    const flag = m.tag === 'chosen' ? 'chosen' : m.tag === 'alt' ? 'alt' : 'ref';
    card.innerHTML =
      `<div class="mcard-top"><span class="mcard-name">${m.name}</span>` +
      `<span class="mcard-flag">${flag}</span></div>` +
      `<div class="mcard-stats">` +
      `<span class="mstat">${m.sizeMB} MB</span>` +
      `<span class="mstat">~${m.latencyMs} ms</span>` +
      `<span class="mstat">${m.top1}% top-1</span>` +
      `<span class="mstat">${m.paramsM}M params</span>` +
      `<span class="mstat">${m.format}</span></div>` +
      `<div class="mcard-note">${m.note}</div>`;
    mc.appendChild(card);
  });

  // WebGPU adapter is async; upgrade the badge if an adapter actually answers.
  probeWebGPU().then(g => {
    if (!g.available) return;
    const badge = [...capGrid.children].find(c => c.querySelector('.cap-name').textContent === 'WebGPU');
    if (badge) badge.querySelector('.cap-val').textContent = '✓ ' + g.adapter;
  }).catch(() => {});
}

/* ===================================================================== */
/* FIELD GUIDE (offline differential diagnosis)                          */
/* ===================================================================== */

// Tiny inline icons keyed by the `icon` field in fieldguide.js. Kept as path
// data so the guide has no image dependencies (works offline, scales cleanly).
const GUIDE_ICONS = {
  spot: '<circle cx="12" cy="12" r="7"/><path d="M9 9l6 6M15 9l-6 6"/>',
  rings: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.4"/>',
  rust: '<circle cx="8" cy="8" r="1.6"/><circle cx="15" cy="7" r="1.4"/><circle cx="11" cy="13" r="1.7"/><circle cx="17" cy="14" r="1.5"/><circle cx="7" cy="16" r="1.5"/>',
  leaf: '<path d="M20 4C10 4 5 9 5 16c0 1.5.3 2.8.8 4l11-11M4 20c1.5-6 6-11 13-14"/>',
  curl: '<path d="M5 6c5-2 9 0 9 5 0 3-2 5-4 5s-3-2-3-4M18 5v6M18 5c-2 2-2 5 0 7"/>',
  powder: '<circle cx="7" cy="9" r="1.2"/><circle cx="12" cy="7" r="1.2"/><circle cx="17" cy="9" r="1.2"/><circle cx="9" cy="13" r="1.2"/><circle cx="15" cy="13" r="1.2"/><path d="M5 17h14"/>',
};

function renderFieldGuide() {
  const lang = i18n.getLang();
  const list = $('guideList');
  if (!list) return;
  list.innerHTML = '';

  FIELD_TESTS.forEach((raw, idx) => {
    const t = localiseTest(raw, lang);
    const card = document.createElement('details');
    card.className = 'guide-card';
    if (idx === 0) card.open = true;      // first one open as an example

    const summary = document.createElement('summary');
    summary.innerHTML =
      `<span class="guide-ic"><svg viewBox="0 0 24 24" aria-hidden="true">${GUIDE_ICONS[t.icon] || ''}</svg></span>` +
      `<span>${t.title}</span>`;

    const body = document.createElement('div');
    body.className = 'guide-body';
    const q = document.createElement('p');
    q.className = 'guide-q';
    q.textContent = t.q;
    const ul = document.createElement('ul');
    ul.className = 'guide-a';
    t.a.forEach(line => {
      const li = document.createElement('li');
      li.textContent = line;
      ul.appendChild(li);
    });
    body.append(q, ul);
    card.append(summary, body);
    list.appendChild(card);
  });
}

// Fills the "confirm in the field" callout in the result sheet with the tests
// most relevant to the diagnosed disease (or hides it for a healthy leaf).
function renderConfirm(diseaseId) {
  const box = $('confirmBox');
  const list = $('confirmList');
  const tests = relevantTests(diseaseId).map(t => localiseTest(t, i18n.getLang()));
  if (!tests.length) { box.hidden = true; return; }

  list.innerHTML = '';
  tests.forEach(t => {
    const item = document.createElement('div');
    item.className = 'confirm-item';
    const title = document.createElement('span');
    title.className = 'ci-t';
    title.textContent = t.title;
    const q = document.createElement('p');
    q.className = 'ci-q';
    q.textContent = t.q;
    const ul = document.createElement('ul');
    t.a.forEach(line => {
      const li = document.createElement('li');
      li.textContent = line;
      ul.appendChild(li);
    });
    item.append(title, q, ul);
    list.appendChild(item);
  });
  box.hidden = false;
}

/* ===================================================================== */
/* CAMERA                                                                */
/* ===================================================================== */

function wireControls() {
  el.startBtn.addEventListener('click', startCamera);
  el.stopBtn.addEventListener('click', stopCamera);
  el.shutter.addEventListener('click', onShutter);
  el.switchBtn.addEventListener('click', onSwitchCamera);
  el.torchBtn.addEventListener('click', onTorch);

  el.guideBtn.addEventListener('click', () => {
    state.showGuide = !state.showGuide;
    el.guideBtn.setAttribute('aria-pressed', String(state.showGuide));
    if (!state.liveOn) clearOverlay();
  });

  /* --- upload path -------------------------------------------------- */
  // crop selector - constrains the diagnosis to the chosen crop
  document.querySelectorAll('.crop-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      state.crop = chip.dataset.crop;
      document.querySelectorAll('.crop-chip').forEach(c =>
        c.classList.toggle('is-active', c === chip));
    });
  });

  el.uploadBtn.addEventListener('click', () => el.fileInput.click());
  el.fileInput.addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    if (f) handleImageFile(f);
    // Reset so picking the SAME file twice still fires a change event.
    e.target.value = '';
  });

  // Drag & drop and paste - only useful on a laptop, but that is exactly how
  // the judges tested it at the exhibition, so it earns its 12 lines.
  ['dragenter', 'dragover'].forEach(ev =>
    el.viewport.addEventListener(ev, e => { e.preventDefault(); el.viewport.style.borderColor = 'var(--amber)'; }));
  ['dragleave', 'drop'].forEach(ev =>
    el.viewport.addEventListener(ev, e => { e.preventDefault(); el.viewport.style.borderColor = ''; }));
  el.viewport.addEventListener('drop', e => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f && f.type.startsWith('image/')) handleImageFile(f);
  });
  window.addEventListener('paste', e => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const it of items) {
      if (it.type.startsWith('image/')) { handleImageFile(it.getAsFile()); break; }
    }
  });

  window.addEventListener('resize', sizeOverlay);
  // Stop the loop when the tab is hidden; Chrome throttles timers anyway but
  // the camera stays hot and the battery notices.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else if (cam.isRunning) startLoop();
  });
}

async function startCamera() {
  setCover(i18n.t('cam.starting'), '', false);
  el.startBtn.disabled = true;

  try {
    await cam.start();
    el.camCover.hidden = true;
    el.camCover.classList.remove('is-error');

    el.shutter.disabled = false;
    el.stopBtn.disabled = false;
    el.switchBtn.disabled = !(cam.canSwitch || true);   // 'flip' also flips facingMode
    el.torchBtn.disabled = !cam.hasTorch;
    el.torchBtn.setAttribute('aria-pressed', 'false');

    sizeOverlay();
    startLoop();
  } catch (e) {
    showCameraError(e);
  } finally {
    el.startBtn.disabled = false;
  }
}

function showCameraError(e) {
  const code = e && e.code ? e.code : 'unknown';
  console.warn('[camera]', code, e && e.message);
  setCover(i18n.t(`err.${code}`, i18n.t('err.unknown')), '', true);
  el.camCover.hidden = false;
  el.shutter.disabled = true;
  el.stopBtn.disabled = true;
  el.torchBtn.disabled = true;
  el.switchBtn.disabled = true;
  stopLoop();
}

function setCover(msg, hint, isError) {
  el.camCoverMsg.textContent = msg;
  el.camCoverHint.textContent = hint || i18n.t('cam.idleHint');
  el.camCover.classList.toggle('is-error', !!isError);
  el.camCover.hidden = false;
}

function stopCamera() {
  stopLoop();
  cam.stop();
  el.shutter.disabled = true;
  el.stopBtn.disabled = true;
  el.torchBtn.disabled = true;
  el.switchBtn.disabled = true;
  el.torchBtn.setAttribute('aria-pressed', 'false');
  el.coach.hidden = true;
  clearOverlay();
  resetTelemetry();
  setCover(i18n.t('cam.idle'), i18n.t('cam.idleHint'), false);
}

async function onSwitchCamera() {
  if (!cam.isRunning) return;
  stopLoop();
  try {
    await cam.switchCamera();
    el.torchBtn.disabled = !cam.hasTorch;
    sizeOverlay();
    startLoop();
  } catch (e) {
    showCameraError(e);
  }
}

async function onTorch() {
  const ok = await cam.toggleTorch();
  el.torchBtn.setAttribute('aria-pressed', String(cam.torchOn));
  if (!ok) toast(i18n.getLang() === 'hi'
    ? 'इस फ़ोन में फ़्लैश नियंत्रण उपलब्ध नहीं है'
    : 'Flash control is not available on this camera');
}

/* ===================================================================== */
/* LIVE PREVIEW LOOP                                                     */
/* ===================================================================== */

function startLoop() {
  if (state.liveOn) return;
  state.liveOn = true;
  el.coach.hidden = false;
  tick();
}

function stopLoop() {
  state.liveOn = false;
  if (state.loopHandle) cancelAnimationFrame(state.loopHandle);
  state.loopHandle = null;
}

/* rAF-driven but time-throttled: rAF gives us automatic pausing when the tab
   is backgrounded (a setInterval would keep firing), and the timestamp check
   gives us a stable ~4 Hz regardless of whether the phone renders at 60 or
   90 fps. Best of both. */
function tick(ts = 0) {
  if (!state.liveOn) return;
  state.loopHandle = requestAnimationFrame(tick);

  if (ts - state.lastLoopAt < LOOP_MS) return;
  state.lastLoopAt = ts;
  if (state.busy || !cam.isRunning) return;

  const frame = cam.grabPreview(192);
  if (!frame) return;

  const analysis = pipeline.analyzeLive(frame);
  state.lastAnalysis = analysis;

  const grade = pipeline.gradeFrame(analysis.quality);
  state.lastGrade = grade;

  paintTelemetry(analysis, grade);
  paintCoach(grade);
  drawOverlay(analysis, grade);
}

function paintTelemetry(a, grade) {
  const q = a.quality;

  const sharpState = q.sharpness >= pipeline.LIVE_BLUR_OK ? 'good'
                   : q.sharpness >= pipeline.LIVE_BLUR_WARN ? 'warn' : 'bad';
  set(el.tSharp, Math.round(q.sharpness), sharpState);

  const lightState = (q.brightness < pipeline.DARK_V || q.brightness > pipeline.BRIGHT_V) ? 'bad'
                   : (q.brightness < 80 || q.brightness > 200) ? 'warn' : 'good';
  set(el.tLight, Math.round(q.brightness), lightState);

  const leafPct = Math.round(q.leafFraction * 100);
  const leafState = leafPct >= 30 ? 'good' : leafPct >= 6 ? 'warn' : 'bad';
  set(el.tLeaf, leafPct + '%', leafState);

  // Loop time is the honest "this is running on your device" number. We show
  // it because it is the most convincing thing in the whole UI at a science
  // exhibition, and because it is genuinely useful when debugging on a phone.
  set(el.tLoop, Math.round(a.ms) + 'ms', a.ms < 40 ? 'good' : a.ms < 90 ? 'warn' : 'bad');

  function set(node, val, st) {
    node.textContent = val;
    node.parentElement.dataset.state = st;
  }
}

function resetTelemetry() {
  [el.tSharp, el.tLight, el.tLeaf, el.tLoop].forEach(n => {
    n.textContent = '—';
    delete n.parentElement.dataset.state;
  });
}

function paintCoach(grade) {
  el.coachText.textContent = i18n.t(`coach.${grade.key}`);
  el.coach.dataset.tone = grade.tone;
  el.coach.hidden = false;

  // Do not let people scan a frame we already know is unusable. This is the
  // single change that most improved our real-world accuracy - not a better
  // model, just refusing bad input.
  el.shutter.disabled = !cam.isRunning || (!grade.ok && grade.key !== 'no_leaf');
}

/* ===================================================================== */
/* OVERLAY (guide box + live lesion boxes)                               */
/* ===================================================================== */

function sizeOverlay() {
  const r = el.viewport.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);   // cap at 2: a 3x
  // backing store on a 1080p phone is 3x the fill cost for no visible gain.
  el.overlay.width = Math.round(r.width * dpr);
  el.overlay.height = Math.round(r.height * dpr);
}

function clearOverlay() {
  const ctx = el.overlay.getContext('2d');
  ctx.clearRect(0, 0, el.overlay.width, el.overlay.height);
}

/* The video is rendered with CSS object-fit:cover, which scales it up to
   cover the box and crops the overflow. To put a box around a lesion we have
   to reproduce that transform exactly, or the boxes drift away from the thing
   they are pointing at - which we spent an evening not understanding. */
function coverTransform() {
  const cw = el.overlay.width, ch = el.overlay.height;
  const vw = el.video.videoWidth || 4, vh = el.video.videoHeight || 3;
  const scale = Math.max(cw / vw, ch / vh);
  return { scale, dx: (cw - vw * scale) / 2, dy: (ch - vh * scale) / 2, cw, ch, vw, vh };
}

function drawOverlay(analysis, grade) {
  const ctx = el.overlay.getContext('2d');
  const { scale, dx, dy, cw, ch, vw, vh } = coverTransform();
  ctx.clearRect(0, 0, cw, ch);

  const unit = cw / 380;                       // scale strokes with the canvas

  /* --- guide box: a framing aid, not a detection --- */
  if (state.showGuide) {
    const side = Math.min(cw, ch) * 0.72;
    const gx = (cw - side) / 2, gy = (ch - side) / 2;
    ctx.strokeStyle = 'rgba(255,255,255,.92)';
    ctx.lineWidth = 2.4 * unit;
    ctx.setLineDash([]);
    const c = side * 0.16;                      // corner brackets only - a full
    // rectangle covers the leaf edge, which is where lesions often start
    ctx.beginPath();
    ctx.moveTo(gx, gy + c);           ctx.lineTo(gx, gy);        ctx.lineTo(gx + c, gy);
    ctx.moveTo(gx + side - c, gy);    ctx.lineTo(gx + side, gy); ctx.lineTo(gx + side, gy + c);
    ctx.moveTo(gx + side, gy + side - c); ctx.lineTo(gx + side, gy + side); ctx.lineTo(gx + side - c, gy + side);
    ctx.moveTo(gx + c, gy + side);    ctx.lineTo(gx, gy + side);  ctx.lineTo(gx, gy + side - c);
    ctx.stroke();
  }

  /* --- live lesion boxes --- */
  if (!analysis || !analysis.blobs || !analysis.blobs.boxes.length) return;
  if (analysis.quality.leafFraction < pipeline.MIN_LEAF) return;

  const fw = analysis.blobs.frameW, fh = analysis.blobs.frameH;
  const colour = grade && grade.tone === 'good' ? '#5fc98c' : '#f0a83a';

  analysis.blobs.boxes.forEach((b, idx) => {
    // preview-frame px -> normalized -> video px -> canvas px
    const x = dx + (b.x / fw) * vw * scale;
    const y = dy + (b.y / fh) * vh * scale;
    const w = (b.w / fw) * vw * scale;
    const h = (b.h / fh) * vh * scale;

    // Skip specks: a 4px box on screen is noise, not information.
    if (w < 14 * unit || h < 14 * unit) return;

    ctx.strokeStyle = colour;
    ctx.lineWidth = (idx === 0 ? 3 : 1.8) * unit;
    ctx.setLineDash(idx === 0 ? [] : [6 * unit, 5 * unit]);
    roundRect(ctx, x, y, w, h, 5 * unit);
    ctx.stroke();

    if (idx === 0) {
      const pct = Math.round((b.area / (fw * fh)) * 100);
      const label = `lesion ${pct}%`;
      ctx.setLineDash([]);
      ctx.font = `700 ${11 * unit}px ui-monospace, Consolas, monospace`;
      const tw = ctx.measureText(label).width + 10 * unit;
      const ty = Math.max(0, y - 17 * unit);
      ctx.fillStyle = colour;
      roundRect(ctx, x, ty, tw, 15 * unit, 3 * unit);
      ctx.fill();
      ctx.fillStyle = '#0c0f0d';
      ctx.fillText(label, x + 5 * unit, ty + 11 * unit);
    }
  });
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ===================================================================== */
/* CAPTURE + INFERENCE                                                   */
/* ===================================================================== */

async function onShutter() {
  if (state.busy || !cam.isRunning) return;
  el.shotFlash.classList.remove('fire');
  void el.shotFlash.offsetWidth;              // force reflow so the animation
  el.shotFlash.classList.add('fire');         // restarts on a rapid second tap

  if (navigator.vibrate) navigator.vibrate(18);

  try {
    const canvas = cam.capture();
    await runInference(canvas);
  } catch (e) {
    showCameraError(e);
  }
}

/* Shared by the shutter and the upload path - deliberately identical from
   here on, so a gallery photo gets exactly the same treatment as a live one. */
async function runInference(sourceCanvas) {
  state.busy = true;
  el.shutter.classList.add('is-busy');
  el.coachText.textContent = i18n.t('coach.working');
  el.coach.dataset.tone = 'warn';
  el.coach.hidden = false;

  // Yield one frame so the flash animation and the busy state actually paint
  // before we block the main thread for ~120 ms of image processing. We race
  // rAF against a short timeout: in a BACKGROUNDED tab rAF never fires (the
  // page is not compositing), so a bare rAF await would hang the scan forever.
  // The timeout guarantees we always proceed. (Found this the hard way - a
  // scan triggered while the tab was hidden just spun.)
  await new Promise(r => {
    let done = false;
    const go = () => { if (!done) { done = true; r(); } };
    requestAnimationFrame(go);
    setTimeout(go, 60);
  });

  try {
    const pre = pipeline.preprocessCapture(sourceCanvas);
    const result = await engine.predict(
      pre.tensor, pre.analysis.features, pre.analysis.quality, { crop: state.crop });

    result.preprocessMs = pre.ms;
    result.steps = pre.steps;

    state.lastResult = result;
    state.lastAnalysis = pre.analysis;
    state.lastCanvas = pre.canvas;

    console.info('[scan]', {
      backend: result.backend,
      id: result.id,
      conf: +(result.confidence * 100).toFixed(1),
      preprocessMs: +pre.ms.toFixed(1),
      inferMs: +result.ms.toFixed(1),
      features: pre.analysis.features.map(v => +v.toFixed(3)),
      steps: pre.steps,
    });

    renderResult(result, pre.analysis);
    openSheet();
  } catch (e) {
    console.error('[scan] failed', e);
    toast(i18n.getLang() === 'hi' ? 'तस्वीर पढ़ी नहीं जा सकी' : 'Could not read that image');
  } finally {
    state.busy = false;
    el.shutter.classList.remove('is-busy');
    if (state.lastGrade) paintCoach(state.lastGrade);
  }
}

/* --- upload ------------------------------------------------------------ */

async function handleImageFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    toast(i18n.t('err.readfile'));
    return;
  }
  try {
    const canvas = await fileToCanvas(file);
    // Show the uploaded picture in the viewport so the user can see what was
    // actually analysed - important when the sheet says something surprising.
    showStill(canvas);
    await runInference(canvas);
  } catch (e) {
    console.error('[upload]', e);
    toast(i18n.t(e && e.code === 'toobig' ? 'err.toobig' : 'err.readfile'));
  }
}

/* createImageBitmap is the fast path and handles EXIF orientation for us
   (imageOrientation:'from-image'). The <img> fallback is for older WebViews
   where createImageBitmap does not exist - there, portrait phone photos may
   come out sideways, which is a known limitation we could not fix without
   parsing EXIF by hand. */
async function fileToCanvas(file, maxEdge = 1600) {
  let bmp = null;
  if (window.createImageBitmap) {
    try {
      bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch { bmp = null; }
  }
  if (!bmp) bmp = await loadViaImgTag(file);

  const long = Math.max(bmp.width, bmp.height);
  if (!long) { const e = new Error('empty image'); e.code = 'readfile'; throw e; }
  // 1600px cap: a 48 MP photo is 8000px wide and putImageData on that on a
  // 2 GB phone throws a flat out-of-memory error, killing the tab.
  const s = long > maxEdge ? maxEdge / long : 1;

  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  if (bmp.close) bmp.close();
  return c;
}

function loadViaImgTag(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      const e = new Error('decode failed'); e.code = 'readfile'; reject(e);
    };
    img.src = url;
  });
}

/* Paint an uploaded still into the viewport (camera off) so the user has
   visual confirmation of what got analysed. */
function showStill(canvas) {
  if (cam.isRunning) return;                 // live view stays live
  stopLoop();
  el.camCover.hidden = true;
  sizeOverlay();
  const ctx = el.overlay.getContext('2d');
  const { cw, ch } = { cw: el.overlay.width, ch: el.overlay.height };
  const scale = Math.max(cw / canvas.width, ch / canvas.height);
  const w = canvas.width * scale, h = canvas.height * scale;
  ctx.clearRect(0, 0, cw, ch);
  ctx.drawImage(canvas, (cw - w) / 2, (ch - h) / 2, w, h);
  el.coach.hidden = true;
}

/* ===================================================================== */
/* RESULT RENDERING                                                      */
/* ===================================================================== */

function renderResult(result, analysis) {
  const d = i18n.localiseDisease(result.disease);
  const conf = result.confidence;
  const pct = Math.round(conf * 100);

  el.rCrop.textContent = d.crop;
  el.rName.textContent = d.name;
  el.rPathogen.textContent = d.pathogen === '-' ? '' : d.pathogen;

  el.rConf.textContent = pct + '%';
  el.rConfFill.style.width = pct + '%';
  el.rConfFill.dataset.level = conf >= 0.75 ? 'high' : conf >= 0.55 ? 'mid' : 'low';

  const sev = d.severity;
  el.rSeverity.textContent = i18n.t(`sev.${sev}`);
  el.rSeverity.dataset.sev = String(sev);

  // Both numbers, because "how long did the CV take" is the whole edge-compute
  // story and hiding it would waste the most interesting fact about this app.
  el.rMs.textContent = `${Math.round(result.preprocessMs || 0)} ms prep · ` +
                       `${Math.round(result.ms || 0)} ms infer · ` +
                       (result.backend === BACKEND.MODEL ? 'INT8 CNN' : 'heuristic');

  // The "not sure" gate. Below 55% we say so instead of presenting a guess as
  // a diagnosis. See model/architecture.py on why label smoothing makes this
  // threshold meaningful for the CNN path too.
  el.unsureNote.hidden = conf >= 0.55;

  /* alternatives */
  el.altsList.innerHTML = '';
  (result.top || []).slice(1).forEach(alt => {
    const ad = i18n.localiseDisease(alt.disease);
    const li = document.createElement('li');
    const left = document.createElement('span');
    left.textContent = `${ad.name} · ${ad.crop}`;
    const right = document.createElement('b');
    right.textContent = Math.round(alt.confidence * 100) + '%';
    li.append(left, right);
    el.altsList.appendChild(li);
  });

  // The heuristic backend can explain itself; the CNN cannot. When we have an
  // explanation, show it - it is the one thing the fallback does better.
  if (result.reason) {
    const li = document.createElement('li');
    li.style.borderTop = 'none';
    li.style.color = 'var(--ink-3)';
    li.style.fontSize = '12.5px';
    li.textContent = `${i18n.t('res.why')} ${result.reason}`;
    el.altsList.appendChild(li);
  }

  /* thumbnail of what the model actually saw (post-preprocessing) */
  if (state.lastCanvas) {
    const tctx = el.resultThumb.getContext('2d');
    tctx.drawImage(state.lastCanvas, 0, 0, 128, 128);
  }

  el.adviceDisclaimer.textContent =
    i18n.getLang() === 'hi' ? DB_META.disclaimer_hi : DB_META.disclaimer_en;

  renderConfirm(result.disease.id);
  renderAdvice(d, state.activeTab);
}

function renderAdvice(d, tab) {
  state.activeTab = tab;
  document.querySelectorAll('.atab').forEach(b =>
    b.classList.toggle('is-active', b.dataset.tab === tab));

  const items = d[tab] || [];
  el.adviceList.innerHTML = '';

  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'is-empty';
    li.textContent = i18n.t('tab.none');
    el.adviceList.appendChild(li);
    return;
  }
  items.forEach(text => {
    const li = document.createElement('li');
    li.textContent = text;
    el.adviceList.appendChild(li);
  });
}

/* ===================================================================== */
/* RESULT SHEET                                                          */
/* ===================================================================== */

function wireSheet() {
  document.querySelectorAll('.atab').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!state.lastResult) return;
      renderAdvice(i18n.localiseDisease(state.lastResult.disease), btn.dataset.tab);
    });
  });

  el.againBtn.addEventListener('click', closeSheet);
  el.backdrop.addEventListener('click', closeSheet);
  el.sheetGrip.addEventListener('click', closeSheet);
  el.saveBtn.addEventListener('click', onSave);
  el.speakBtn.addEventListener('click', onSpeak);

  el.clearHistBtn.addEventListener('click', () => {
    if (!confirm(i18n.t('hist.confirm'))) return;
    store.clearHistory();
    renderHistory();
    paintNetwork();
    toast(i18n.t('hist.cleared'));
  });

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !el.sheet.hidden) closeSheet();
  });
}

function openSheet() {
  el.backdrop.hidden = false;
  el.sheet.hidden = false;
  el.sheet.querySelector('.sheet-scroll').scrollTop = 0;
}

function closeSheet() {
  stopSpeaking();
  el.sheet.hidden = true;
  el.backdrop.hidden = true;
  clearOverlay();
  if (cam.isRunning) startLoop();
}

function onSave() {
  if (!state.lastResult) return;
  const d = i18n.localiseDisease(state.lastResult.disease);
  const rec = store.saveScan({
    diseaseId: state.lastResult.id,
    name: d.name,
    crop: d.crop,
    confidence: state.lastResult.confidence,
    ms: Math.round(state.lastResult.ms || 0),
    backend: state.lastResult.backend,
    thumb: state.lastCanvas ? store.makeThumb(state.lastCanvas) : '',
  });
  store.queueForSync(rec);
  paintNetwork();
  renderHistory();
  toast(i18n.t('res.saved'));
  closeSheet();
}

/* ===================================================================== */
/* SPEECH                                                                */
/* ===================================================================== */
/* Voice output is not a gimmick here. Two of the women we demoed to could not
   read the Hindi text comfortably but understood it perfectly when spoken.
   We read the disease name, the confidence, and the first two low-cost
   actions - not the whole card, because a 40-second monologue is useless. */

function onSpeak() {
  if (!('speechSynthesis' in window)) {
    toast(i18n.getLang() === 'hi' ? 'यह फ़ोन बोल नहीं सकता' : 'Speech is not available on this phone');
    return;
  }
  if (speechSynthesis.speaking) { stopSpeaking(); return; }
  if (!state.lastResult) return;

  const d = i18n.localiseDisease(state.lastResult.disease);
  const pct = Math.round(state.lastResult.confidence * 100);
  const hi = i18n.getLang() === 'hi';

  const parts = [
    hi ? `${d.crop} में ${d.name}` : `${d.crop}. ${d.name}.`,
    hi ? `${pct} प्रतिशत भरोसा।` : `Confidence ${pct} percent.`,
    ...(d.organic || []).slice(0, 2),
  ];

  const u = new SpeechSynthesisUtterance(parts.join(' '));
  u.lang = i18n.speechLang();
  u.rate = 0.92;      // slightly slow. Default rate over a phone speaker in an
                      // open field was hard to follow for everyone we tested.
  u.pitch = 1;

  // If no voice for the requested language is installed, Android silently
  // reads Hindi text with an English voice, which is unintelligible. Better to
  // say nothing and tell the user.
  const voices = speechSynthesis.getVoices();
  if (voices.length) {
    const match = voices.find(v => v.lang && v.lang.toLowerCase().startsWith(u.lang.slice(0, 2)));
    if (match) u.voice = match;
    else if (hi) {
      toast('इस फ़ोन में हिंदी आवाज़ नहीं है');
      return;
    }
  }

  u.onstart = () => el.speakBtn.classList.add('is-speaking');
  u.onend = u.onerror = () => el.speakBtn.classList.remove('is-speaking');

  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

function stopSpeaking() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  el.speakBtn.classList.remove('is-speaking');
}

/* ===================================================================== */
/* HISTORY                                                               */
/* ===================================================================== */

function renderHistory() {
  const list = store.getHistory();
  el.historyList.innerHTML = '';
  el.histEmpty.hidden = list.length > 0;
  el.clearHistBtn.hidden = list.length === 0;

  list.forEach(rec => {
    const btn = document.createElement('button');
    btn.className = 'hist-item';
    btn.type = 'button';

    if (rec.thumb) {
      const img = document.createElement('img');
      img.src = rec.thumb;
      img.alt = '';
      btn.appendChild(img);
    }

    const body = document.createElement('div');
    body.className = 'hist-body';
    const name = document.createElement('span');
    name.className = 'hist-name';
    // Records are stored in whatever language they were saved in, so we
    // re-derive the name from the disease id - that way switching language
    // also re-labels the history instead of leaving a mixed-script list.
    const fresh = DISEASES.find(x => x.id === rec.diseaseId);
    name.textContent = fresh ? i18n.localiseDisease(fresh).name : rec.name;
    const meta = document.createElement('span');
    meta.className = 'hist-meta';
    const cropName = fresh ? i18n.localiseDisease(fresh).crop : rec.crop;
    meta.textContent = `${cropName} · ${store.timeAgo(rec.at, i18n.getLang())} · ${rec.ms} ms`;
    body.append(name, meta);

    const conf = document.createElement('span');
    conf.className = 'hist-conf';
    const c = rec.confidence;
    conf.dataset.level = c >= 0.75 ? 'high' : c >= 0.55 ? 'mid' : 'low';
    conf.textContent = Math.round(c * 100) + '%';

    btn.append(body, conf);
    btn.addEventListener('click', () => {
      if (!fresh) return;
      state.lastResult = {
        disease: fresh, id: fresh.id, confidence: rec.confidence,
        ms: rec.ms, preprocessMs: 0, backend: rec.backend, top: [], reason: '',
      };
      state.lastCanvas = null;
      renderResult(state.lastResult, null);
      if (rec.thumb) {
        const img = new Image();
        img.onload = () => el.resultThumb.getContext('2d').drawImage(img, 0, 0, 128, 128);
        img.src = rec.thumb;
      }
      openSheet();
    });

    el.historyList.appendChild(btn);
  });
}

/* ===================================================================== */
/* TOAST                                                                 */
/* ===================================================================== */

let toastTimer = null;
function toast(msg, ms = 2600) {
  el.toast.textContent = msg;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.toast.hidden = true; }, ms);
}

/* ===================================================================== */

boot();
