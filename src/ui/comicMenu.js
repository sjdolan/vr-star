// ---------------------------------------------------------------------------
// comicMenu.js - the look every menu shares: a page of a comic (rays, printed dots, an ink frame), dark ink-edged panels for the small
// print, big inked headings and caption-box buttons. Built from the drawing kit in comic.js.
//
//   const S = createComicMenu(g, W, H);      g = the menu's canvas context
//   S.page('lobby')                          the background (PAGES below, or a sector owner's name); painted once and kept
//   S.panel(x, y, w, h, edge, fill)          a dark panel; edge = the colour of the line inside its ink frame
//   S.shade(color, share)                    a fill for a panel: its dark with a share of a colour in it
//   S.heading(str, x, y, px, align, maxW, tone)   tone 'gold' | 'pink' | 'green' | 'red' | 'white'
//   S.title(str, x, y, px, color, align, maxW)     the same lettering, flat, inside a panel; returns its width
//   S.note(str, x, y, px, align, maxW)       one line on a cream strip, for words that sit on the page itself
//   S.button(r, label, { sub, on, tint, usable, px })   tint = a colour to wash the cream with
//   S.text / S.rrect / S.font / S.fit        the plain pieces (panels have nearly square corners, like comic panels)
// ---------------------------------------------------------------------------
import { INK, LETTERS, SPEECH, rays, dots, inked } from './comic.js';

const PAPER = '#fffbe8', CHOSEN = '#ffe93b', DARK = '#17102e';
// ground, rays, dots
export const PAGES = {
  lobby: ['#ff3b6b', '#ffc72e', '#7a1fb8'], pause: ['#1f3f9a', '#19b5d8', '#7a1fb8'], sound: ['#7a1fb8', '#ff6fc4', '#ffe93b'],
  patchbay: ['#4a1f9a', '#c04ae0', '#ff3b9a'], hangar: ['#1b52cf', '#8a5cf0', '#ffc72e'], shop: ['#ffc72e', '#ff8a2a', '#d8344a'], dock: ['#2f8f4a', '#7de06a', '#ffe93b'],
  reward: ['#19a0c8', '#7fe0f0', '#ff3b9a'], contact: ['#4a1f9a', '#8a5cf0', '#ffc72e'],
  win: ['#2f9a3a', '#c8f04a', '#ffc72e'], lose: ['#8a1230', '#ff4a4a', '#2a0a3a'], fail: ['#d8561a', '#ffb03a', '#7a1fb8'],
  collective: ['#ff3b6b', '#ffc72e', '#7a1fb8'], syndicate: ['#3f8f2a', '#9dff3a', '#e0641e'], choir: ['#4a1f9a', '#b070ff', '#ffc93a'], authority: ['#1f3f9a', '#5f9aff', '#ffffff'],
};
const TONES = { gold: ['#ffe93b', '#ff9a1f'], pink: ['#ff9ad8', '#ee1477'], green: ['#e4ff8a', '#4ec21a'], red: ['#ff9a7a', '#e81a2a'] };

function wash(color) {   // the cream of a button with a little of a colour in it
  const c = /^#([0-9a-f]{6})$/i.exec(color || ''); if (!c) return PAPER;
  const v = parseInt(c[1], 16), mix = (a, b) => Math.round(a * 0.38 + b * 0.62);
  return `rgb(${mix(v >> 16, 255)},${mix((v >> 8) & 255, 251)},${mix(v & 255, 232)})`;
}

// the dark of a panel with a little of a colour in it (share: 0 to 1)
function shade(color, share) {
  const at = (c, i) => parseInt(c.slice(i, i + 2), 16);
  return `rgb(${[1, 3, 5].map((i) => Math.round(at(DARK, i) * (1 - share) + at(color, i) * share)).join(',')})`;
}

