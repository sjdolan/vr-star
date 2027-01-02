// ---------------------------------------------------------------------------
// deckTextures.js - sharp paint for the hangar (deck/deckModel.js), where you sit still and look at things from a few metres away.
// The textures of the arena (ship/textures.js) are made for things that fly past: here every panel line is a few millimetres wide, and dirt is fine-grained.
//
//   plateTexture()   hull plates of many sizes: walls, crates and the parked ships. Almost white: the colour comes from what it is put on
//   floorTexture()   deck plates with anti-slip dots, lashing points and tyre marks
//   signTexture()    one sheet of signs; SIGNS = { name: [x, y, w, h] } on it, in parts of the sheet (SIGN_TALL = how tall it is for its width)
// Every line is painted on, so nothing here changes with the way you look at it. They repeat without a seam, and are made once.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { LETTERS, fontsReady } from '../ui/comic.js';

const INK = '#15121f';
let seed = 77;
const rnd = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);

function make(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.userData.shared = true;
  return t;
}
// f(dx, dy) for every place where a thing at x, y of size r must be drawn for the picture to repeat
const wrap = (S, x, y, r, f) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) if (x + dx + r > 0 && x + dx - r < S && y + dy + r > 0 && y + dy - r < S) f(x + dx, y + dy); };
function grain(g, S, n, dark, light) {
  for (let i = 0; i < n; i++) { const s = rnd() < 0.85 ? 1 : 2; g.fillStyle = rnd() < 0.55 ? `rgba(20,16,40,${rnd(0.03, dark)})` : `rgba(255,255,255,${rnd(0.03, light)})`; g.fillRect(rnd(0, S) | 0, rnd(0, S) | 0, s, s); }
}
function scratches(g, S, n, colour, long, alpha) {
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = rnd(0, S), y = rnd(0, S), a = rnd(0, 7), l = rnd(long * 0.15, long); g.strokeStyle = `rgba(${colour},${rnd(alpha * 0.3, alpha)})`; g.lineWidth = rnd(0.7, 1.8);
    wrap(S, x, y, l, (u, v) => { g.beginPath(); g.moveTo(u, v); g.lineTo(u + Math.cos(a) * l, v + Math.sin(a) * l); g.stroke(); });
  }
}
// a bolt: a shadow, a head, a slot
function bolt(g, x, y, r, head = '#d9d5e6') {
  g.fillStyle = INK; g.beginPath(); g.arc(x, y, r + 1.3, 0, 7); g.fill(); g.fillStyle = head; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.strokeStyle = 'rgba(21,18,31,0.75)'; g.lineWidth = Math.max(1, r * 0.35); const a = rnd(0, 3), c = Math.cos(a) * r * 0.65, s = Math.sin(a) * r * 0.65; g.beginPath(); g.moveTo(x - c, y - s); g.lineTo(x + c, y + s); g.stroke();
}
// a groove: dark, with the light on its lower edge
function groove(g, x, y, w, h, line) { g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = line * 0.7; g.strokeRect(x + line, y + line, w, h); g.strokeStyle = INK; g.lineWidth = line; g.strokeRect(x, y, w, h); }

