// ---------------------------------------------------------------------------
// settingsScreen.js - SETTINGS, from the title screen: the settings the pause menu also has, so they can be set before a flight.
//
//   ctx.game.state is 'settings' while it is up. ctx.openSettings() shows it; TITLE MENU / Esc / B goes back to the title screen.
//   Arrows / d-pad / stick move, Enter / A / trigger change the setting (or open its screen), or click / point.
//   Nothing is stored here: each setting remembers itself (inkStyle.js, main.js ctx.vrDetail, perf.js, mix.js, rhythm.js, multiview.js, bindings.js, flightDeck.js).
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { createMenuPanel } from './menuPanel.js';
import { fontsReady } from './comic.js';
import { setMultiview } from '../render/multiview.js';
import { bindings } from '../input/bindings.js';

const W = 1280, H = 960, COLS = 2, X = 60, Y = 156, GAP = 20, BW = (W - 2 * X - GAP) / COLS, BH = 103;
const CYAN = '#35e0ff', PINK = '#ff8af0', GOLD = '#ffe27a', GREEN = '#5dff8a', DIM = '#7fb6d6';
const DETAIL = { high: 'The sharpest picture in the headset', medium: 'A little softer, and runs smoother', low: 'The softest, for when big fights stutter' };

export function createSettingsScreen({ ship, camera, element, ctx, audio }) {
  const L = CONFIG.launch, game = ctx.game;
  let sel = 0, key = '', up = false, note = '';

  const back = () => { P.mesh.visible = true; key = ''; P.rearm(); };   // (from the calibration or the mixing deck)
  const deck = (mode) => { P.mesh.visible = false; ctx.deck.open(mode, back); };
  function items() {
    const ms = ctx.rhythm.latencyMs, V = ctx.vrDetail, trial = ctx.multiview, seat = ctx.flightDeck && ctx.flightDeck.seat;
    return [
      { id: 'look', label: `LOOK: ${ctx.ink.on ? 'COMIC INK' : 'CLASSIC'}`, sub: trial ? 'Always classic with the test renderer' : ctx.ink.on ? 'Ink outlines and comic shading' : 'Plain shading, no ink outlines', col: PINK, usable: !trial, do: () => ctx.ink.toggle() },
      { id: 'detail', label: `VR DETAIL: ${V.label}`, sub: V.pending ? 'Starts fully the next time you enter VR' : DETAIL[V.level] || 'Resolution in the headset', col: PINK, do: () => V.next() },
      { id: 'campaign', label: `CAMPAIGN: ${ctx.mix.word('campaign')}`, sub: 'How hard it is: opens the mixing deck', col: GOLD, do: () => deck('campaign') },
      { id: 'skirmish', label: `SKIRMISH: ${ctx.mix.word('skirmish')}`, sub: 'How hard it is: opens the mixing deck', col: GOLD, do: () => deck('skirmish') },
      { id: 'sound', label: 'CALIBRATE SOUND', sub: ctx.rhythm.timed ? `Done: set to ${ms > 0 ? '+' : ''}${ms} ms` : 'Do this once for your headphones', col: CYAN, do: () => { P.mesh.visible = false; ctx.calibrate.open(back); } },
      { id: 'controls', label: 'CONTROLS', sub: `Quest and Xbox buttons. Hands-on flying: ${bindings.handsOn ? 'ON' : 'OFF'}`, col: CYAN, do: () => { P.mesh.visible = false; ctx.controlsScreen.open(back); } },
      { id: 'vibration', label: `BEAT VIBRATION: ${ctx.rhythm.buzzLabel}`, sub: 'How hard the controllers tick on the beat', col: CYAN, do: () => ctx.rhythm.nextBuzz() },
      { id: 'perf', label: `PERF READOUT: ${ctx.perf.on ? 'ON' : 'OFF'}`, sub: 'Shows the frame rate while you play', col: CYAN, do: () => ctx.perf.toggle() },
      { id: 'body', label: `PILOT BODY: ${ctx.body.label}`, sub: { male: 'VR only. Next: female, gloves only, off', female: 'VR only. Next: gloves only, off, male', gloves: 'VR only: just your hands', off: 'VR only: no hands or body' }[ctx.body.mode], col: PINK, do: () => ctx.body.next() },
      { id: 'renderer', label: `RENDERER: ${trial ? 'BOTH EYES (TEST)' : 'STANDARD'}`, sub: 'A test for the Quest. Changing it reloads the game', col: DIM, do: () => { note = 'Reloading...'; setTimeout(() => setMultiview(!trial), 50); } },
      { id: 'seat', label: `HANGAR SEAT: ${seat ? seat.label : 'NONE'}`, sub: seat ? seat.sub : 'No hangar with the test renderer', col: PINK, usable: !!seat, do: () => ctx.flightDeck.nextSeat() },
      { id: 'back', label: 'TITLE MENU', sub: 'Your settings are saved', col: GREEN, do: leave },
    ];
  }
  const rect = (i) => ({ x: X + (i % COLS) * (BW + GAP), y: Y + Math.floor(i / COLS) * (BH + GAP), w: BW, h: BH });
  const hit = (p) => items().findIndex((_, i) => P.inR(rect(i), p));
  const P = createMenuPanel({ sharp: true,
    ship, camera, element, W, H, 
    isOpen: () => game.state === 'settings' && !ctx.calibrate.isOpen && !ctx.controlsScreen.isOpen,   // (the mixing deck has a game.state of its own)
    onClick: (p) => { const i = hit(p); if (i >= 0) { sel = i; press(); } },
    onHover: (p) => { const i = hit(p); if (i >= 0) sel = i; },
  });
  fontsReady.then(() => { key = ''; });

  function leave() { P.mesh.visible = false; up = false; ctx.openTitle(); }
  function press() {
    const b = items()[sel]; if (b.usable === false || note) return;
    audio.start(); audio.select(); b.do();
  }
  function draw() {
    const list = items(), k = [sel, note, ...list.map((b) => b.label + b.sub)].join('|');
    if (k === key) return;
    key = k;
    P.S.page('sound'); P.S.heading('SETTINGS', X, 78, 96, 'left', 620, 'gold');
    P.S.note(note || 'The pause menu has these too', W - X, 84, 24, 'right', 480);
    list.forEach((b, i) => P.S.button(rect(i), b.label, { sub: b.sub, on: i === sel, tint: b.col, usable: b.usable !== false, px: 56 }));
    P.S.note('Arrows / stick: move   |   Enter / A / trigger: change   |   Esc / B: title menu   |   or click', W / 2, 908, 19);
    P.flush();
  }

  ctx.openSettings = () => { game.state = 'settings'; sel = 0; note = ''; up = true; back(); };
  ctx.settingsScreen = { get sel() { return items()[sel].id; }, labels: () => items().map((b) => b.label) };   // (for the tests)

  return {
    pointerTarget: P.pointerTarget,
    // Every frame: returns true while this screen owns the controls.
    update(dt, inVR) {
      if (game.state !== 'settings') { if (up && game.state !== 'deck') { up = false; P.mesh.visible = false; } return false; }
      const inp = P.input(ctx.controls, inVR), n = items().length;
      if (inp.back) { audio.select(); leave(); return true; }
      if (inp.x) { const to = sel + (sel % COLS ? -1 : 1); if (to < n) { sel = to; audio.select(); } }
      else if (inp.y) { const rows = Math.ceil(n / COLS), row = (Math.floor(sel / COLS) + inp.y + rows) % rows; sel = Math.min(n - 1, row * COLS + (sel % COLS)); audio.select(); }
      if (inp.ok) { press(); if (game.state !== 'settings' || ctx.calibrate.isOpen || ctx.controlsScreen.isOpen) return true; }
      P.size(inVR); draw();
      return true;
    },
  };
}
