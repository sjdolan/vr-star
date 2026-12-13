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

let tread = null;
const metalCache = {};
// variant 'cockpit' = green-grey armour; 'ship' = light neutral paint (tinted by the material colour)
export function metalTexture(variant = 'cockpit') {
  if (metalCache[variant]) return metalCache[variant];
  const tones = variant === 'ship' ? ['#dfe3ea', '#d3d8e0', '#e6e9ee', '#c8ced8', '#ecefF3'] : ['#6b7d79', '#627370', '#74857f', '#586965', '#7c8e89'];
  metalCache[variant] = make(256, (g, S) => {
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
  });
  return metalCache[variant];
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