let plates = null, floor = null, signs = null;
export const plateTexture = () => plates || (plates = make(2048, 2048, (g, S) => {
  const N = 8, U = S / N, tones = ['#e9e6f0', '#dedbe8', '#f2f0f7', '#d5d2e2', '#e4e0ee'], used = new Set();
  // plates of 1 to 3 units each way, laid like bricks until the sheet is full
  const list = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (used.has(x + y * N)) continue;
    let w = 1 + Math.floor(rnd(0, 3)), h = 1 + Math.floor(rnd(0, 2)); const free = (w, h) => { if (x + w > N || y + h > N) return false; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (used.has(x + i + (y + j) * N)) return false; return true; };
    while (!free(w, h)) { if (w > 1) w--; else h--; }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used.add(x + i + (y + j) * N);
    list.push([x * U, y * U, w * U, h * U]);
  }
  list.forEach(([x, y, w, h], i) => {
    g.fillStyle = tones[(i * 7 + (i >> 2)) % tones.length]; g.fillRect(x, y, w, h);
    const s = g.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, 'rgba(255,255,255,0.28)'); s.addColorStop(0.12, 'rgba(255,255,255,0)'); s.addColorStop(0.75, 'rgba(40,30,90,0)'); s.addColorStop(1, 'rgba(40,30,90,0.16)'); g.fillStyle = s; g.fillRect(x, y, w, h);
  });
  grain(g, S, 90000, 0.1, 0.16); scratches(g, S, 260, '60,50,110', 70, 0.3); scratches(g, S, 160, '255,255,255', 90, 0.5);
  // fine streaks running down from the seams
  for (const [x, y, w, h] of list) for (let k = 0; k < w / 40; k++) { const sx = x + rnd(6, w - 6), l = rnd(0.2, 0.7) * h, q = g.createLinearGradient(0, y, 0, y + l); q.addColorStop(0, `rgba(50,40,95,${rnd(0.08, 0.26)})`); q.addColorStop(1, 'rgba(50,40,95,0)'); g.fillStyle = q; g.fillRect(sx, y, rnd(1, 5), l); }
  list.forEach(([x, y, w, h], i) => {
    const kind = i % 6, m = 26;
    if (kind === 1) {   // a hatch: rounded, bolted all round, with a handle
      g.beginPath(); g.roundRect(x + m + 12, y + m + 12, w - 2 * m - 24, h - 2 * m - 24, 22); g.fillStyle = 'rgba(60,50,120,0.13)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 2; g.translate(2, 2); g.stroke(); g.translate(-2, -2); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
      g.fillStyle = INK; g.beginPath(); g.roundRect(x + w / 2 - 30, y + h / 2 - 9, 60, 18, 9); g.fill(); g.fillStyle = '#c9c4dc'; g.beginPath(); g.roundRect(x + w / 2 - 24, y + h / 2 - 4, 48, 6, 3); g.fill();
    } else if (kind === 3) {   // louvres
      const lx = x + m + 20, lw = Math.min(w, 300) - 2 * m - 40, n = Math.floor((Math.min(h, 256) - 2 * m - 30) / 22);
      for (let k = 0; k < n; k++) { const ly = y + m + 20 + k * 22; g.fillStyle = INK; g.beginPath(); g.roundRect(lx, ly, lw, 11, 5); g.fill(); g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(lx + 5, ly + 11, lw - 10, 2); }
    } else if (kind === 4) groove(g, x + m + 8, y + m + 8, w - 2 * m - 16, h - 2 * m - 16, 2.2);
    else if (kind === 5 && w > U) { g.strokeStyle = INK; g.lineWidth = 2.2; const cut = x + Math.round(w * 0.5 / 32) * 32; g.beginPath(); g.moveTo(cut, y); g.lineTo(cut, y + h * 0.4); g.lineTo(cut + 40, y + h * 0.4 + 40); g.lineTo(cut + 40, y + h); g.stroke(); }
    // rivets along the edges
    for (let q = m; q < w - m / 2; q += 46) for (const v of [13, h - 13]) { g.fillStyle = 'rgba(21,18,31,0.72)'; g.beginPath(); g.arc(x + q, y + v, 3.1, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.arc(x + q - 0.9, y + v - 0.9, 1.2, 0, 7); g.fill(); }
    for (const [u, v] of [[24, 30], [w - 24, 30], [24, h - 30], [w - 24, h - 30]]) bolt(g, x + u, y + v, 6);
  });
  // the seams last, over everything
  for (const [x, y, w, h] of list) { g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(x + 3, y + 3, w - 4, 1.6); g.fillRect(x + 3, y + 3, 1.6, h - 4); g.fillStyle = INK; g.fillRect(x - 2.5, y - 2.5, w + 5, 5); g.fillRect(x - 2.5, y - 2.5, 5, h + 5); }
  g.fillStyle = INK; g.fillRect(0, S - 2.5, S, 2.5); g.fillRect(S - 2.5, 0, 2.5, S);
  // bare metal where the edges are worn
  for (let i = 0; i < 150; i++) { const [x, y, w, h] = list[(rnd() * list.length) | 0], onX = rnd() < 0.5, u = onX ? x + rnd(8, w - 8) : x + (rnd() < 0.5 ? 5 : w - 5), v = onX ? y + (rnd() < 0.5 ? 5 : h - 5) : y + rnd(8, h - 8); g.fillStyle = '#ffffff'; g.beginPath(); for (let a = 0; a < 7; a++) { const r = rnd(1.5, 7); g[a ? 'lineTo' : 'moveTo'](u + Math.cos(a * 0.9) * r * (onX ? 1.8 : 0.7), v + Math.sin(a * 0.9) * r * (onX ? 0.7 : 1.8)); } g.fill(); }
}));

