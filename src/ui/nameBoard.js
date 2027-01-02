// ---------------------------------------------------------------------------
// nameBoard.js - typing a name, for any menu: a board of letters (pointer, stick or pad, so it works in VR), or a real keyboard.
//
//   const B = createNameBoard({ W, x, max, active, onDone, rearm, changed })
//     W, x       width of the menu's canvas and its side margin (made for 1280 x 960)
//     active()   is the board up? (only then does it take the keyboard)
//     onDone(name)   DONE was chosen: the name as typed, perhaps empty    rearm()   the menu panel's P.rearm
//     changed()  something to draw again
//   B.open(name)   start with this name; the first letter typed replaces it
//   B.items()      its buttons { id, label, col, r, do }: the menu moves between them and presses them like its own
//   B.draw(P)      the line with the name    B.done()   finish (for Esc / B)
//   B.name   B.fresh (nothing typed yet)
// ---------------------------------------------------------------------------
const KEYS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'], COLS = 9, GAP = 18;
const GOLD = '#ffe27a', CYAN = '#35e0ff', GREEN = '#5dff8a', DIM = '#7fb6d6';

export function createNameBoard({ W, x: X, max, active, onDone, rearm = () => {}, changed = () => {} }) {
  let name = '', fresh = false, typing = false;   // fresh = the name is still the old one: the first letter replaces it
  function letter(c) { if (fresh) name = ''; fresh = false; if (name.length < max && !(c === ' ' && (!name || name.endsWith(' ')))) name += c; }
  function rub() { name = fresh ? '' : name.slice(0, -1); fresh = false; }
  function done() { onDone(name); }

  const w = (W - 2 * X - (COLS - 1) * 12) / COLS, lw = (W - 2 * X - 2 * GAP) / 3;
  const buttons = [
    ...KEYS.map((c, i) => ({ id: 'k' + c, label: c, col: CYAN, r: { x: X + (i % COLS) * (w + 12), y: 306 + Math.floor(i / COLS) * 96, w, h: 84 }, do: () => letter(c) })),
    ...[['space', 'SPACE', DIM, () => letter(' ')], ['del', 'DELETE LETTER', DIM, rub], ['done', 'DONE', GREEN, done]].map(([id, label, col, run], i) => ({ id, label, col, r: { x: X + i * (lw + GAP), y: 720, w: lw, h: 90 }, do: run })),
  ];

  // a real keyboard: those keys must not reach the rest of the game (B would change the look, W A S D would move the choice)
  window.addEventListener('keydown', (e) => {
    if (!active() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^Arrow/.test(e.code)) { typing = false; return; }
    const k = e.key || '';
    if (/^[a-z0-9 -]$/i.test(k)) { typing = true; letter(k.toUpperCase()); }
    else if (k === 'Backspace') { typing = true; rub(); }
    else if (k === 'Enter' && typing) { done(); rearm(); }
    else return;
    e.preventDefault(); e.stopImmediatePropagation(); changed();
  }, true);

  return {
    get name() { return name; }, get fresh() { return fresh; },
    open(n) { name = n; fresh = true; typing = false; },
    items: () => buttons,
    done,
    draw({ S, g }) {
      S.panel(X, 130, W - 2 * X, 140, GOLD);
      g.globalAlpha = fresh ? 0.55 : 1; S.title(name + (fresh || name.length >= max ? '' : '_'), W / 2, 204, 90, '#ffffff', 'center', W - 200); g.globalAlpha = 1;
    },
  };
}
