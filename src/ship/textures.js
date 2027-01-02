// ---------------------------------------------------------------------------
// textures.js - small hand-painted-by-code textures for the cockpit (no image files to download).
//   metalTexture()  worn dark green-grey armour plate: panel seams, rivets, scratches, grime
//   treadTexture()  diamond-plate for walkways and arm tops
// Also uvBox(): rescales a box's texture coordinates so panels keep a constant size in metres
// (a big box then shows many panels, a small one just a few) instead of stretching one picture.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function make(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.userData.shared = true;   // cached and shared: never disposed when a map is swapped
  return t;
}

// Cockpit colour schemes (try one with localStorage 'vrstar.cockpitPalette' = name, or ?cockpit=name).
// base = flat plate tones (ink look), chip = worn-edge flakes, stripe = stencil stripe, tint = material tint,
// glow = emissive lift, classic = plate tones for the classic look. 'default' is the current dark green-grey.
export const COCKPIT_PALETTES = {
  default: null,
  sand: { base: ['#e8d9b4', '#dccb9f', '#f0e3c2', '#d3c18f'], chip: '#fffaf0', stripe: 'rgba(214,92,40,0.7)', tint: 0xffffff, glow: 0x7a6c4c, classic: ['#cdbd92', '#c2b184', '#d6c79c', '#b9a878', '#ddd0a8'] },
  arctic: { base: ['#cfe0ee', '#c0d4e6', '#dbe8f3', '#b4cadf'], chip: '#ffffff', stripe: 'rgba(40,130,210,0.7)', tint: 0xffffff, glow: 0x56718f, classic: ['#a9c0d6', '#9db5cc', '#b7cce0', '#92aac3', '#c2d4e5'] },
  teal: { base: ['#6fd0c4', '#62c4b8', '#7edcd0', '#58b8ac'], chip: '#e6fff9', stripe: 'rgba(255,200,40,0.8)', tint: 0xffffff, glow: 0x2f7a70, classic: ['#4fa89e', '#479c92', '#59b4a9', '#40918a', '#62bdb2'] },
  lilac: { base: ['#c9b8e6', '#bda9dc', '#d6c8ee', '#b09bd2'], chip: '#fff5ff', stripe: 'rgba(255,110,160,0.75)', tint: 0xffffff, glow: 0x65559a, classic: ['#9c8bc0', '#9180b6', '#a899cb', '#8574aa', '#b3a5d4'] },
  crimson: { base: ['#d8606c', '#c95964', '#e76774', '#ba535d'], chip: '#fff0e8', stripe: 'rgba(255,216,74,0.8)', tint: 0xffffff, glow: 0x5b282d, classic: ['#ad4d56', '#a24851', '#ba535d', '#97434c', '#c75863'] },
  rose: { base: ['#f0a0cc', '#df95be', '#ffabda', '#ce8aaf'], chip: '#fff4fa', stripe: 'rgba(141,61,255,0.7)', tint: 0xffffff, glow: 0x654356, classic: ['#c080a3', '#b47899', '#ce8aaf', '#a8708f', '#dd93bc'] },
  lime: { base: ['#a8d468', '#9cc561', '#b4e36f', '#90b659'], chip: '#f8ffe8', stripe: 'rgba(30,90,160,0.7)', tint: 0xffffff, glow: 0x47592c, classic: ['#86aa53', '#7e9f4e', '#90b659', '#769449', '#9bc360'] },
  midnight: { base: ['#5468b4', '#4e61a7', '#5a6fc1', '#48599b'], chip: '#d8e4ff', stripe: 'rgba(53,224,255,0.8)', tint: 0xffffff, glow: 0x232c4c, classic: ['#435390', '#3f4e87', '#48599b', '#3b497e', '#4d60a6'] },
  graphite: { base: ['#8a90a2', '#808697', '#949aad', '#777c8b'], chip: '#f2f4fa', stripe: 'rgba(255,143,58,0.85)', tint: 0xffffff, glow: 0x3a3c44, classic: ['#6e7382', '#686c7a', '#777c8b', '#616571', '#7f8495'] },
  gold: { base: ['#f0c850', '#e2b83e', '#f8d76c', '#d2a52e'], chip: '#fff8d8', stripe: 'rgba(255,60,200,0.75)', tint: 0xffffff, glow: 0x7a5a18, classic: ['#d0a840', '#c29a34', '#deb84e', '#b08a2a', '#e6c460'] },   // (the top rank's: run/career.js)
};
export const COCKPIT_PALETTE_NAMES = ['default', 'sand', 'arctic', 'teal', 'lilac', 'crimson', 'rose', 'lime', 'midnight', 'graphite', 'gold'];
export const COCKPIT_PALETTE_LABELS = { default: 'SHIP COLOURS', sand: 'SAND AND BRASS', arctic: 'ARCTIC STEEL', teal: 'TEAL POP', lilac: 'LILAC', crimson: 'CRIMSON', rose: 'ROSE', lime: 'LIME', midnight: 'MIDNIGHT', graphite: 'GRAPHITE', gold: 'SUPERSTAR GOLD' };
let paletteName = 'default', forced = null;   // (forced: ?cockpit= in the address, for the test scripts)
try { forced = new URLSearchParams(location.search).get('cockpit'); paletteName = forced || localStorage.getItem('vrstar.cockpitPalette') || 'default'; } catch (e) {}
if (!(paletteName in COCKPIT_PALETTES)) paletteName = 'default';
let common = paletteName;   // the scheme of every ship without one of its own
const paletteListeners = [];
// Each Collective ship's own inside paint, like its hull (used while the scheme is 'default'). frame = the canopy hoops, dash = the dash body.
const SHIP_PAINTS = {
  talon: { base: ['#7c70d2', '#7267c6', '#877bdc', '#685dba'], chip: '#d8d2ff', stripe: 'rgba(255,63,142,0.85)', screen: 'rgba(17,8,42,0.95)', tint: 0xffffff, glow: 0x2a2660, frame: 0x6a62b8, dash: 0x8f88d8, classic: ['#6a5fc0', '#6157b4', '#7569cc', '#564da4', '#7f73d2'] },
  kestrel: { base: ['#c4ccf2', '#b8c0ea', '#d0d8f8', '#acb4e0'], chip: '#ffffff', stripe: 'rgba(255,143,58,0.85)', screen: 'rgba(17,8,42,0.95)', tint: 0xffffff, glow: 0x4a4f86, frame: 0x7a7cc4, dash: 0xc4c8f4, classic: ['#a8b0dc', '#9ca4d2', '#b4bce6', '#9098c8', '#c0c8ee'] },
  bassdrop: { base: ['#6557c4', '#5b4eb6', '#6f61ce', '#5145a6'], chip: '#c8beff', stripe: 'rgba(255,216,74,0.8)', screen: 'rgba(17,8,42,0.95)', tint: 0xffffff, glow: 0x241e56, frame: 0x6058a8, dash: 0x8078cc, classic: ['#5548ac', '#4c409e', '#5f52b8', '#43388e', '#695cc2'] },
  corvette: { base: ['#7c70d2', '#7267c6', '#877bdc', '#685dba'], chip: '#d8d2ff', stripe: 'rgba(255,63,142,0.85)', screen: 'rgba(17,8,42,0.95)', tint: 0xffffff, glow: 0x2a2660, frame: 0x6a62b8, dash: 0x8f88d8, classic: ['#6a5fc0', '#6157b4', '#7569cc', '#564da4', '#7f73d2'] },
  lance: { base: ['#6557c4', '#5b4eb6', '#6f61ce', '#5145a6'], chip: '#c8beff', stripe: 'rgba(255,216,74,0.8)', screen: 'rgba(17,8,42,0.95)', tint: 0xffffff, glow: 0x241e56, frame: 0x6058a8, dash: 0x8078cc, classic: ['#5548ac', '#4c409e', '#5f52b8', '#43388e', '#695cc2'] },
  bastion: { base: ['#6557c4', '#5b4eb6', '#6f61ce', '#5145a6'], chip: '#c8beff', stripe: 'rgba(255,216,74,0.8)', screen: 'rgba(17,8,42,0.95)', tint: 0xffffff, glow: 0x241e56, frame: 0x6058a8, dash: 0x8078cc, classic: ['#5548ac', '#4c409e', '#5f52b8', '#43388e', '#695cc2'] },
};
let shipPaint = null;
export function setShipPaint(name) { if (!SHIP_PAINTS[name]) name = null; if (shipPaint === (name || null)) return; shipPaint = name || null; if (!COCKPIT_PALETTES[paletteName]) repaint(); }
export function cockpitPalette() { return COCKPIT_PALETTES[paletteName] || SHIP_PAINTS[shipPaint] || null; }
export function cockpitPaletteName() { return paletteName; }
// Run fn(palette-or-null) now and again every time the colour scheme changes (for materials made from the palette).
export function onCockpitPalette(fn) { paletteListeners.push(fn); fn(cockpitPalette()); }
// A clone of the plate texture (the dash has its own repeat) does not notice a repaint by itself.
export function refreshPlate(tex) { tex.needsUpdate = true; const tw = inkTwins.get(tex); if (tw) tw.needsUpdate = true; }
// Switch scheme live: repaint the shared plate textures in place and tell the materials. This one is for every ship without a scheme of its own, remembered in the browser.
export function setCockpitPalette(name) {
  if (!(name in COCKPIT_PALETTES)) return;
  common = name; try { localStorage.setItem('vrstar.cockpitPalette', name); } catch (e) {}
  showCockpitPalette(name);
}
export const commonCockpitPalette = () => common;
export const cockpitSwatch = (id, cls) => (COCKPIT_PALETTES[id] || SHIP_PAINTS[cls] || SHIP_PAINTS.talon).base[0];   // the colour that stands for it in a menu
export const schemeOf = (id) => (id in COCKPIT_PALETTES ? id : common);   // the scheme a ship really has
// Only show it: the scheme of the ship you sit in now (ship/style.js). null or unknown = the one for every ship
export function showCockpitPalette(name) {
  if (!(name in COCKPIT_PALETTES)) name = common;
  if (forced in COCKPIT_PALETTES) name = forced;
  if (name === paletteName) return;
  paletteName = name; repaint();
}
function repaint() {
  const cached = metalCache.cockpit;
  if (cached) {
    const c = cached.image; c.getContext('2d').clearRect(0, 0, c.width, c.height);
    paintMetal(c.getContext('2d'), c.width, 'cockpit'); cached.needsUpdate = true;
    const ink = inkCanvas.get(cached.source);
    if (ink) { inkMetalCanvas('cockpit', ink); const tw = inkTwins.get(cached); if (tw) tw.needsUpdate = true; }
  }
  for (const fn of paletteListeners) fn(cockpitPalette());
}

