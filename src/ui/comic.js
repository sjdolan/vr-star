// ---------------------------------------------------------------------------
// comic.js - the pop-art drawing kit shared by the title cover, the story pages and the comic hits. It only draws on 2D canvases.
//
//   INK, LETTERS (big inked lettering), SPEECH (balloons and captions)   colours and font families
//   fontsReady                              a promise: redraw once it resolves (until then the fallback fonts are used)
//   rays / dots / burst / inked / caption / balloon / button             the pieces, each takes the canvas context first
//
// Bangers (title/bangers.woff2) and Comic Neue (comic/comic-neue-bold.woff2) are both free under the Open Font License.
// ---------------------------------------------------------------------------
import lettersUrl from './title/bangers.woff2?inline';
import speechUrl from './comic/comic-neue-bold.woff2?inline';

export const INK = '#0d0716';
export const LETTERS = 'Bangers, "Arial Black", Impact, sans-serif';
export const SPEECH = '"Comic Neue", system-ui, "Segoe UI", sans-serif';

const load = (name, url) => new FontFace(name, `url(${url})`).load().then((f) => document.fonts.add(f)).catch(() => {});
export const fontsReady = Promise.all([load('Bangers', lettersUrl), load('Comic Neue', speechUrl)]);

export function rays(g, cx, cy, color, n = 26, reach = 1700) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.07, w = Math.PI / n / 2;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + reach * Math.cos(a - w), cy + reach * Math.sin(a - w)); g.lineTo(cx + reach * Math.cos(a + w), cy + reach * Math.sin(a + w)); g.fill();
  }
}
// Printed dots over a box; size(x, y) = 0 (none) .. 1 (touching)
export function dots(g, x0, y0, w, h, step, color, size) {
  g.fillStyle = color; g.beginPath();
  for (let j = 0; j * step <= h + step; j++) for (let i = 0; i * step <= w + step; i++) {
    const x = x0 + i * step + (j % 2) * step / 2, y = y0 + j * step, r = Math.min(1, size(x, y)) * step * 0.54;
    if (r > 0.6) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); }
  }
  g.fill();
}
// A jagged star; the same seed gives the same shape, so an ink one can sit behind a coloured one.
export function burst(g, x, y, r1, r2, points, color, seed = 7) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.beginPath();
  for (let i = 0; i < points * 2; i++) { const r = (i % 2 ? r1 : r2) * (0.88 + 0.24 * rnd()), a = (i / points) * Math.PI; g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); }
  g.closePath(); g.fillStyle = color; g.fill();
}
// Big letters with an ink outline, a white line inside it and a two-colour fill. Shrinks to fit maxW. Uses the canvas's own textAlign.
export function inked(g, str, x, y, px, top, bottom, maxW = Infinity) {
  g.font = `${px}px ${LETTERS}`;
  const w = g.measureText(str).width; if (w > maxW) { px *= maxW / w; g.font = `${px}px ${LETTERS}`; }
  g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.strokeStyle = INK; g.lineWidth = px * 0.24; g.strokeText(str, x + px * 0.05, y + px * 0.06); g.strokeText(str, x, y);
  g.strokeStyle = '#ffffff'; g.lineWidth = px * 0.08; g.strokeText(str, x, y);
  const f = g.createLinearGradient(0, y - px * 0.4, 0, y + px * 0.4); f.addColorStop(0.15, top); f.addColorStop(0.9, bottom);
  g.fillStyle = f; g.fillText(str, x, y);
}
export function wrapSpeech(g, str, maxW, px) {
  g.font = `bold ${px}px ${SPEECH}`;
  const out = []; let cur = '';
  for (const w of str.split(' ')) { const t = cur ? `${cur} ${w}` : w; if (cur && g.measureText(t).width > maxW) { out.push(cur); cur = w; } else cur = t; }
  if (cur) out.push(cur);
  return out;
}
// A yellow caption box, as wide as its words
export function caption(g, str, x, y, px = 28, fill = '#ffe93b') {
  g.font = `bold ${px}px ${SPEECH}`;
  const w = g.measureText(str).width + px * 1.4, h = px * 1.8;
  g.fillStyle = INK; g.fillRect(x + 8, y + 8, w, h); g.fillStyle = fill; g.fillRect(x, y, w, h);
  g.strokeStyle = INK; g.lineWidth = 5; g.lineJoin = 'miter'; g.strokeRect(x, y, w, h);
  g.fillStyle = INK; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(str, x + px * 0.7, y + h / 2 + 1);
}
// A speech balloon in the box x, y, w, h. The words are made as big as fit (from px down). tail = the point it speaks from.
export function balloon(g, str, x, y, w, h, tail, px = 34) {
  let lines, lh;
  for (;; px -= 1) { lines = wrapSpeech(g, str, w - 56, px); lh = px * 1.2; if (lines.length * lh <= h - 40 || px <= 18) break; }
  const cx = x + w / 2, up = tail && tail.y < y, side = tail && tail.x > x + w, r = Math.min(56, h / 2);
  g.beginPath(); g.moveTo(x + r, y);
  if (tail && up && !side) { g.lineTo(cx - 34, y); g.lineTo(tail.x, tail.y); g.lineTo(cx + 24, y); }
  g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); if (side) { const m = y + h * 0.5; g.lineTo(x + w, m - 6); g.lineTo(tail.x, tail.y); g.lineTo(x + w, m + 34); } g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  if (tail && !up && !side) { g.lineTo(cx + 74, y + h); g.lineTo(tail.x, tail.y); g.lineTo(cx + 10, y + h); }
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 7; g.lineJoin = 'round'; g.stroke();
  g.font = `bold ${px}px ${SPEECH}`; g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, cx, y + h / 2 + 2 + (i - (lines.length - 1) / 2) * lh));
}
// A caption-box button: yellow when it is the chosen one, cream when not, grey when it cannot be used
export function button(g, r, label, on, usable = true) {
  g.save(); g.translate(r.x + r.w / 2, r.y + r.h / 2); g.rotate(on ? 0 : -0.02);
  g.fillStyle = INK; g.fillRect(-r.w / 2 + 9, -r.h / 2 + 9, r.w, r.h);
  g.fillStyle = !usable ? '#b9b2a2' : on ? '#ffe93b' : '#fffbe8'; g.fillRect(-r.w / 2, -r.h / 2, r.w, r.h);
  g.strokeStyle = INK; g.lineWidth = on ? 9 : 5; g.lineJoin = 'miter'; g.strokeRect(-r.w / 2, -r.h / 2, r.w, r.h);
  let px = r.h * 0.6; g.font = `${px}px ${LETTERS}`;
  const w = g.measureText(label).width; if (w > r.w - 36) g.font = `${px * (r.w - 36) / w}px ${LETTERS}`;
  g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, 0, 3);
  g.restore();
}
