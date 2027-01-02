// ---------------------------------------------------------------------------
// calibrate.js - SOUND TIMING: tap along to a click so the game learns how late your sound arrives.
//
// Headphones (Bluetooth most of all) play sound a little late. You fire on what you hear, so without a correction good shots are
// called late. Here a steady click plays, you pull the trigger along with it, and the middle (median) difference between your taps and
// the clicks becomes the rhythm mode latency setting (rhythm.js, remembered). Nothing flashes on the click on purpose: a flash would
// be ahead of late sound and you would tap to that instead. Taps are read exactly as shots are (controls.fire, once per frame), so
// whatever delay the input has is measured along with it.
//
// A result counts at once: leaving the screen in any way keeps it, and only the UNDO button puts the old setting back.
//
//   ctx.calibrate.open(onClose)   from the title screen, the settings or the pause menu (they wait while it is up)
//   ctx.calibrate.open(onClose, { first: true })   the very first start (run/welcome.js): explains more, and can be skipped
//   main.js calls update() every frame before the pause menu; true = it owns the controls and the game stands still.
// It has its own audio context, because the game's is suspended while the pause menu is up.
// Numbers in CONFIG.calibrate; the sums are tapOffset() below (tested in scripts/test-calibrate.mjs).
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { bindings, pressWords } from '../input/bindings.js';
import { createMenuPanel } from './menuPanel.js';
import { fontsReady } from './comic.js';
import { tapOffset } from '../rhythm/judge.js';

const W = 1000, H = 720;