let tread = null;
const metalCache = {};
// variant 'cockpit' = green-grey armour; 'ship' = light neutral paint (tinted by the material colour)
function paintMetal(g, S, variant) {
  const P = variant === 'cockpit' ? cockpitPalette() : null;
  const tones = P ? P.classic : variant === 'ship' ? ['#dfe3ea', '#d3d8e0', '#e6e9ee', '#c8ced8', '#ecefF3'] : ['#6b7d79', '#627370', '#74857f', '#586965', '#7c8e89'];
  // 2 x 2 plates with slightly different paint
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      g.fillStyle = tones[(rnd() * tones.length) | 0]; g.fillRect(i * S / 2, j * S / 2, S / 2, S / 2);
      const gr = g.createLinearGradient(0, j * S / 2, 0, (j + 1) * S / 2); gr.addColorStop(0, 'rgba(255,255,255,0.07)'); gr.addColorStop(1, 'rgba(0,0,0,0.16)');
      g.fillStyle = gr; g.fillRect(i * S / 2, j * S / 2, S / 2, S / 2);
    }
    // speckle
    for (let k = 0; k < 4000; k++) { g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.07)'; g.fillRect(rnd() * S, rnd() * S, 1 + (rnd() < 0.2 ? 1 : 0), 1); }
    // scratches
    g.lineWidth = 1;
    for (let k = 0; k < 45; k++) { g.strokeStyle = `rgba(210,225,220,${0.05 + rnd() * 0.12})`; const x = rnd() * S, y = rnd() * S, a = rnd() * Math.PI; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * (6 + rnd() * 26), y + Math.sin(a) * (6 + rnd() * 26)); g.stroke(); }
    // seams (dark groove + light edge)
    for (const p of [0, S / 2]) {
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(p - 1, 0, 3, S); g.fillRect(0, p - 1, S, 3);
      g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(p + 2, 0, 1, S); g.fillRect(0, p + 2, S, 1);
    }
    // inset panel lines + rivets
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2;
    for (const [x, y] of [[0, 0], [S / 2, 0], [0, S / 2], [S / 2, S / 2]]) {
      g.strokeRect(x + 14, y + 14, S / 2 - 28, S / 2 - 28);
      for (const [rx, ry] of [[22, 22], [S / 2 - 22, 22], [22, S / 2 - 22], [S / 2 - 22, S / 2 - 22]]) {
        g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.arc(x + rx, y + ry, 3.2, 0, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(x + rx - 0.8, y + ry - 0.8, 1.4, 0, 7); g.fill();
      }
    }
    // grime streaks running down
    for (let k = 0; k < 10; k++) { const x = rnd() * S, gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.12)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + rnd() * 5, S); }
}
export function metalTexture(variant = 'cockpit') {
  if (metalCache[variant]) return metalCache[variant];
  metalCache[variant] = make(256, (g, S) => paintMetal(g, S, variant));
  inkSource.set(metalCache[variant].source, () => inkMetalCanvas(variant));
  return metalCache[variant];
}

