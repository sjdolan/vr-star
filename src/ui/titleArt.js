// ---------------------------------------------------------------------------
// titleArt.js - the comic cover behind the title menu: sun rays, printed dots, a white burst, the game's name in big inked
// letters, a Chorister taking a hit and your Sawtooth flying out of it all. Drawn once onto a canvas; nothing here runs per frame.
//
//   const A = createTitleArt(W, H, title, onReady)   A.canvas = the picture; onReady() when the lettering and ships have loaded
//   A.box(g, r, label, sub, on, tilt)                a menu button that looks like a comic caption box
//   A.tag(g, x, y, text)                             a small printed label, centred on x
//
// The two ships are pictures of the game's own models in the ink look (title/*.webp). The lettering is Bangers (comic.js).
// Both are built into the code, so the single-file PC version has them too.
// ---------------------------------------------------------------------------
import sawtoothUrl from './title/sawtooth.webp?inline';
import choristerUrl from './title/chorister.webp?inline';
import { INK, LETTERS as FONT, fontsReady } from './comic.js';
import { menuCanvas } from './menuPanel.js';

const DEG = Math.PI / 180;

export function createTitleArt(W, H, title, onReady = () => {}) {
  const canvas = menuCanvas(W, H), more = canvas.width / W;
  const g = canvas.getContext('2d'), cx = 760, cy = 400;
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  function burst(x, y, r1, r2, points, color, wobble) {   // a jagged star; wobble = a list of random numbers, so two can share a shape
    g.fillStyle = color; g.beginPath();
    for (let i = 0; i < points * 2; i++) { const r = (i % 2 ? r1 : r2) * (0.9 + 0.2 * wobble[i]), a = i / points * Math.PI; g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); }
    g.closePath(); g.fill();
  }
  // One word in inked letters, squeezed or spread to an exact width
  function word(t, x, y, px, width, top, bottom) {
    g.font = `${px}px ${FONT}`;
    const chars = [...t], widths = chars.map((c) => g.measureText(c).width), sum = widths.reduce((a, b) => a + b, 0);
    const squeeze = Math.min(1, width / sum), gap = chars.length > 1 ? (width - sum * squeeze) / (chars.length - 1) : 0;
    const each = (fn, dx = 0, dy = 0) => { let at = x; chars.forEach((c, i) => { g.save(); g.translate(at + dx, y + dy); g.scale(squeeze, 1); fn(c); g.restore(); at += widths[i] * squeeze + gap; }); };
    const line = (color, w, dx, dy) => { g.strokeStyle = color; g.lineWidth = w; each((c) => g.strokeText(c, 0, 0), dx, dy); };
    line(INK, 44, 10, 12); line(INK, 34); line('#ffffff', 14);
    const f = g.createLinearGradient(0, -px * 0.72, 0, 0); f.addColorStop(0.1, top); f.addColorStop(0.95, bottom);
    g.fillStyle = f; each((c) => g.fillText(c, 0, 0));
  }
  function ship(img, x, y, w, deg, shadow) {
    if (!img.naturalWidth) return;
    const h = w * img.naturalHeight / img.naturalWidth;
    g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(deg * DEG);
    if (shadow) { g.shadowColor = 'rgba(13,7,22,0.67)'; g.shadowOffsetX = 14 * more; g.shadowOffsetY = 18 * more; }
    g.drawImage(img, -w / 2, -h / 2, w, h); g.restore();
  }

  function paint(sawtooth, chorister) {
    seed = 5;
    g.setTransform(more, 0, 0, more, 0, 0); g.lineJoin = 'round';
    g.fillStyle = '#ff3b6b'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffc72e';
    for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2 + 0.05, w = Math.PI / 56; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + 1500 * Math.cos(a - w), cy + 1500 * Math.sin(a - w)); g.lineTo(cx + 1500 * Math.cos(a + w), cy + 1500 * Math.sin(a + w)); g.fill(); }
    g.fillStyle = '#7a1fb8';   // printed dots, bigger towards the edges
    for (let j = 0; j * 16 <= H; j++) for (let i = 0; i * 16 <= W; i++) {
      const x = i * 16 + (j % 2) * 8, y = j * 16, r = Math.min(8.6, (Math.hypot(x - cx, y - cy) - 330) / 62);
      if (r > 0.6) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    }
    const big = Array.from({ length: 38 }, rnd), small = Array.from({ length: 18 }, rnd);
    burst(cx, cy + 60, 252, 384, 19, INK, big); burst(cx, cy + 60, 238, 350, 19, '#ffffff', big);
    g.fillStyle = '#fff7c9'; g.beginPath(); g.arc(cx, cy + 60, 215, 0, 7); g.fill();
    ship(chorister, 905, 34, 320, -10, false);
    burst(925, 150, 46, 96, 9, INK, small); burst(925, 150, 34, 76, 9, '#ffe93b', small); burst(925, 150, 16, 38, 9, '#ff6a1f', small);
    const [one, ...rest] = title.split(' ');
    g.save(); g.translate(W / 2, 200); g.rotate(-4 * DEG); g.transform(1, 0, Math.tan(-6 * DEG), 1, 0, 0); g.translate(-W / 2, -200);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    word(one, 115, 188, 190, 650, '#ffe93b', '#ff9a1f');
    if (rest.length) word(rest.join(' '), 180, 352, 190, 1010, '#ff6fc4', '#ee1477');
    g.restore();
    ship(sawtooth, 535, 362, 630, -20, true);
    g.strokeStyle = INK; g.lineWidth = 28; g.lineJoin = 'miter'; g.strokeRect(0, 0, W, H);
  }

  // text that shrinks until it fits
  function fit(c, s, x, y, px, max, family, weight = 'normal') { c.font = `${weight} ${px}px ${family}`; const w = c.measureText(s).width; if (w > max) c.font = `${weight} ${px * max / w}px ${family}`; c.fillText(s, x, y); }
  function box(c, r, label, sub, on, tilt) {
    c.save(); c.translate(r.x + r.w / 2 + (on ? 14 : 0), r.y + r.h / 2); c.rotate((on ? 0 : tilt) * DEG); if (on) c.scale(1.05, 1.05);
    const x = -r.w / 2, y = -r.h / 2, k = r.h / 96;   // (the words are laid out for a box 96 high)
    c.fillStyle = INK; c.fillRect(x + 10, y + 10, r.w, r.h);
    c.fillStyle = on ? '#ffe93b' : '#fffbe8'; c.fillRect(x, y, r.w, r.h);
    c.strokeStyle = INK; c.lineWidth = 6; c.lineJoin = 'miter'; c.strokeRect(x + 3, y + 3, r.w - 6, r.h - 6);
    c.fillStyle = INK; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    fit(c, label, x + 24, y + 52 * k, 50 * k, r.w - 48, FONT);
    fit(c, sub, x + 24, y + 81 * k, 25 * k, r.w - 44, 'system-ui, "Segoe UI", Roboto, sans-serif', 'bold');
    c.restore();
  }

  function tag(c, x, y, text) {
    c.save(); c.font = 'bold 21px system-ui, "Segoe UI", Roboto, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = c.measureText(text).width + 28;
    c.fillStyle = INK; c.fillRect(x - w / 2, y - 19, w, 38);
    c.fillStyle = '#ffe93b'; c.fillText(text, x, y + 1);
    c.restore();
  }

  const load = (src) => { const img = new Image(); img.src = src; return img.decode().catch(() => {}).then(() => img); };
  paint(new Image(), new Image());   // something to show until the pieces are ready
  Promise.all([load(sawtoothUrl), load(choristerUrl), fontsReady])
    .then(([sawtooth, chorister]) => { paint(sawtooth, chorister); onReady(); });
  return { canvas, box, tag };
}