export function createCalibrate({ ship, camera, element, ctx, audio }) {
  const C = CONFIG.calibrate;
  let phase = 'closed', sel = 0, done = () => {}, key = '';   // closed | intro | wait | tap | result | failed
  let ac = null, t0 = 0, waited = 0, taps = [], lastFire = true, result = 0, before = 0, why = '', first = false, hold = 0;   // hold: seconds the buttons still wait
  const listening = () => phase === 'wait' || phase === 'tap';
  const signed = (ms) => `${ms > 0 ? '+' : ''}${ms} ms`;

  const items = () => (phase === 'intro' ? (first ? [['start', 'START'], ['back', 'SKIP FOR NOW']] : [['start', 'START'], ['adjust', null], ['back', 'BACK']])
    : phase === 'result' ? [['back', first ? 'CONTINUE' : 'DONE'], ['start', 'TRY AGAIN'], ...(before !== result ? [['undo', `UNDO: BACK TO ${signed(before)}`]] : [])]
      : phase === 'failed' ? [['start', 'TRY AGAIN'], ['back', first ? 'SKIP FOR NOW' : 'BACK']] : []);
  const rect = (i) => ({ x: 200, y: (first && phase === 'intro' ? 470 : 372) + i * 98, w: 600, h: 84 });
  const hit = (p) => items().findIndex((_, i) => P.inR(rect(i), p));
  const P = createMenuPanel({
    ship, camera, element, W, H, widthDeg: 50, order: 5010,
    isOpen: () => phase !== 'closed' && !listening(),   // (while you tap, the trigger is a tap wherever the laser points)
    onClick: (p) => { const i = hit(p); if (i < 0) return; sel = i; const [id] = items()[i]; if (id === 'adjust') nudge(p.x < W / 2 ? -1 : 1); else choose(id); },
    onHover: (p) => { const i = hit(p); if (i >= 0) sel = i; },
  });

  function nudge(d) { ctx.rhythm.setLatency(ctx.rhythm.latencyMs + d * C.stepMs); }
  function go(p) { phase = p; sel = 0; key = ''; P.rearm(); }
  function closeAudio() { if (ac) { ac.close().catch(() => {}); ac = null; } }
  function close() { closeAudio(); phase = 'closed'; P.mesh.visible = false; done(); }
  function choose(id) {
    if (id === 'start') start();
    else if (id === 'undo') { ctx.rhythm.setLatency(before); close(); }
    else if (id === 'back') close();
  }
  function start() {
    closeAudio(); ac = audio.openContext();
    if (!ac) { why = 'No sound here, so there is nothing to time.'; go('failed'); return; }
    ac.resume().catch(() => {});
    waited = 0; taps = []; lastFire = true; go('wait');
  }
  // all the clicks at once, on the audio clock: a higher one every fourth
  function schedule() {
    t0 = ac.currentTime + C.startDelay;
    const out = ac.createGain(); out.gain.value = C.volume; out.connect(ac.destination);
    for (let i = 0; i < C.leadIn + C.clicks; i++) {
      const o = ac.createOscillator(), e = ac.createGain(), t = t0 + i * C.interval;
      o.type = 'square'; o.frequency.value = i % 4 === 0 ? 1320 : 880;
      e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(1, t + 0.002); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.connect(e).connect(out); o.start(t); o.stop(t + 0.09);
    }
  }
  function finish() {
    closeAudio();
    const r = tapOffset(taps, C);
    if (!r.ok) { why = r.why === 'few' ? `Only ${r.n} taps counted. Tap once for every click.` : 'Those taps were too uneven to measure.'; hold = C.pause; go('failed'); return; }
    result = r.ms; ctx.rhythm.setLatency(result); hold = C.pause; go('result');
  }

  function draw() {
    const now = ctx.rhythm.latencyMs, beat = phase === 'tap' ? Math.floor((ac.currentTime - t0) / C.interval) : 0;
    const k = [phase, sel, now, result, taps.length, beat < C.leadIn].join('|');
    if (k === key) return;
    key = k;
    const { text } = P;
    P.S.page('sound'); P.S.heading(first ? 'SET UP YOUR SOUND' : 'SOUND TIMING', W / 2, 72, 88);
    P.S.panel(50, 130, W - 100, phase === 'tap' ? 420 : first && phase === 'intro' ? 326 : 208, '#ff6fc4');
    const say = (lines, px = 32) => lines.forEach((ln, i) => text(ln, W / 2, 178 + i * 48, px, '#d6ecfa', 'center', 'normal'));
    const trigger = ctx.controls.vr ? pressWords(bindings.vr, 'fire') : `Press F or the pad's ${bindings.say('pad', 'fire')}`;
    if (phase === 'intro' && first) {
      say(['In this game you fire on the beat of the music.', 'Headphones can play sound a little late, Bluetooth', 'ones most of all, and then good shots count as late.',
        `${trigger} along with a steady click, for about`, `${Math.round((C.leadIn + C.clicks) * C.interval)} seconds, and the game will allow for your delay.`]);
      text('You can also do this later: CALIBRATE SOUND on the title menu.', W / 2, 424, 26, '#b9d9ea', 'center', 'normal');
    } else if (phase === 'intro') {
      say(['Headphones can play sound a little late.', `${trigger} along with a steady click,`, `for about ${Math.round((C.leadIn + C.clicks) * C.interval)} seconds, and the game will allow for it.`]);
    } else if (phase === 'wait') say(['Starting the click...']);
    else if (phase === 'tap') {
      say([beat < C.leadIn ? 'Listen, then join in.' : `${trigger} on every click.`]);
      text(`${Math.min(taps.length, C.clicks)} / ${C.clicks}`, W / 2, 360, 120, '#ffffff');
      text('Close your eyes if it helps. Go by the sound only.', W / 2, 500, 30, '#b9d9ea', 'center', 'normal');
    } else if (phase === 'result') {
      say([Math.abs(result) < 15 ? 'Your sound is right on time.' : result > 0 ? `You hear the beat about ${result} ms late.` : `You tap about ${-result} ms ahead of the beat.`,
        `Saved: the game now allows for it (${signed(result)}).`], 36);
    } else if (phase === 'failed') say([why, 'Try again, one tap for each click.'], 34);
    items().forEach(([id, label], i) => {
      P.button(rect(i), id === 'adjust' ? `\u25c0   NOW: ${signed(now)}   \u25b6` : label, '', i === sel, id === 'adjust' ? '#ffd34a' : '#35e0ff', id === 'adjust' ? 38 : 42);
    });
    P.flush();
  }

  fontsReady.then(() => { key = ''; });

  const api = {
    get phase() { return phase; }, get isOpen() { return phase !== 'closed'; }, get clock() { return ac && phase === 'tap' ? { t0, now: ac.currentTime, reported: ac.outputLatency || ac.baseLatency || 0 } : null; },   // (for the tests)
    pointerTarget: P.pointerTarget,
    open(onClose = () => {}, { first: f = false } = {}) { done = onClose; first = f; hold = 0; before = ctx.rhythm.latencyMs; go('intro'); P.mesh.visible = true; },
    update(dt, controls, inVR) {
      if (phase === 'closed') return false;
      const inp = P.input(controls, inVR);
      if (listening()) {
        const fire = !!controls.fire, tap = fire && !lastFire; lastFire = fire;
        if (inp.back && !fire) { closeAudio(); go('intro'); }   // (you may fire with B)
        else if (phase === 'wait') {
          waited += dt;
          if (ac.state === 'running') { schedule(); phase = 'tap'; key = ''; }
          else if (waited > 3) { closeAudio(); why = 'The browser did not start the sound.'; go('failed'); }
        } else {
          // the same clock the game judges shots by: audio time less the delay the browser itself reports
          const t = ac.currentTime - (ac.outputLatency || ac.baseLatency || 0) - t0;
          if (tap && t > (C.leadIn - 0.5) * C.interval) taps.push(t);
          if (t > (C.leadIn + C.clicks) * C.interval) finish();
        }
      } else if (hold > 0) { hold -= dt; P.rearm(); }   // (you may still be tapping along: that must not press a button)
      else {
        const list = items();
        if (inp.y) { sel = (sel + inp.y + list.length) % list.length; audio.select(); }
        if (inp.x && list[sel][0] === 'adjust') { nudge(inp.x); audio.select(); }
        if (inp.ok && list[sel][0] !== 'adjust') choose(list[sel][0]);
        else if (inp.back) choose('back');
      }
      if (phase === 'closed') return true;
      P.size(inVR); draw();
      return true;
    },
  };
  ctx.calibrate = api;
  return api;
}
