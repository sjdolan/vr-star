// ---------------------------------------------------------------------------
// mixingDeck.js - THE MIXING DECK: how hard the game is, as a studio desk. One fader per setting (CONFIG.mix.channels, src/mix.js) and a
// MASTER that moves them all to a ready-made mix, with a needle showing how hard the whole mix is.
//
//   ctx.deck.open(mode, onClose)   mode 'skirmish' | 'campaign': each has its own mix. Opened from the lobby, the Patchbay, the sector map
//                                  and the pause menu (then changes count at once, except the tempo).
//   main.js calls update() every frame, like the sound calibration: true = the deck owns the controls and everything else waits.
//   Left / right choose a fader, up / down move it, Enter / A / trigger puts it back to normal; or click / drag on it. Esc / B closes.
//   Under the desk, one at a time: AUTO-TUNE (hold the trigger, it fires on the beat) and CACOPHONY (every pull fires).
//   A fader's knob is red when it makes the game harder, green when it makes it easier, cream at normal.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { createMenuPanel } from './menuPanel.js';
import { INK, fontsReady } from './comic.js';
import { middle } from '../mix.js';

const W = 1280, H = 960;
const RED = '#ff5a4a', GREEN = '#5dff8a', CREAM = '#fffbe8', GOLD = '#ffe93b';
const DESK = { x: 40, y: 118, w: 1200, h: 588 }, TOP = 268, BOTTOM = 590;   // the ends of a fader's slot
const STRIP = 118, MASTER = { x: 1006, w: 216 };

