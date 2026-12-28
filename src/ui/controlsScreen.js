// ---------------------------------------------------------------------------
// controlsScreen.js - CONTROLS: which button does what, on the Quest controllers and on the Xbox pad, each on a page of its own.
//
//   ctx.controlsScreen.open(onClose)   from the settings and the pause menu (both wait while it is up)
//   main.js calls update() every frame before the pause menu; true = it owns the controls and the game stands still.
// Choose an action, then press the button you want for it. Without that controller in your hands (the Quest page on a PC, say) pick
// the button from the list instead. A button that already had a job swaps places with the old one, so nothing is left without a button.
// HANDS-ON FLYING (Quest) has a layout of its own, shown while it is on. The layouts themselves: src/input/bindings.js.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { createMenuPanel } from './menuPanel.js';
import { fontsReady } from './comic.js';
import { bindings, LAYOUTS } from '../input/bindings.js';

const W = 1280, H = 960, X = 50, COLS = 3, GAP = 20, BW = (W - 2 * X - GAP * (COLS - 1)) / COLS, BH = 88, WAIT = 10;   // WAIT = seconds to press a button in the headset
const CYAN = '#35e0ff', PINK = '#ff8af0', GOLD = '#ffe27a', GREEN = '#5dff8a', DIM = '#7fb6d6';