// ---------------------------------------------------------------------------
// Ink style (comic-book look, see effects/inkStyle.js): every code-painted texture above has a
// hand-drawn twin with flat paint, bold black ink panel lines, chipped edges and hatched grime.
// inkTwin(tex) returns the twin for any texture made here (or a clone of one, keeping its repeat).
// ---------------------------------------------------------------------------
const inkSource = new Map();    // classic texture source -> () => ink canvas
const inkCanvas = new Map();    // classic texture source -> ink canvas (built once)
const inkTwins = new WeakMap(); // classic texture -> ink texture
export function inkTwin(tex) {
  if (!tex || !inkSource.has(tex.source)) return null;
  if (inkTwins.has(tex)) return inkTwins.get(tex);
  if (!inkCanvas.has(tex.source)) inkCanvas.set(tex.source, inkSource.get(tex.source)());
  const t = new THREE.CanvasTexture(inkCanvas.get(tex.source));
  t.wrapS = tex.wrapS; t.wrapT = tex.wrapT; t.colorSpace = tex.colorSpace; t.anisotropy = tex.anisotropy;
  t.repeat.copy(tex.repeat); t.offset.copy(tex.offset); t.rotation = tex.rotation; t.center.copy(tex.center);
  inkTwins.set(tex, t);
  return t;
}