export function createMixingDeck({ ship, camera, element, ctx, audio }) {
  const M = CONFIG.mix, mix = ctx.mix, CH = M.channels, N = CH.length;
  const T = M.triggers, IDS = [...CH.map((c) => c.id), 'master', ...T.map((t) => t.id), 'reset', 'done'], stdMaster = M.presets.findIndex((p) => p.at.every((v) => v === 0));
  let mode = null, sel = 0, done = () => {}, key = '', was = null, needle = 0;
  const shown = new Array(N + 1).fill(0.5);   // where the knobs are drawn (0 = bottom .. 1 = top): they slide to where they should be

  const stripX = (i) => 58 + i * STRIP;
  const strip = (i) => (i < N ? { x: stripX(i), y: DESK.y + 10, w: STRIP - 6, h: DESK.h - 20 } : { x: MASTER.x, y: DESK.y + 10, w: MASTER.w, h: DESK.h - 20 });
  const button = (i) => ({ x: 40 + (i - N - 1) * 305, y: 806, w: 285, h: 78 });   // under the desk: the two trigger switches, back to normal, done
  const at = (p) => IDS.findIndex((_, i) => P.inR(i <= N ? strip(i) : button(i), p));

  // --- the master: the presets are its stops; between them when the faders are somewhere of their own ---
  const presetScore = M.presets.map((p) => mix.scoreOf(p.at)), last = M.presets.length - 1;
  function masterAt() {
    const i = mix.preset(mode); if (i >= 0) return i / last;
    const s = mix.faderScore(mode); let k = 0; while (k < last - 1 && s > presetScore[k + 1]) k++;
    return Math.max(0, Math.min(1, (k + (s - presetScore[k]) / (presetScore[k + 1] - presetScore[k])) / last));
  }
  function stepMaster(d) {
    const i = mix.preset(mode), here = masterAt() * last;
    const to = i >= 0 ? i + d : d > 0 ? Math.floor(here) + 1 : Math.ceil(here) - 1;
    return setMaster(to);
  }
  function setMaster(i) { i = Math.max(0, Math.min(last, i)); if (i === mix.preset(mode)) return false; mix.setPreset(mode, i); return true; }

  // --- what the controls do ---
  const click = (moved) => { if (moved) audio.select(); };
  function nudge(d) { if (sel < N) click(mix.set(mode, CH[sel].id, mix.step(mode, CH[sel].id) + d)); else if (sel === N) click(stepMaster(d)); }
  function choose() {
    if (IDS[sel] === 'done') { close(); return; }
    if (T.some((t) => t.id === IDS[sel])) { mix.setTrigger(mode, IDS[sel]); audio.select(); return; }
    if (IDS[sel] === 'reset') { mix.reset(mode); audio.select(); } else if (sel === N) click(setMaster(stdMaster)); else click(mix.set(mode, CH[sel].id, middle(CH[sel])));
  }
  // a knob goes to the stop nearest to the pointer
  function slideTo(i, p) {
    const f = Math.max(0, Math.min(1, (BOTTOM - p.y) / (BOTTOM - TOP)));
    if (i < N) click(mix.set(mode, CH[i].id, Math.round(f * (CH[i].stops.length - 1)))); else click(setMaster(Math.round(f * last)));
  }
  let held = -1;
  const P = createMenuPanel({
    ship, camera, element, W, H, distance: CONFIG.launch.panelDistance * 0.85, widthDeg: CONFIG.launch.panelWidthDeg, order: 5010,
    isOpen: () => mode !== null,
    onClick: (p) => { const i = at(p); if (i < 0) return; sel = i; if (i > N) { choose(); return; } if (p.y > TOP - 30 && p.y < BOTTOM + 30) { held = i; slideTo(i, p); } },
    onHover: (p) => { const i = at(p); if (i >= 0) sel = i; },
    onDrag: (p) => { if (held >= 0) slideTo(held, p); },
  });
  const { g, S, text } = P;
  window.addEventListener('pointerup', () => { held = -1; });

  function open(m, onClose = () => {}) {
    mode = m; done = onClose; sel = 0; held = -1; key = ''; was = ctx.game.state;
    if (was !== 'playing') ctx.game.state = 'deck';   // (the screen underneath must not hear the keys)
    for (let i = 0; i <= N; i++) shown[i] = target(i);
    needle = mix.score(mode);
    P.rearm(); P.mesh.visible = true;
  }
  function close() { ctx.game.state = was; mode = null; P.mesh.visible = false; audio.select(); done(); }

  // --- drawing ---
  const target = (i) => (i < N ? mix.step(mode, CH[i].id) / (CH[i].stops.length - 1) : masterAt());
  const yOf = (f) => BOTTOM - f * (BOTTOM - TOP);
  const say = (ch, v) => (ch.id === 'skill' ? (v ? `${v > 0 ? '+' : ''}${v} level${Math.abs(v) > 1 ? 's' : ''}` : 'as set') : `${Math.round(v * 100)}%`);
  const box = (x, y, w, h, fill, line = 4) => { g.fillStyle = fill; g.fillRect(x, y, w, h); if (line) { g.strokeStyle = INK; g.lineWidth = line; g.lineJoin = 'miter'; g.strokeRect(x, y, w, h); } };
  function fader(i, name, stops, mid, tone, value) {
    const r = strip(i), on = sel === i, cx = r.x + r.w / 2, wide = i === N, y = yOf(shown[i]);
    if (on) box(r.x, 172, r.w, r.y + r.h - 172, '#3a2a68', 0);
    S.title(name, cx, 206, 30, on ? GOLD : '#ffffff', 'center', r.w - 12);
    for (let k = 0; k < stops; k++) {   // the scale beside the slot; the long line is normal
      const ty = yOf(k / (stops - 1)), n = k === mid; g.fillStyle = n ? GOLD : '#8f86b8';
      g.fillRect(cx - (n ? 44 : 32), ty - (n ? 2 : 1), n ? 88 : 64, n ? 4 : 2);
    }
    box(cx - 7, TOP - 14, 14, BOTTOM - TOP + 28, '#05030a', 3);
    const y0 = yOf(mid / (stops - 1)); if (Math.abs(y - y0) > 1) { g.fillStyle = tone; g.fillRect(cx - 4, Math.min(y, y0), 8, Math.abs(y - y0)); }   // lit from normal to the knob
    const kw = wide ? 104 : 78, kh = 40;
    g.fillStyle = INK; g.fillRect(cx - kw / 2 + 5, y - kh / 2 + 6, kw, kh);
    box(cx - kw / 2, y - kh / 2, kw, kh, tone, 5);
    g.fillStyle = 'rgba(13,7,22,0.35)'; g.fillRect(cx - kw / 2 + 8, y - 12, kw - 16, 3); g.fillRect(cx - kw / 2 + 8, y + 9, kw - 16, 3);
    g.fillStyle = INK; g.fillRect(cx - kw / 2, y - 2, kw, 4);
    if (on) { g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.strokeRect(cx - kw / 2 - 5, y - kh / 2 - 5, kw + 10, kh + 10); }
    box(r.x + 8, 636, r.w - 16, 44, '#05030a', 3);
    text(value, cx, 659, S.fit(value, r.w - 26, 22), tone);
  }
  const tone = (s) => (s > 0.001 ? RED : s < -0.001 ? GREEN : CREAM);
  function meter(x, y, w, h) {   // a VU meter in the page's corner
    box(x, y, w, h, CREAM, 6);
    const cx = x + w / 2, cy = y + h + 26, R = h - 2, a = (s) => -Math.PI / 2 + s * 0.98;
    g.save(); g.beginPath(); g.rect(x + 3, y + 3, w - 6, h - 6); g.clip();
    g.lineWidth = 9; g.strokeStyle = '#2f9a3a'; g.beginPath(); g.arc(cx, cy, R, a(-1), a(-0.05)); g.stroke();
    g.strokeStyle = '#d8241a'; g.beginPath(); g.arc(cx, cy, R, a(0.05), a(1)); g.stroke();
    g.strokeStyle = INK; for (let s = -1; s <= 1.001; s += 0.25) { const l = Math.abs(s) < 0.01 ? 22 : 13; g.lineWidth = Math.abs(s) < 0.01 ? 5 : 3; g.beginPath(); g.moveTo(cx + Math.cos(a(s)) * (R + 3), cy + Math.sin(a(s)) * (R + 3)); g.lineTo(cx + Math.cos(a(s)) * (R - l), cy + Math.sin(a(s)) * (R - l)); g.stroke(); }
    g.lineWidth = 5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a(needle)) * (R - 4), cy + Math.sin(a(needle)) * (R - 4)); g.stroke();
    g.restore();
  }
  function draw() {
    const k = JSON.stringify([mode, sel, shown.map((v) => Math.round(v * 400)), Math.round(needle * 200), CH.map((c) => mix.step(mode, c.id)), mix.trigger(mode)]);
    if (k === key) return;
    key = k;
    S.page('patchbay'); S.heading('MIXING DECK', 44, 62, 84, 'left', 560, 'gold');
    S.note(mode === 'campaign' ? 'The mix for THE CAMPAIGN' : 'The mix for SKIRMISH', 520, mode === 'campaign' ? 52 : 64, 24, 'left', 440);
    S.panel(DESK.x, DESK.y, DESK.w, DESK.h, '#8f86b8', '#1d1438');
    M.groups.forEach((G) => {   // the headings over the faders that belong together
      const ids = CH.map((c, i) => (c.group === G.id ? i : -1)).filter((i) => i >= 0), x = stripX(ids[0]) + 4, w = ids.length * STRIP - 14;
      box(x, 134, w, 34, G.color, 3); S.title(G.label, x + w / 2, 152, 25, INK, 'center', w - 16);
    });
    box(MASTER.x - 12, DESK.y + 14, 4, DESK.h - 28, '#05030a', 0);
    CH.forEach((c, i) => fader(i, c.label, c.stops.length, middle(c), tone(mix.pos(mode, c.id) * c.harder), say(c, mix.value(mode, c.id))));
    const pi = mix.preset(mode);
    box(MASTER.x + 4, 134, MASTER.w - 8, 34, GOLD, 3); S.title('ALL AT ONCE', MASTER.x + MASTER.w / 2, 152, 25, INK, 'center', MASTER.w - 24);
    fader(N, 'MASTER', M.presets.length, stdMaster, tone(mix.faderScore(mode)), pi >= 0 ? M.presets[pi].label : 'YOUR OWN MIX');
    meter(1000, 14, 240, 92);
    // what the chosen fader does
    const c = CH[sel], sw = T.find((t) => t.id === IDS[sel]), xp = Math.round(mix.xp(mode) * 100);
    if (mode === 'campaign') S.note(xp < 100 ? `Easier than normal: missions earn ${xp}% XP` : 'Missions earn full XP', 520, 96, 19, 'left', 440);
    const line = c ? [`${M.groups.find((G) => G.id === c.group).label}: ${c.label}`, c.about] : sw ? [sw.label, sw.about] : sel === N ? ['MASTER', 'Moves every fader to a ready-made mix, from SOUNDCHECK (easiest) to WALL OF SOUND.'] : [`THE WHOLE MIX: ${mix.word(mode)}`, IDS[sel] === 'reset' ? 'Every fader back to normal: the game as it was tuned.' : 'Your mix is saved. You can change it whenever you like.'];
    const late = c && c.id === 'tempo' && was === 'playing' ? ' Counts from your next launch.' : '';
    S.panel(40, 722, 1200, 66, null, CREAM);
    const tw = S.title(line[0], 62, 757, 30, INK, 'left', 400), room = 1200 - 66 - tw;
    text(line[1] + late, 62 + tw + 22, 757, S.fit(line[1] + late, room, 22, 'normal'), INK, 'left', 'normal');
    IDS.slice(N + 1).forEach((id, j) => {
      const t = T.find((o) => o.id === id), lit = t && mix.trigger(mode) === id;
      S.button(button(N + 1 + j), t ? `${t.label}: ${lit ? 'ON' : 'OFF'}` : id === 'reset' ? 'BACK TO NORMAL' : 'DONE', { on: IDS[sel] === id, tint: t ? (lit ? '#5dff8a' : null) : id === 'done' ? '#35e0ff' : null, px: 38 });
    });
    S.note('Left / right: choose a fader   |   Up / down: move it   |   Enter / A: fader back to normal, or press a button   |   Esc / B: done   |   or point and click', W / 2, 920, 17);
    P.flush();
  }
  fontsReady.then(() => { key = ''; });

  const api = {
    open, get isOpen() { return mode !== null; }, get mode() { return mode; }, get sel() { return IDS[sel]; },
    pointerTarget: P.pointerTarget,
    update(dt, controls, inVR) {
      if (mode === null) return false;
      const inp = P.input(controls, inVR);
      if (inp.x) { sel = (sel + inp.x + IDS.length) % IDS.length; audio.select(); }
      if (inp.y) nudge(-inp.y);
      if (inp.back) close(); else if (inp.ok) choose();
      if (mode === null) return true;
      const k = 1 - Math.exp(-dt * 14), ease = (v, to) => (Math.abs(to - v) < 0.002 ? to : v + (to - v) * k);
      for (let i = 0; i <= N; i++) shown[i] = ease(shown[i], target(i));
      needle = ease(needle, mix.score(mode));
      P.size(inVR); draw();
      return true;
    },
  };
  ctx.deck = api;
  return api;
}
