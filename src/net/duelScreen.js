// ---------------------------------------------------------------------------
// duelScreen.js - the TWO PLAYERS screen (title screen): host a game (it shows a 4-digit code), or join one by typing its code.
//   The host chooses: a DUEL, or SIDE BY SIDE against the AI.
//
//   ctx.game.state is 'duel' while it is up. ctx.openDuel() shows it; it comes back by itself after a match, still connected, for a rematch.
//   Arrows / d-pad / stick move, Enter / A / trigger choose, or click / point. A keyboard can type the code too.
//   What happens behind it: duel.js.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { MAPS } from '../maps.js';
import { createMenuPanel } from '../ui/menuPanel.js';
import { fontsReady } from '../ui/comic.js';

const W = 1280, H = 960, X = 60;

export function createDuelScreen({ ship, camera, element, ctx, audio }) {
  const L = CONFIG.launch, D = ctx.duel, C = CONFIG.net.coop, game = ctx.game;
  let page = 'pick', sel = 0, typed = '', key = '', up = false;

  const where = () => (D.phase === 'lobby' ? (D.guest ? 'guest' : 'host') : D.phase === 'calling' ? (D.guest ? 'joining' : 'host') : page);
  const box = (id, x, y, w, h) => ({ id, r: { x, y, w, h } });
  const back = box('back', X, 860, 300, 70);
  const pad = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'join'].map((id, i) => box(id, 340 + (i % 3) * 205, 400 + Math.floor(i / 3) * 110, 190, 96));
  const half = (W - 2 * X - 20) / 2;
  const third = (W - 2 * X - 40) / 3;
  const PAGES = {
    pick: [box('host', X, 330, half, 220), box('join-page', X + half + 20, 330, half, 220), back],
    join: [...pad, back],
    joining: [back],
    host: [box('mode', X, 510, W - 2 * X, 90), box('ship', X, 620, third, 90), box('map', X + third + 20, 620, third, 90), box('track', X + 2 * third + 40, 620, third, 90), box('lives', X, 730, W - 2 * X, 90), back, box('start', X + 320, 860, W - 2 * X - 320, 70)],
    guest: [box('ship', X, 520, W - 2 * X, 90), back],
  };
  const co = (s) => s.mode === 'coop';
  PAGES.coop = PAGES.host.flatMap((e) => (e.id === 'lives' ? [box('wingmen', X, 730, half, 90), box('foes', X + half + 20, 730, half, 90)] : [e]));
  const items = () => PAGES[where() === 'host' && co(D.setup) ? 'coop' : where()];
  const hit = (p) => items().findIndex((e) => P.inR(e.r, p));
  const P = createMenuPanel({
    ship, camera, element, W, H, distance: L.panelDistance, widthDeg: L.panelWidthDeg, isOpen: () => game.state === 'duel',
    onClick: (p) => { const i = hit(p); if (i >= 0) { sel = i; choose(); } },
    onHover: (p) => { const i = hit(p); if (i >= 0) sel = i; },
  });
  fontsReady.then(() => { key = ''; });

  function move(dx, dy) {   // to the closest button that way
    const list = items(), mid = (e) => [e.r.x + e.r.w / 2, e.r.y + e.r.h / 2], [x, y] = mid(list[sel]);
    const cost = (e) => { const [a, b] = mid(e), ax = (a - x) * dx, by = (b - y) * dy; return dx ? (Math.abs(b - y) < 5 && ax > 5 ? ax : Infinity) : by > 5 ? by * 100 + Math.abs(a - x) : Infinity; };
    const best = list.reduce((m, e, i) => (cost(e) < cost(list[m]) ? i : m), sel);
    if (best !== sel) { sel = best; audio.select(); }
  }
  const next = (list, now) => list[(list.indexOf(now) + 1) % list.length];
  function type(ch) {
    if (ch === 'del') typed = typed.slice(0, -1); else if (typed.length < 4) typed += ch;
    if (typed.length === 4) sel = items().findIndex((e) => e.id === 'join');
  }
  function goBack() {
    if (where() === 'pick') { P.mesh.visible = false; ctx.openTitle(); return; }
    const was = where(); D.leave(); page = was === 'joining' ? 'join' : 'pick'; sel = 0;
  }
  function choose() {
    const e = items()[sel]; if (!e) return;
    audio.start(); audio.select();
    if (e.id === 'back') goBack();
    else if (e.id === 'host') { D.host(); sel = 0; }
    else if (e.id === 'join-page') { page = 'join'; typed = ''; D.note = ''; sel = 0; }
    else if (e.id === 'join') { if (typed.length === 4) { D.join(typed); sel = 0; } }
    else if (e.id === 'ship') D.setShip(next(CONFIG.net.ships, D.myShip));
    else if (e.id === 'map') D.change({ map: next(D.MAP_IDS, D.setup.map) });
    else if (e.id === 'track') D.change({ track: D.setup.track + 1 < ctx.rhythm.tracks.length ? D.setup.track + 1 : -1 });
    else if (e.id === 'mode') D.change({ mode: co(D.setup) ? 'duel' : 'coop' });
    else if (e.id === 'wingmen') D.change({ wingmen: (D.setup.wingmen + 1) % (C.wingmenMax + 1) });
    else if (e.id === 'foes') D.change({ foes: D.setup.foes < C.foesMax ? D.setup.foes + 1 : C.foesMin });
    else if (e.id === 'lives') D.change({ lives: (D.setup.lives % CONFIG.match.livesMax) + 1 });
    else if (e.id === 'start') { if (D.canStart) { P.mesh.visible = false; D.start(); } }
    else type(e.id);
  }
  window.addEventListener('keydown', (e) => {
    if (game.state !== 'duel' || where() !== 'join' || e.repeat) return;
    const d = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (d) type(d[1]); else if (e.code === 'Backspace') type('del');
  });

  const name = (id) => CONFIG.factions.collective.names[id] || CONFIG.classes.list[id].label;
  const song = (i) => (i < 0 ? 'SURPRISE ME' : ctx.rhythm.tracks[i].name.toUpperCase());
  function draw() {
    const at = where(), T = D.them, S = P.S, ms = Math.round(D.ping);
    if (sel >= items().length) sel = 0;
    const k = [at, sel, typed, D.code, D.note, D.myShip, JSON.stringify(D.setup), JSON.stringify(T), D.wins, Math.round(ms / 5)].join('|');
    if (k === key) return;
    key = k;
    S.page('lobby'); S.heading('TWO PLAYERS', W / 2, 74, 96);
    const lead = (big, small) => { S.panel(X, 150, W - 2 * X, 330, '#ffe93b'); S.title(big, W / 2, 250, 76, '#ffe93b', 'center', W - 2 * X - 60); small.forEach((s, i) => P.text(s, W / 2, 330 + i * 44, 28, '#ffffff', 'center', 'normal', W - 2 * X - 60)); };
    if (at === 'pick') {
      S.note(D.note || 'Duel another player, or fight the AI side by side. One hosts, the other joins.', W / 2, 200, 28);
      S.note('The host\'s machine does the AI\'s thinking: best with the PC as the host and the Quest joining.', W / 2, 640, 26);
    } else if (at === 'join') {
      S.panel(340, 150, 600, 200, '#ffe93b'); S.title(typed.padEnd(4, '-').split('').join(' '), W / 2, 235, 120, '#ffe93b', 'center'); P.text(D.note || 'Type the code the host sees', W / 2, 322, 24, '#ffffff', 'center', 'normal', 570);
    } else if (at === 'joining') lead('CALLING ' + (D.code || typed), ['Looking for the host. This can take a few seconds.']);
    else {
      const score = D.wins[0] + D.wins[1] ? `Won ${D.wins[0]}, lost ${D.wins[1]}${co(D.guest && T && T.setup ? T.setup : D.setup) ? ' together' : ''}` : '', line = T ? `Connected (${ms} ms there and back). The other player flies: ${name(T.ship)}` : '';
      if (at === 'guest') { const s = (T && T.setup) || D.setup; lead('CONNECTED', [D.note || `Pick your ship. The host starts the ${co(s) ? 'fight' : 'duel'}.`, `${co(s) ? 'SIDE BY SIDE' : 'DUEL'}  |  ${MAPS[s.map].label}  |  ${song(s.track)}  |  ${co(s) ? `${s.wingmen} ${s.wingmen === 1 ? 'WINGMAN' : 'WINGMEN'}, ${s.foes} ENEMIES` : `${s.lives} ${s.lives === 1 ? 'LIFE' : 'LIVES'} EACH`}`, score || line]); }
      else if (T) lead(T.back ? 'READY TO START' : 'ONE MOMENT', [D.note || 'The other player is here.', line, score]);
      else { lead(D.code ? 'CODE  ' + D.code.split('').join(' ') : 'GETTING A CODE', ['On the other machine: TWO PLAYERS, then JOIN, and type this code.', 'Waiting for the other player...']); }
    }
    items().forEach((e, i) => {
      const on = i === sel, b = (label, o = {}) => S.button(e.r, label, { on, px: 46, ...o });
      if (e.id === 'host') b('HOST', { px: 96, sub: 'pick the arena and song, get a code' });
      else if (e.id === 'join-page') b('JOIN', { px: 96, sub: 'type the host\'s code' });
      else if (e.id === 'mode') b(co(D.setup) ? 'SIDE BY SIDE' : 'DUEL', { sub: co(D.setup) ? 'both of you against the AI; shot down, you take over a wingman' : 'one against one' });
      else if (e.id === 'wingmen') b(String(D.setup.wingmen), { sub: 'AI wingmen' });
      else if (e.id === 'foes') b(String(D.setup.foes), { sub: 'enemies' });
      else if (e.id === 'ship') b(name(D.myShip), { sub: 'your ship' });
      else if (e.id === 'map') b(MAPS[D.setup.map].label, { sub: 'arena' });
      else if (e.id === 'track') b(song(D.setup.track), { sub: 'song' });
      else if (e.id === 'lives') b(String(D.setup.lives), { sub: 'lives each' });
      else if (e.id === 'start') b('START', { tint: '#4ec21a', usable: D.canStart });
      else if (e.id === 'join') b('JOIN', { tint: '#4ec21a', usable: typed.length === 4 });
      else if (e.id === 'back') b(at === 'pick' || at === 'join' ? 'BACK' : 'LEAVE');
      else b(e.id === 'del' ? 'DELETE' : e.id, { px: e.id === 'del' ? 46 : 64 });
    });
    P.flush();
  }

  ctx.openDuel = () => { page = 'pick'; sel = 0; D.note = ''; game.state = 'duel'; };
  return {
    pointerTarget: P.pointerTarget,
    get where() { return where(); }, get items() { return items(); }, get sel() { return items()[sel]; },
    // Every frame: returns true while this screen owns the controls.
    update(dt, inVR) {
      const on = game.state === 'duel';
      if (on !== up) { up = on; P.mesh.visible = on; if (on) { key = ''; P.rearm(); } }
      if (!on) return false;
      const inp = P.input(ctx.controls, inVR);
      if (inp.back) { audio.select(); goBack(); return true; }
      if (inp.y) move(0, inp.y); else if (inp.x) move(inp.x, 0);
      if (inp.ok) { choose(); return true; }
      P.size(inVR); draw();
      return true;
    },
  };
}
