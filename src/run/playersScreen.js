// ---------------------------------------------------------------------------
// playersScreen.js - WHO IS PLAYING? (the name on the title screen): choose a player, make a new one, rename or delete. What it does: run/profiles.js.
//
//   ctx.game.state is 'players' while it is up. ctx.openPlayers() shows it; choosing a player goes back to the title screen.
//   ctx.openPlayers(next): the very first start (run/welcome.js): asks only for your name, then the title screen and next().
//   Arrows / d-pad / stick move, Enter / A / trigger choose, or click / point. Names: ui/nameBoard.js.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { createMenuPanel } from '../ui/menuPanel.js';
import { fontsReady } from '../ui/comic.js';
import { createNameBoard } from '../ui/nameBoard.js';
import { MAX_PLAYERS, NAME_MAX, cleanName } from './profiles.js';

const W = 1280, H = 960, X = 40, GAP = 18;
const PINK = '#ff8af0', GOLD = '#ffe27a', CYAN = '#35e0ff', GREEN = '#5dff8a', DIM = '#7fb6d6', RED = '#ff7a6a';

export function createPlayersScreen({ ship, camera, element, ctx, audio }) {
  const L = CONFIG.launch, game = ctx.game, PF = ctx.profiles;
  let page = 'list', sel = 0, key = '', up = false, note = null, sure = null, first = null;   // sure = the player whose DELETE waits for a second press; first = this is the welcome: what comes after the name

  // --- the buttons: { id, label, sub, col, r, do } ---
  const row = (list, y, h) => { const w = (W - 2 * X - (list.length - 1) * GAP) / list.length; return list.map((b, i) => ({ ...b, r: { x: X + i * (w + GAP), y, w, h } })); };
  function items() {
    if (page === 'name') return board.items();
    const list = PF.list, cw = (W - 2 * X - 2 * GAP) / 3, me = PF.current;
    const cards = list.map((p, i) => ({ id: 'p' + p.id, p, col: p.active ? GREEN : PINK, r: { x: X + (i % 3) * (cw + GAP), y: 130 + Math.floor(i / 3) * 268, w: cw, h: 250 }, do: () => pick(p.id) }));
    const low = [];
    if (!PF.full) low.push({ id: 'new', label: 'NEW PLAYER', col: GREEN, do: create });
    low.push({ id: 'rename', label: 'RENAME', sub: me.name, col: CYAN, do: () => edit(me.name) });
    if (list.length > 1) low.push({ id: 'delete', label: sure === me.id ? 'DELETE FOR GOOD?' : 'DELETE', sub: me.name, col: sure === me.id ? RED : DIM, do: remove });
    low.push({ id: 'back', label: 'TITLE MENU', col: DIM, do: leave });
    return [...cards, ...row(low, 762, 100)];
  }
  const rankOf = (xp) => CONFIG.run.career.ranks.reduce((a, r) => (xp >= r.xp ? r : a)).name;

  // --- what they do ---
  const FULL = { text: 'The browser would not store that. Nothing was changed.', col: RED };
  function leave() { P.mesh.visible = false; up = false; ctx.openTitle(); }
  function pick(id) { if (PF.use(id)) leave(); else note = FULL; }
  function create() {
    const id = PF.add(PF.freeName());
    if (!id || !PF.use(id)) { if (id) PF.remove(id); note = FULL; return; }
    edit(PF.current.name);
  }
  function edit(n) { page = 'name'; board.open(n); sel = 0; }
  let sureAt = 0;
  function remove() {
    const me = PF.current;
    if (sure !== me.id) { sure = me.id; sureAt = performance.now(); note = { text: `${me.name} loses everything: rank, ships, wingmen and any run. Press again to do it.`, col: RED }; return; }
    if (performance.now() - sureAt < 700) { note = { text: 'Take a moment: press once more to delete this player, for good.', col: RED }; return; }   // (a double click is not a yes)
    sure = null;
    const next = PF.list.find((p) => !p.active);
    note = PF.use(next.id) && PF.remove(me.id) ? { text: `${me.name} is gone. Now playing: ${next.name}.`, col: GOLD } : FULL;
    sel = 0;
  }
  // the name on the board is finished
  function named(typed) {
    const n = cleanName(typed), id = PF.current.id;
    if (n && n !== PF.current.name && !PF.rename(id, n)) note = FULL;
    if (first) { const go = first; first = null; leave(); go(); return; }
    page = 'list'; sel = Math.max(0, items().findIndex((b) => b.id === 'p' + id));
  }
  function press(i) {
    const b = items()[i]; if (!b) return;
    audio.start(); audio.select();
    if (b.id !== 'delete') sure = null;
    note = null; sel = i; key = '';
    b.do();
  }
  function choose(i) { if (i === sel) return; sel = i; if (sure) { sure = null; note = null; } audio.select(); }

  const board = createNameBoard({ W, x: X, max: NAME_MAX, active: () => game.state === 'players' && page === 'name', onDone: named, rearm: () => P.rearm(), changed: () => { key = ''; } });
  const hit = (p) => items().findIndex((b) => P.inR(b.r, p));
  const P = createMenuPanel({
    ship, camera, element, W, H, isOpen: () => game.state === 'players',
    onClick: (p) => { const i = hit(p); if (i >= 0) press(i); },
    onHover: (p) => { const i = hit(p); if (i >= 0) choose(i); },
  });
  fontsReady.then(() => { key = ''; });

  // one step in a direction: along the row, or to the closest button of the next row
  function move(dx, dy) {
    const list = items(), mid = (b) => [b.r.x + b.r.w / 2, b.r.y + b.r.h / 2], [x, y] = mid(list[sel]);
    const cost = (b) => { const [a, c] = mid(b), ax = (a - x) * dx, by = (c - y) * dy; return dx ? (Math.abs(c - y) < 5 && ax > 5 ? ax : Infinity) : by > 5 ? by * 100 + Math.abs(a - x) : Infinity; };
    const best = list.reduce((m, b, i) => (cost(b) < cost(list[m]) ? i : m), sel);
    if (best !== sel) choose(best);
  }

  function card(b, on) {
    const { S, g, text } = P, { x, y, w, h } = b.r, p = b.p, sector = p.run === null ? null : CONFIG.run.sectors[p.run];
    S.panel(x, y, w, h, on ? null : b.col, on ? '#3d2a78' : undefined);
    if (on) { g.strokeStyle = GOLD; g.lineWidth = 8; g.strokeRect(x + 2, y + 2, w - 4, h - 4); }
    S.title(p.name, x + 24, y + 50, 48, '#ffffff', 'left', w - 48);
    text(p.active ? 'PLAYING NOW' : 'press to play', x + 24, y + 96, 18, p.active ? GREEN : DIM, 'left', p.active ? 'bold' : 'normal');
    const line = (s, dy, col) => text(s, x + 24, y + dy, S.fit(s, w - 48, 21, 'normal'), col, 'left', 'normal');
    line(`${rankOf(p.xp)}, ${p.xp} XP`, 140, PINK);
    line(`${p.runs} run${p.runs === 1 ? '' : 's'}, ${p.victories} Core win${p.victories === 1 ? '' : 's'}`, 172, '#d6ecfa');
    line(sector ? `Now in ${sector.name || 'sector ' + (p.run + 1)}` : 'No run in progress', 204, sector ? GOLD : '#9fc0d2');
  }
  function draw() {
    const list = items(); sel = Math.min(sel, list.length - 1);
    const k = JSON.stringify([page, sel, note, board.name, board.fresh, !!first, list.map((b) => [b.label, b.sub, b.p])]);
    if (k === key) return;
    key = k;
    const { S } = P;
    S.page('patchbay'); S.heading(first ? 'WELCOME, PILOT' : page === 'name' ? 'YOUR NAME' : 'WHO IS PLAYING?', 44, 60, 78, 'left', 640, 'pink');
    S.note(first ? 'What is your name? Point at the letters, or type' : page === 'name' ? 'Pick the letters, or type them' : `Up to ${MAX_PLAYERS} players, each with their own campaign`, W - 36, 62, first ? 30 : 20, 'right', 660);
    if (page === 'name') board.draw(P);
    if (note) S.note(note.text, W / 2, 705, 24);
    list.forEach((b, i) => { if (b.p) card(b, i === sel); else P.button(b.r, b.label, b.sub, i === sel, b.col); });
    S.note(page === 'name' ? 'Arrows / stick: move   |   Enter / A / trigger: choose   |   Esc / B: done' : 'Arrows / stick: move   |   Enter / A / trigger: choose   |   Esc / B: title menu   |   or click', W / 2, 916, 17);
    P.flush();
  }

  ctx.openPlayers = (welcome = null) => {
    game.state = 'players'; page = 'list'; note = null; sure = null; key = ''; up = true; first = welcome;
    sel = Math.max(0, items().findIndex((b) => b.p && b.p.active));
    if (first) edit(PF.current.name);
    P.rearm(); P.mesh.visible = true; ctx.entities.emit('menuOpen', {});
  };
  ctx.playersScreen = { get page() { return page; }, get name() { return board.name; }, get note() { return note && note.text; }, get sel() { const b = items()[sel]; return b && b.id; }, ids: () => items().map((b) => b.id), press: (id) => press(items().findIndex((b) => b.id === id)) };   // (for the tests)

  return {
    pointerTarget: P.pointerTarget,
    // Every frame: returns true while this screen owns the controls.
    update(dt, inVR) {
      if (game.state !== 'players') { if (up) { up = false; P.mesh.visible = false; } return false; }
      const inp = P.input(ctx.controls, inVR);
      if (inp.back) { audio.select(); if (page === 'name') board.done(); else leave(); return true; }
      if (inp.x) move(inp.x, 0); else if (inp.y) move(0, inp.y);
      if (inp.ok) { press(sel); if (game.state !== 'players') return true; }
      P.size(inVR); draw();
      return true;
    },
  };
}