export const floorTexture = () => floor || (floor = make(2048, 2048, (g, S) => {
  const N = 2, U = S / N;
  g.fillStyle = '#dad7e4'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { g.fillStyle = ['#dedbe8', '#d0cddc', '#d6d3e2', '#e3e0ec'][i * 2 + j]; g.fillRect(i * U, j * U, U, U); }
  // soft stains first, then the anti-slip dots
  for (let i = 0; i < 26; i++) { const x = rnd(0, S), y = rnd(0, S), r = rnd(50, 260), a = rnd(0.04, 0.14); wrap(S, x, y, r, (u, v) => { const q = g.createRadialGradient(u, v, 0, u, v, r); q.addColorStop(0, `rgba(40,32,70,${a})`); q.addColorStop(0.7, `rgba(40,32,70,${a * 0.7})`); q.addColorStop(1, 'rgba(40,32,70,0)'); g.fillStyle = q; g.fillRect(u - r, v - r, 2 * r, 2 * r); }); }
  for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) {
    const x = (i + 0.5) * 32, y = (j + 0.5) * 32; if (x % U < 60 || x % U > U - 60 || y % U < 60 || y % U > U - 60 || Math.hypot(x % U - U / 2, y % U - U / 2) < 90) continue;
    g.save(); g.translate(x, y); g.rotate((i + j) % 2 ? 0.785 : -0.785); g.fillStyle = 'rgba(30,24,56,0.34)'; g.beginPath(); g.roundRect(-10, -2, 20, 6, 3); g.fill(); g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.roundRect(-10, -3.5, 20, 4.5, 2.2); g.fill(); g.restore();
  }
  grain(g, S, 90000, 0.12, 0.14); scratches(g, S, 320, '40,34,70', 150, 0.34); scratches(g, S, 180, '255,255,255', 110, 0.5);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = i * U, y = j * U, cx = x + U / 2, cy = y + U / 2;
    groove(g, x + 34, y + 34, U - 68, U - 68, 2.5); for (const u of [18, U * 0.25, U * 0.5, U * 0.75, U - 18]) for (const v of [18, U - 18]) { bolt(g, x + u, y + v, 7); if (u > 18 && u < U - 18) bolt(g, x + v, y + u, 7); }
    // a lashing point: a cup with a cross bar
    g.fillStyle = '#b9b4cc'; g.beginPath(); g.arc(cx, cy, 62, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 4; g.stroke(); g.fillStyle = '#2b2640'; g.beginPath(); g.arc(cx, cy, 42, 0, 7); g.fill();
    g.fillStyle = '#cfcbe0'; for (const r of [0, Math.PI / 2]) { g.save(); g.translate(cx, cy); g.rotate(r + 0.785); g.fillRect(-42, -7, 84, 14); g.strokeStyle = INK; g.lineWidth = 2.5; g.strokeRect(-42, -7, 84, 14); g.restore(); }
    for (let a = 0; a < 4; a++) bolt(g, cx + Math.cos(a * 1.571) * 52, cy + Math.sin(a * 1.571) * 52, 4);
  }
  g.fillStyle = INK; for (let i = 0; i <= N; i++) { g.fillRect(i * U - 3.5, 0, 7, S); g.fillRect(0, i * U - 3.5, S, 7); } g.fillStyle = 'rgba(255,255,255,0.55)'; for (let i = 0; i < N; i++) { g.fillRect(i * U + 4, 0, 2, S); g.fillRect(0, i * U + 4, S, 2); }
}));

// ---- signs: [text, colour, background], drawn in a grid of 2 x 8 ----
const SHEET = [['LOOP STATION', '#ffffff'], ['DECK 7', '#ffc72e'], ['NO STEP', '#ff3f8e'], ['KEEP CLEAR', '#15121f', '#ffc72e'], ['01', '#ffc72e'], ['02', '#ffc72e'], ['03', '#ffc72e'], ['04', '#ffc72e'], ['FUEL', '#ffffff', '#ff3f8e'], ['DANGER: JET BLAST', '#15121f', '#ffc72e'],
  ['STAY ON THE BEAT', '#35e0ff'], ['hazard', INK, '#ffc72e'], ['LOUD', '#15121f', '#35e0ff'], ['SPARE PARTS', '#15121f', '#e9e6f0'], ['RESCUE', '#ffffff', '#ff3f8e'], ['THIS SIDE UP', '#15121f']];
export const SIGN_TALL = 0.25, SIGNS = {};
SHEET.forEach(([t], i) => { SIGNS[t] = [(i % 2) / 2, 1 - (Math.floor(i / 2) + 1) / 8, 0.5, 1 / 8]; });
export const signTexture = () => signs || (signs = make(2048, 2048, (g, S) => {
  const w = S / 2, h = S / 8;
  const draw = () => { g.clearRect(0, 0, S, S); SHEET.forEach(([t, col, back], i) => {
    const x = (i % 2) * w, y = Math.floor(i / 2) * h; g.save(); g.beginPath(); g.rect(x + 2, y + 2, w - 4, h - 4); g.clip();
    if (back) { g.fillStyle = back; g.fillRect(x, y, w, h); g.strokeStyle = INK; g.lineWidth = 8; g.strokeRect(x + 12, y + 12, w - 24, h - 24); }
    if (t === 'hazard') { g.fillStyle = INK; for (let k = -2; k < 9; k++) { g.beginPath(); g.moveTo(x + k * 128, y + h); g.lineTo(x + k * 128 + 64, y + h); g.lineTo(x + k * 128 + 64 + h, y); g.lineTo(x + k * 128 + h, y); g.fill(); } } else {
      let px = 210; g.textAlign = 'center'; g.textBaseline = 'middle'; do g.font = `${px}px ${LETTERS}`; while (g.measureText(t).width > w - 90 && (px -= 6) > 30); g.fillStyle = col; g.fillText(t, x + w / 2, y + h / 2 + px * 0.04);
    }
    g.restore(); }); };
  draw(); fontsReady.then(() => { draw(); signs.needsUpdate = true; });
}, false));