export function createControlsScreen({ ship, camera, element, ctx, audio }) {
  let open = false, tab = 'pad', sel = 0, picking = null, left = 0, held = {}, note = '', key = '', done = () => {}, vr = false;
  const layout = () => (tab === 'pad' ? 'pad' : bindings.vr);
  // Is the controller of this page the one in your hands? Then pressing a button on it is enough.
  const live = () => (vr ? tab === 'quest' : tab === 'pad' && !!ctx.controls.padHeld);

  const cell = (i, y, w = BW) => ({ x: X + (i % COLS) * (BW + GAP), y: y + Math.floor(i / COLS) * (BH + 14), w, h: BH });
  function items() {
    const id = layout(), L = LAYOUTS[id], sw = bindings.option(id, 'swap'), inv = bindings.option(id, 'invert'), hands = id === 'hands';
    if (picking) return Object.keys(L.buttons).map((b, i) => ({
      id: b, r: { x: X + (i % 4) * 298, y: 250 + Math.floor(i / 4) * 116, w: 280, h: 98 }, label: L.buttons[b][0],
      sub: bindings.action(id, b) ? bindings.title(id, bindings.action(id, b)) : 'nothing yet', tint: bindings.action(id, b) === picking ? GOLD : CYAN, do: () => bind(b),
    }));
    const out = [
      { id: 'tab-quest', r: { x: 640, y: 34, w: 280, h: 84 }, label: 'QUEST', tint: tab === 'quest' ? GOLD : DIM, lit: tab === 'quest', do: () => turn('quest') },
      { id: 'tab-pad', r: { x: 940, y: 34, w: 280, h: 84 }, label: 'XBOX PAD', tint: tab === 'pad' ? GOLD : DIM, lit: tab === 'pad', do: () => turn('pad') },
    ];
    let k = 0;
    if (tab === 'quest') out.push({ id: 'hands', r: cell(k++, 150), label: `HANDS-ON FLYING: ${bindings.handsOn ? 'ON' : 'OFF'}`, sub: hands ? 'Hold a trigger to grip the stick or throttle' : 'Fly by holding the cockpit stick and throttle', tint: PINK, do: () => { bindings.handsOn = !bindings.handsOn; } });
    out.push(hands
      ? { id: 'swap', r: cell(k++, 150), label: `THRUSTERS: ${sw ? 'RIGHT' : 'LEFT'} STICK`, sub: 'The thumbstick that slides the ship', tint: PINK, do: () => bindings.toggle(id, 'swap') }
      : { id: 'swap', r: cell(k++, 150), label: `STEER: ${sw ? 'LEFT' : 'RIGHT'} STICK`, sub: 'The other one: throttle and roll', tint: PINK, do: () => bindings.toggle(id, 'swap') });
    out.push({ id: 'invert', r: cell(k++, 150), label: `PULL BACK: NOSE ${inv ? 'DOWN' : 'UP'}`, sub: inv ? 'Push forward: nose up' : 'Push forward: nose down', tint: PINK, do: () => bindings.toggle(id, 'invert') });
    L.actions.forEach(([a, label], i) => out.push({ id: a, r: cell(i, 266), label, sub: bindings.short(id, a), tint: CYAN, do: () => pick(a) }));
    out.push({ id: 'reset', r: { x: X, y: 790, w: 580, h: 84 }, label: 'BACK TO NORMAL', sub: 'Every button on this page as it came', tint: DIM, usable: !bindings.isStandard(id), do: () => { bindings.reset(id); note = 'As it came'; } });
    out.push({ id: 'done', r: { x: X + 600, y: 790, w: 580, h: 84 }, label: 'DONE', sub: 'Your controls are saved', tint: GREEN, do: close });
    return out;
  }
  const hit = (p) => items().findIndex((b) => P.inR(b.r, p));
  const P = createMenuPanel({
    ship, camera, element, W, H, distance: CONFIG.launch.panelDistance * 0.9, widthDeg: CONFIG.launch.panelWidthDeg, order: 5010,
    isOpen: () => open && !(picking && vr && live()),   // (waiting for a button in the headset: the trigger is one of them, not a click)
    onClick: (p) => { const i = hit(p); if (i >= 0) { sel = i; press(); } },
    onHover: (p) => { const i = hit(p); if (i >= 0) sel = i; },
  });
  fontsReady.then(() => { key = ''; });

  function turn(t) { tab = t; note = ''; }
  function buttonsDown() {
    const c = ctx.controls, src = vr ? c.xr : null, out = {};
    for (const b of Object.keys(LAYOUTS[vr ? 'quest' : 'pad'].buttons)) out[b] = vr ? !!src && (b === 'lg' || b === 'rg' ? src[b] > 0.6 : !!src[b]) : !!c.padHeld && !!c.padHeld(b);
    return out;
  }
  function pick(action) { picking = action; left = WAIT; held = buttonsDown(); note = ''; sel = Math.max(0, items().findIndex((b) => b.tint === GOLD)); P.rearm(); }
  function leave() { const a = picking; picking = null; sel = items().findIndex((b) => b.id === a); P.rearm(); }
  function bind(button) {
    const id = layout(), action = picking, moved = bindings.set(id, action, button);
    note = `${bindings.title(id, action)} is ${bindings.short(id, action)}${moved ? `, ${bindings.title(id, moved)} is now ${bindings.short(id, moved)}` : ''}`;
    leave();
  }
  function close() { open = false; picking = null; P.mesh.visible = false; done(); }
  function press() { const b = items()[sel]; if (!b || b.usable === false) return; audio.start(); audio.select(); note = ''; b.do(); }

  // The nearest button that way (the rows do not all have the same number of buttons).
  function move(dx, dy) {
    const list = items(), at = (b) => [b.r.x + b.r.w / 2, b.r.y + b.r.h / 2], [cx, cy] = at(list[sel]);
    let best = -1, bd = Infinity;
    list.forEach((b, i) => {
      const [x, y] = at(b), along = (x - cx) * dx + (y - cy) * dy, off = Math.abs((x - cx) * dy) + Math.abs((y - cy) * dx);
      if (along < 20 || (dx && off > 40)) return;
      const d = along * (dy ? 3 : 1) + off; if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0) { sel = best; audio.select(); }
  }

  function draw() {
    const id = layout(), list = items(), k = [tab, id, sel, picking, note, picking && live() && vr ? Math.ceil(left) : '', live(), ...list.map((b) => b.label + b.sub + b.usable)].join('|');
    if (k === key) return;
    key = k;
    const S = P.S;
    S.page('sound');
    if (picking) {
      S.heading(bindings.title(id, picking), X, 78, 92, 'left', W - 2 * X, 'gold');
      S.note(live() ? 'Press the button you want for it' : 'Choose the button you want for it', X, 160, 34, 'left', W - 2 * X);
      S.note(vr && live() ? `Or wait: it stays as it is in ${Math.ceil(left)}` : 'Esc: leave it as it is', X, 212, 22, 'left', W - 2 * X);
    } else S.heading('CONTROLS', X, 78, 96, 'left', 560, 'gold');
    list.forEach((b, i) => { S.button(b.r, b.label, { sub: b.sub, on: i === sel, tint: b.tint, usable: b.usable !== false, px: 44 }); if (b.lit) { P.g.fillStyle = '#ee1477'; P.g.fillRect(b.r.x + 14, b.r.y + b.r.h - 16, b.r.w - 28, 7); } });
    if (!picking) S.note(note || (tab === 'quest' ? 'Choose one, then press its new button.  Both stick clicks: recentre.  EJECT: grip the striped handle overhead and pull down' : 'Choose one, then press its new button.  EJECT: always hold LB + RB'), W / 2, 908, 21);
    P.flush();
  }

  const api = {
    get isOpen() { return open; }, get tab() { return tab; }, get picking() { return picking; }, get note() { return note; },
    get sel() { return items()[sel].id; }, rects: () => items().map((b) => ({ id: b.id, label: b.label, sub: b.sub, r: b.r })),   // (for the tests)
    pointerTarget: P.pointerTarget,
    open(onClose = () => {}) { done = onClose; open = true; picking = null; vr = !!ctx.controls.vr; tab = vr ? 'quest' : 'pad'; note = ''; key = ''; sel = items().findIndex((b) => b.id === (vr ? 'hands' : 'fire')); P.rearm(); P.mesh.visible = true; },
    update(dt, controls, inVR) {
      if (!open) return false;
      vr = inVR;
      const inp = P.input(controls, inVR);
      if (picking) {
        if (live()) {
          const now = buttonsDown(), b = Object.keys(now).find((n) => now[n] && !held[n]); held = now;
          if (b) { audio.select(); if (LAYOUTS[layout()].buttons[b]) bind(b); }   // (hands-on: the triggers are your grip, they cannot be given another job)
          else if (vr && (left -= dt) <= 0) leave();
          else if (!vr) keys(inp);
        } else keys(inp);
      } else keys(inp);
      if (open) { P.size(inVR); draw(); }
      return true;
    },
  };
  function keys(inp) {
    if (inp.back) { audio.select(); if (picking) leave(); else close(); return; }
    if (inp.x) move(inp.x, 0); else if (inp.y) move(0, inp.y);
    if (inp.ok) press();
  }
  ctx.controlsScreen = api;
  return api;
}