// a slightly shaky hand-drawn line (several short segments, tapering width)
function inkLine(g, x0, y0, x1, y1, w, wob = 1.2) {
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 18));
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(x0, y0);
  for (let i = 1; i <= n; i++) {
    const t = i / n, j = i < n ? (rnd() - 0.5) * wob : 0;
    g.lineTo(x0 + (x1 - x0) * t + j, y0 + (y1 - y0) * t + j);
  }
  g.lineWidth = w; g.stroke();
}
// a patch of parallel hatch strokes inside a circle-ish area
function hatchPatch(g, cx, cy, r, ang, gap, alpha) {
  g.strokeStyle = `rgba(14,12,18,${alpha})`;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  for (let o = -r; o <= r; o += gap) {
    const h = Math.sqrt(Math.max(0, r * r - o * o)) * (0.55 + rnd() * 0.45);
    const px = cx - sa * o, py = cy + ca * o;
    inkLine(g, px - ca * h, py - sa * h, px + ca * h, py + sa * h, 1 + rnd() * 0.8, 0.8);
  }
}

function inkMetalCanvas(variant, into) {
  const S = 512, c = into || document.createElement('canvas'); c.width = c.height = S;   // (resizing clears an old canvas)
  const g = c.getContext('2d');
  const ship = variant === 'ship';
  const P = ship ? null : cockpitPalette();
  const tones = P ? P.base : ship ? ['#e9e4d8', '#dcd6c8', '#f1ece2', '#d2cbbb'] : ['#6f8a7a', '#66806f', '#7a9483', '#5d7565'];
  const chip = P ? P.chip : ship ? '#fffaf0' : '#a8c2b0', ink = '#121016', h = S / 2;
  // flat painted plates, each with a soft hand-brushed shade along one side
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const x = i * h, y = j * h;
    g.fillStyle = tones[(i * 2 + j + (ship ? 0 : 1)) % tones.length]; g.fillRect(x, y, h, h);
    for (let k = 0; k < 14; k++) { // dry-brush streaks
      g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
      g.fillRect(x + rnd() * h, y, 3 + rnd() * 14, h);
    }
    g.fillStyle = 'rgba(20,16,30,0.10)'; g.fillRect(x, y + h * 0.78, h, h * 0.22); // painted lower shade band
  }
  // an inset hatch-plate and a stencil stripe on two of the plates
  g.strokeStyle = ink;
  inkLine(g, 40, 40, h - 40, 40, 5); inkLine(g, h - 40, 40, h - 40, h - 40, 5); inkLine(g, h - 40, h - 40, 40, h - 40, 5); inkLine(g, 40, h - 40, 40, 40, 5);
  g.fillStyle = P ? P.stripe : ship ? 'rgba(200,70,40,0.55)' : 'rgba(230,180,60,0.45)'; g.fillRect(h + 30, h + 30, h - 60, 26);
  inkLine(g, h + 30, h + 30, S - 30, h + 30, 2.5); inkLine(g, h + 30, h + 56, S - 30, h + 56, 2.5);
  // worn edge chips: light paint flakes with an ink rim
  for (let k = 0; k < 26; k++) {
    const along = rnd() * S, onV = rnd() < 0.5, side = rnd() < 0.5 ? 0 : h, off = 4 + rnd() * 6;
    const cx = onV ? side + off : along, cy = onV ? along : side + off, r = 4 + rnd() * 10;
    g.beginPath();
    for (let a = 0; a < 7; a++) { const ang = a / 7 * Math.PI * 2, rr = r * (0.5 + rnd() * 0.6); g[a ? 'lineTo' : 'moveTo'](cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr * 0.6); }
    g.closePath(); g.fillStyle = chip; g.fill(); g.strokeStyle = ink; g.lineWidth = 2.4; g.stroke();
  }
  // hatched grime patches and scuffs
  for (let k = 0; k < 9; k++) hatchPatch(g, rnd() * S, rnd() * S, 14 + rnd() * 26, Math.PI * (0.2 + rnd() * 0.15), 5 + rnd() * 2, 0.35 + rnd() * 0.25);
  g.strokeStyle = 'rgba(14,12,18,0.7)';
  for (let k = 0; k < 18; k++) { const x = rnd() * S, y = rnd() * S, a = rnd() * Math.PI, l = 8 + rnd() * 24; inkLine(g, x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 2, 2); }
  // bold panel seams (the main ink lines) with a highlight edge
  g.strokeStyle = ink;
  for (const p of [1.5, h, S - 1.5]) { inkLine(g, p, 0, p, S, 9, 1.6); inkLine(g, 0, p, S, p, 9, 1.6); }
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  for (const p of [9, h + 8]) { inkLine(g, p, 6, p, S - 6, 1.5); inkLine(g, 6, p, S - 6, p, 1.5); }
  // rivets: ink rings with a light dot
  for (const [x, y] of [[0, 0], [h, 0], [0, h], [h, h]]) for (const [rx, ry] of [[20, 20], [h - 20, 20], [20, h - 20], [h - 20, h - 20]]) {
    g.beginPath(); g.arc(x + rx, y + ry, 7, 0, 7); g.fillStyle = tones[0]; g.fill(); g.strokeStyle = ink; g.lineWidth = 3.2; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.arc(x + rx - 1.5, y + ry - 1.5, 1.4, 0, 7); g.fill();
  }
  return c;
}

