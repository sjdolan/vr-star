// ---------------------------------------------------------------------------
// perf.js - optional performance readout. Switch it on from the launch screen (PERF button / F key / click),
// the pause menu (PERFORMANCE), or with P on the PC (or open the page with ?perf). The choice is remembered.
// On the PC it is a box in the corner; in VR it is a small panel floating over the dash (and it stays
// on in the lobby and pause menu so you can read it there too).
//
// Numbers (frames only count while you are really flying: not in the lobby, not paused, and not for the
// first few seconds after a launch, a pause or a headset session start, which are loading hitches):
//   FPS / frame time   the last half second
//   AVG                the whole session
//   LOW 1 s            the WORST single second of the session (average FPS over that second)
//   LOW 5 s            the worst 5 second stretch = the lowest rate you held for 5 seconds, the best "persistent" figure
//   1% LOW             average FPS of the slowest 1% of frames this session (the usual benchmark "stutter" number)
//   HITCH              frames over 50 ms in the last 10 s, and the single worst frame
//   draw calls / triangles of the last render (all views), and the VR display rate when the headset says it
//   CPU  game = the game's own work per frame (AI, physics, effects), draw = handing the scene to the graphics chip.
//        If FPS is low but game + draw stay well under the frame time, the graphics chip is the limit, not the code.
// Shift+P (or the reset item) restarts the stats. Cost: a few additions per frame; text redraws twice a second.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const KEY = 'vrstar.perf';
const BIN = 0.5, NBIN = 400;          // frame-time histogram: 0.5 ms bins up to 200 ms (the last bin also takes longer frames)
const SKIP = 4;                        // seconds ignored after play (re)starts
const SPIKE = 500;                     // ms: a frame this long is a load / tab switch, not counted in the stats
const W = 512, H = 380;