export function createComicMenu(g, W, H) {
  const back = document.createElement('canvas'), more = g.canvas.width / W; back.width = W * more; back.height = H * more;   // (as sharp as the menu itself)
  const b = back.getContext('2d'); b.scale(more, more);
  let painted = '';
  const font = (px, weight = 'bold') => `${weight} ${px}px ${SPEECH}`;
  const rrect = (x, y, w, h, r) => { r = Math.max(0, Math.min(r, 5, w / 2, h / 2)); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const text = (s, x, y, px, color, align = 'center', weight = 'bold', maxW = undefined) => { g.font = font(px, weight); g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y, maxW); };
  // the biggest size, from px down, at which the words fit in w
  const fit = (s, w, px, weight = 'bold', least = 12) => { for (; px > least; px--) { g.font = font(px, weight); if (g.measureText(s).width <= w) break; } return px; };
  const letters = (s, w, px) => { g.font = `${px}px ${LETTERS}`; const m = g.measureText(s).width; if (m > w) px *= w / m; g.font = `${px}px ${LETTERS}`; return px; };

  return {
    font, rrect, text, fit, shade,
    page(name) {
      const P = PAGES[name] || PAGES.lobby;
      if (painted !== P[0] + P[1]) {
        painted = P[0] + P[1];
        const cx = W / 2, cy = H * 0.44, near = Math.min(W, H) * 0.36;
        b.fillStyle = P[0]; b.fillRect(0, 0, W, H); rays(b, cx, cy, P[1], 26, W * 1.2);
        dots(b, 0, 0, W, H, 16, P[2], (x, y) => (Math.hypot(x - cx, y - cy) - near) / (W * 0.42));
        b.strokeStyle = INK; b.lineWidth = 14; b.lineJoin = 'miter'; b.strokeRect(7, 7, W - 14, H - 14);
      }
      g.clearRect(0, 0, W, H); g.drawImage(back, 0, 0, W, H);
    },
    panel(x, y, w, h, edge = null, fill = DARK) {
      g.fillStyle = INK; g.fillRect(x + 7, y + 7, w, h);
      g.fillStyle = fill; g.fillRect(x, y, w, h);
      g.lineJoin = 'miter';
      if (edge) { g.strokeStyle = edge; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, w - 10, h - 10); }
      g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(x, y, w, h);
    },
    heading(str, x, y, px, align = 'center', maxW = W - 80, tone = 'gold') {
      g.save();
      if (tone === 'white') {   // (small print: no white inner line, which closes the letters up)
        px = letters(str, maxW, px); g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = px * 0.24;
        g.strokeText(str, x + px * 0.05, y + px * 0.06); g.strokeText(str, x, y); g.fillStyle = '#ffffff'; g.fillText(str, x, y); g.restore(); return;
      }
      g.textAlign = align; inked(g, str, x, y, px, ...TONES[tone], maxW); g.restore();
    },
    // the same lettering, flat, for names and headings inside a panel
    title(str, x, y, px, color = '#ffffff', align = 'left', maxW = W) { letters(str, maxW, px); g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(str, x, y); return g.measureText(str).width; },
    note(str, x, y, px = 20, align = 'center', maxW = W - 90) {
      px = fit(str, maxW - px * 1.4, px, 'normal', 11);
      const w = g.measureText(str).width + px * 1.4, h = px * 1.6, left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
      g.fillStyle = INK; g.fillRect(left + 4, y - h / 2 + 4, w, h); g.fillStyle = PAPER; g.fillRect(left, y - h / 2, w, h);
      g.strokeStyle = INK; g.lineWidth = 3; g.lineJoin = 'miter'; g.strokeRect(left, y - h / 2, w, h);
      text(str, left + w / 2, y + 1, px, INK, 'center', 'normal');
    },
    button(r, label, { sub = '', on = false, tint = null, usable = true, px = 60 } = {}) {
      const cx = r.x + r.w / 2, drop = Math.min(8, r.h * 0.11);
      g.fillStyle = INK; g.fillRect(r.x + drop, r.y + drop, r.w, r.h);
      g.fillStyle = !usable ? '#b9b2a2' : on ? CHOSEN : wash(tint); g.fillRect(r.x, r.y, r.w, r.h);
      g.strokeStyle = INK; g.lineWidth = on ? 8 : 4; g.lineJoin = 'miter'; g.strokeRect(r.x, r.y, r.w, r.h);
      if (on) { g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.strokeRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12); }
      g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
      letters(label, r.w - 26, Math.min(px, r.h * (sub ? 0.5 : 0.62)));
      g.fillText(label, cx, r.y + r.h * (sub ? 0.36 : 0.53));
      if (sub) text(sub, cx, r.y + r.h * 0.77, fit(sub, r.w - 24, Math.min(25, r.h * 0.27), 'normal', 10), INK, 'center', 'normal');
    },
  };
}