export function treadTexture() {
  if (tread) return tread;
  tread = make(128, (g, S) => {
    g.fillStyle = '#323c3a'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const cx = i * S / 4 + S / 8 + ((j % 2) ? S / 8 : 0), cy = j * S / 4 + S / 8;
      g.save(); g.translate(cx, cy); g.rotate(((i + j) % 2 ? 1 : -1) * Math.PI / 4);
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(-9, -2, 18, 4); g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(-9, 2, 18, 2); g.restore();
    }
    for (let k = 0; k < 800; k++) { g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.06)'; g.fillRect(rnd() * S, rnd() * S, 1, 1); }
  });
  inkSource.set(tread.source, () => {
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
    g.fillStyle = '#3c4744'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const cx = i * S / 4 + S / 8 + ((j % 2) ? S / 8 : 0), cy = j * S / 4 + S / 8;
      g.save(); g.translate(cx, cy); g.rotate(((i + j) % 2 ? 1 : -1) * Math.PI / 4);
      g.fillStyle = '#7d8c88'; g.fillRect(-9, -2.5, 18, 5); g.strokeStyle = '#0e0e12'; g.lineWidth = 1.6; g.strokeRect(-9, -2.5, 18, 5); g.restore();
    }
    return c;
  });
  return tread;
}

// Make a BoxGeometry's UVs measure `den` metres per texture repeat on every face.
export function uvBox(g, w, h, d, den = 0.3) {
  const uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // px nx py ny pz nz
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0] / den, uv.getY(i) * dims[f][1] / den);
  }
  return g;
}

// Box-projected UVs: every vertex takes its texture coordinates from the two axes that face most
// away from its normal, `den` metres per texture repeat. Works for any shape (lathes, extrusions,
// rounded boxes) and keeps panel size constant across a whole model.
export function projectUV(g, den = 3) {
  const p = g.attributes.position, n = g.attributes.normal;
  if (!n) g.computeVertexNormals();
  const nn = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(nn.getX(i)), ay = Math.abs(nn.getY(i)), az = Math.abs(nn.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else if (ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / den; uv[i * 2 + 1] = v / den;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