export function createPerf({ renderer, ship, ctx }) {
  const load = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  const store = (v) => { try { localStorage.setItem(KEY, v); } catch (e) { /* ignore */ } };
  let on = /[?&]perf/.test(location.search) || load() === '1';

  // --- PC box ---
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:12px;bottom:12px;padding:8px 12px;color:#9dffb0;background:rgba(0,10,5,0.7);' +
    'border:1px solid #3f8f55;border-radius:6px;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre;display:none;pointer-events:none;z-index:5';
  document.body.appendChild(el);

  // --- VR panel (canvas on a plane, depth test off so the canopy never hides it) ---
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.30 * H / W),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  panel.position.set(-0.43, -0.13, -0.62); panel.rotation.y = 0.35; panel.rotation.x = -0.15;
  panel.renderOrder = 4000; panel.frustumCulled = false; panel.visible = false;
  ship.add(panel); panel.userData.overlay = true;   // (shown in the hangar too)

  // --- stats ---
  let last = performance.now(), shown = 0;
  let hist = new Uint32Array(NBIN), nFrames = 0, sumMs = 0, worstMs = 0;
  let sec = [], secAcc = 0, secFrames = 0, secT = 0;      // finished one-second averages (FPS) of the session
  let low1 = Infinity, low5 = Infinity;
  let winAcc = 0, winFrames = 0, winWorst = 0;           // the half second on screen
  let fps = 0, ms = 0;
  let cpuGame = 0, cpuDraw = 0, cpuN = 0, cpuGameMax = 0, showGame = 0, showDraw = 0, showGameMax = 0;   // CPU split (main.js reports it)
  let wasPlaying = false, settle = 0;
  const hitches = [];                                    // timestamps of frames over 50 ms

  // --- GPU time of the main render (EXT_disjoint_timer_query_webgl2, where the browser has it): how long the graphics chip
  // itself takes for a frame. A few queries in flight; results come back a few frames later. 'n/a' where unsupported.
  const gl = ctx.multiview ? null : renderer.getContext();   // (the multiview trial renderer manages its own context)
  const tq = gl && gl.getExtension && gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const qFree = [], qBusy = []; let qOpen = null, gpuAcc = 0, gpuN = 0, showGpu = -1;
  function gpuBegin() {
    if (!tq || qOpen || !on) return;
    const q = qFree.pop() || gl.createQuery();
    try { gl.beginQuery(tq.TIME_ELAPSED_EXT, q); qOpen = q; } catch (e) { qFree.push(q); }
  }
  function gpuEnd() {
    if (!qOpen) return;
    gl.endQuery(tq.TIME_ELAPSED_EXT); qBusy.push(qOpen); qOpen = null;
    while (qBusy.length && gl.getQueryParameter(qBusy[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = qBusy.shift();
      if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) { gpuAcc += gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gpuN++; }
      qFree.push(q);
    }
    if (qBusy.length > 8) qFree.push(qBusy.shift());   // (stuck: drop the oldest)
  }

  function reset() {
    hist = new Uint32Array(NBIN); nFrames = 0; sumMs = 0; worstMs = 0;
    sec = []; secAcc = 0; secFrames = 0; secT = 0; low1 = low5 = Infinity; hitches.length = 0; settle = SKIP;
  }
  function record(dtMs, now) {
    nFrames++; sumMs += dtMs; if (dtMs > worstMs) worstMs = dtMs;
    hist[Math.min(NBIN - 1, (dtMs / BIN) | 0)]++;
    if (dtMs > 50) hitches.push(now);
    secAcc += dtMs; secFrames++;
    if (secAcc >= 1000) {                                 // one second done: its average FPS
      const f = 1000 * secFrames / secAcc;
      sec.push(f); if (sec.length > 7200) sec.shift();
      if (f < low1) low1 = f;
      if (sec.length >= 5) { let s = 0; for (let i = sec.length - 5; i < sec.length; i++) s += sec[i]; if (s / 5 < low5) low5 = s / 5; }
      secAcc = 0; secFrames = 0;
    }
  }
  function onePercentLow() {                               // average FPS of the slowest 1% of frames
    if (nFrames < 100) return 0;
    let need = Math.max(1, Math.ceil(nFrames * 0.01)), t = 0, got = 0;
    for (let i = NBIN - 1; i >= 0 && got < need; i--) {
      const n = Math.min(hist[i], need - got); t += n * (i + 0.5) * BIN; got += n;
    }
    return 1000 * got / t;
  }

  const fmt = (v) => (isFinite(v) && v > 0 ? String(Math.round(v)) : '--');
  function lines() {
    const info = renderer.info.render;
    const sess = renderer.xr.isPresenting ? renderer.xr.getSession() : null;
    const rate = sess && sess.frameRate ? `   display ${Math.round(sess.frameRate)} Hz` : '';
    const rates = sess && sess.supportedFrameRates ? `  (can: ${Array.from(sess.supportedFrameRates).map(Math.round).join('/')})` : '';
    const avg = nFrames ? 1000 * nFrames / sumMs : 0;
    const hit = hitches.filter((t) => last - t < 10000).length;
    return [
      `FPS ${fmt(fps)}   ${ms.toFixed(1)} ms`,
      `AVG ${fmt(avg)}   1% LOW ${fmt(onePercentLow())}`,
      `LOW 1s ${fmt(low1)}   LOW 5s ${fmt(low5)}`,
      `hitches>50ms ${hit}/10s   worst ${Math.round(worstMs)} ms`,
      `draw calls ${info.drawCalls !== undefined ? info.drawCalls : info.calls}${ctx.multiview ? ' (both eyes)' : ''}   tris ${(info.triangles / 1000).toFixed(0)}k${rate}`,
      `CPU game ${showGame.toFixed(1)} (max ${showGameMax.toFixed(0)})  draw ${showDraw.toFixed(1)} ms${audioLat()}`,
      `GPU ${!tq ? 'n/a (no timer in this browser)' : showGpu < 0 ? '--' : showGpu.toFixed(1) + ' ms'}`,
      settle > 0 ? `(stats settling ${Math.ceil(settle)} s)` : (ctx.paused || ctx.game.state !== 'playing' ? '(stats wait while paused / in the lobby)' : `${Math.round(nFrames ? sumMs / 1000 : 0)} s measured${rates}`),
    ];
  }
  // the sound card's delay (ms), to check the audio buffer setting took effect (CONFIG.audio.latencyHint)
  function audioLat() {
    const rig = ctx.audio && ctx.audio.rig && ctx.audio.rig();
    if (!rig) return '';
    const ms = ((rig.ac.outputLatency || 0) + (rig.ac.baseLatency || 0)) * 1000;
    return ms > 0 ? `  snd ${Math.round(ms)}` : '';
  }
  function drawPanel(ls) {
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(2,14,8,0.82)'; g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 22); g.fill();
    g.strokeStyle = '#3fcf6a'; g.lineWidth = 4; g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 22); g.stroke();
    g.textBaseline = 'middle'; g.textAlign = 'left';
    const rows = [[ls[0], 38, '#eafff0', 'bold'], [ls[1], 28, '#9dffb0', 'bold'], [ls[2], 26, '#9dffb0', 'bold'], [ls[3], 21, '#9dffb0', 'normal'], [ls[4], 21, '#9dffb0', 'normal'], [ls[5], 21, '#ffd98a', 'normal'], [ls[6], 21, '#ffb08a', 'normal'], [ls[7], 19, '#6fb085', 'normal']];
    let y = 34;
    for (const [s, px, col, w] of rows) { g.font = `${w} ${px}px ui-monospace, Menlo, Consolas, monospace`; g.fillStyle = col; g.fillText(s, 22, y, W - 44); y += px + 14; }
    tex.needsUpdate = true;
  }

  function apply() {
    el.style.display = on && !renderer.xr.isPresenting ? 'block' : 'none';
    panel.visible = on && renderer.xr.isPresenting;
    shown = 0;
  }
  function set(v) { if (v === on) return; on = !!v; store(on ? '1' : '0'); if (on) reset(); apply(); }
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyP' || e.repeat) return;
    // (in the lobby P changes the AI personality; the PERF button / F key is used there)
    if (ctx.game && ctx.game.state !== 'playing') return;
    if (e.shiftKey) reset(); else set(!on);
  });
  renderer.xr.addEventListener('sessionstart', () => { settle = SKIP; apply(); });
  renderer.xr.addEventListener('sessionend', apply);
  apply();

  return {
    get on() { return on; },
    toggle() { set(!on); },
    reset,
    // main.js: how long this frame's game update and its render() call took on the CPU (ms)
    gpuBegin, gpuEnd,
    cpu(gameMs, drawMs) { cpuGame += gameMs; cpuDraw += drawMs; cpuN++; if (gameMs > cpuGameMax) cpuGameMax = gameMs; },
    // Call once per rendered frame (before anything can return early).
    frame() {
      const now = performance.now(), dt = now - last; last = now;
      const playing = !!ctx.game && ctx.game.state === 'playing' && !ctx.paused;
      if (!playing) wasPlaying = false;
      else if (!wasPlaying) { wasPlaying = true; settle = SKIP; secAcc = 0; secFrames = 0; }
      if (dt < SPIKE) {
        winAcc += dt; winFrames++; if (dt > winWorst) winWorst = dt;
        if (playing) { if (settle > 0) settle -= dt / 1000; else record(dt, now); }
      }
      if (!on || now - shown < 500) return;
      shown = now;
      if (winFrames) { fps = 1000 * winFrames / winAcc; ms = winAcc / winFrames; }
      if (cpuN) { showGame = cpuGame / cpuN; showDraw = cpuDraw / cpuN; showGameMax = cpuGameMax; } cpuGame = cpuDraw = cpuN = cpuGameMax = 0;
      if (gpuN) showGpu = gpuAcc / gpuN; gpuAcc = gpuN = 0;
      winAcc = 0; winFrames = 0; winWorst = 0;
      while (hitches.length && now - hitches[0] > 10000) hitches.shift();
      const ls = lines();
      if (renderer.xr.isPresenting) drawPanel(ls); else el.textContent = ls.join('\n');
    },
  };
}
