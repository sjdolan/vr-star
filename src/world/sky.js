// ---------------------------------------------------------------------------
// sky.js - things hanging in the sky, endlessly far away: moons, a ringed planet, extra suns, a nebula.
// Each is a flat picture painted once on a canvas (two triangles, one draw call) that faces the middle of the arena and rides
// along with the ship. (A flat Mesh, not a Sprite: a sprite would stay upright on your screen while you roll.)
// They are drawn after the stars and before the planet, so they hide stars and set behind the horizon.
//   CONFIG.world.sky (src/maps.js) = [{ kind, dir: [x, y, z], size: degrees across, roll: degrees, ...colours }]
//   kinds: 'moon' { color, dark }, 'shattered' { color, dark, glow }, 'ringed' { color, dark, ring }, 'sun' { color }, 'retrosun' { top, bottom }, 'nebula' { colors }
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const DIST = 4600, N = 512, H = N / 2;

// A steady random number maker, so the same moon has the same craters every time.
function dice(seed) { let s = seed * 9301 + 49297; return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * (s / 2147483647); }; }

// A cartoon moon: a disc with craters, then a hard-edged shadow on the side away from the light (lx, ly).
function disc(g, x, y, r, color, dark, lx, ly, rand, bands = false) {
  g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip();
  g.fillStyle = color; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  g.globalAlpha = 0.28; g.fillStyle = dark;
  if (bands) for (let i = 0; i < 9; i++) { const yy = y - r + rand(0, 2 * r), t = rand(0.03, 0.14) * r; g.beginPath(); g.ellipse(x, yy, r * 1.2, t, 0, 0, 7); g.fill(); }
  else for (let i = 0; i < 34; i++) { const a = rand(0, 6.28), d = Math.sqrt(rand()) * r * 0.95, c = r * (0.025 + 0.15 * Math.pow(rand(), 3)); g.beginPath(); g.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d, c, c * (1 - 0.4 * d / r), a, 0, 7); g.fill(); }
  // the night side: everything outside a circle pushed toward the light, in two steps
  for (const [k, al] of [[0.42, 0.5], [0.62, 0.72]]) { g.globalAlpha = al; g.fillStyle = '#04050c'; g.beginPath(); g.rect(x - 2 * r, y - 2 * r, 4 * r, 4 * r); g.moveTo(x + lx * r * k + r * 1.04, y + ly * r * k); g.arc(x + lx * r * k, y + ly * r * k, r * 1.04, 0, -Math.PI * 2, true); g.closePath(); g.fill(); }
  g.restore();
}

const PAINT = {
  moon(g, o, lx, ly, rand) { disc(g, H, H, H * 0.96, o.color, o.dark, lx, ly, rand, o.bands); },
  ringed(g, o, lx, ly, rand) {
    const r = H * 0.46;
    const ring = (front) => { g.save(); g.beginPath(); g.rect(0, front ? H : 0, N, H); g.clip(); for (let i = 0; i < 26; i++) { const k = 1.3 + i * 0.031; if (i === 15 || i === 16) continue; g.globalAlpha = 0.35 + 0.5 * rand(); g.strokeStyle = o.ring; g.lineWidth = r * 0.027; g.beginPath(); g.ellipse(H, H, r * k, r * k * 0.24, 0, 0, 7); g.stroke(); } g.restore(); };
    ring(false); disc(g, H, H, r, o.color, o.dark, lx, ly, rand, true); ring(true);
  },
  shattered(g, o, lx, ly, rand) {   // a moon with a great bite blown out of it, the pieces hanging beside it
    g.save(); disc(g, H * 0.86, H, H * 0.7, o.color, o.dark, lx, ly, rand);
    const edge = [];
    for (let i = 0; i <= 12; i++) edge.push([H * (1.12 + 0.16 * Math.sin(i * 2.1) + rand(-0.05, 0.05)), N * i / 12]);
    g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.moveTo(N, 0); for (const [x, y] of edge) g.lineTo(x, y); g.lineTo(N, N); g.fill();
    g.globalCompositeOperation = 'source-atop'; g.strokeStyle = o.glow; g.lineWidth = 9; g.beginPath(); edge.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();   // the hot broken edge
    g.restore();
    for (let i = 0; i < 26; i++) {
      const s = H * (0.02 + 0.13 * Math.pow(rand(), 2.5)), x = H * rand(1.3, 1.88), y = H * (1 + rand(-0.62, 0.62) * (2.05 - x / H)), n = 6, off = [];
      for (let k = 0; k < n; k++) { const a = (k / n) * 6.283, q = s * rand(0.7, 1.15); off.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); }
      g.beginPath(); off.forEach(([a, b], k) => (k ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); g.fillStyle = o.dark; g.fill();
      g.save(); g.clip(); g.fillStyle = o.color; g.beginPath(); g.arc(x + lx * s * 0.8, y + ly * s * 0.8, s, 0, 7); g.fill(); g.restore();
    }
  },
  sun(g, o) {
    const gr = g.createRadialGradient(H, H, 0, H, H, H);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.2, '#ffffff'); gr.addColorStop(0.25, o.color); gr.addColorStop(0.32, o.color + '66'); gr.addColorStop(1, o.color + '00');
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
  },
  retrosun(g, o) {   // the synthwave sun: a gradient disc cut into stripes toward the bottom
    const r = H * 0.72, glow = g.createRadialGradient(H, H, r * 0.9, H, H, H);
    glow.addColorStop(0, o.bottom + '88'); glow.addColorStop(1, o.bottom + '00'); g.fillStyle = glow; g.fillRect(0, 0, N, N);
    g.save(); g.beginPath(); g.arc(H, H, r, 0, 7); g.clip();
    const gr = g.createLinearGradient(0, H - r, 0, H + r); gr.addColorStop(0, o.top); gr.addColorStop(0.5, o.mid); gr.addColorStop(1, o.bottom);
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
    g.fillStyle = '#12041f'; for (let i = 0; i < 7; i++) g.fillRect(0, H - r * 0.02 + i * r * 0.15, N, r * (0.018 + i * 0.012));
    g.restore();
  },
  nebula(g, o, lx, ly, rand) {
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 110; i++) {
      const t = rand(-1, 1), a = 0.5 * Math.sin(t * 3), x = H + t * H * 0.72, y = H + (a * 0.5 + rand(-0.32, 0.32) * (1.1 - Math.abs(t))) * H, r = H * rand(0.06, 0.26);
      const c = o.colors[Math.floor(rand(0, o.colors.length))], gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, c + '17'); gr.addColorStop(1, c + '00'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
  },
};
const LIT = { sun: true, retrosun: false, nebula: true };   // true = light added to the sky; the rest are painted over it

export function addSkyObjects(sky, list, sunDir) {
  list.forEach((o, i) => {
    const c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d');
    const mat = new THREE.MeshBasicMaterial({ transparent: false, depthWrite: false, toneMapped: false, fog: false });   // (not "transparent": those are drawn after the planet)
    if (LIT[o.kind]) mat.blending = THREE.AdditiveBlending;
    else { mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.SrcAlphaFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor; }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    m.position.set(...o.dir).normalize().multiplyScalar(DIST + i);
    m.scale.setScalar(2 * DIST * Math.tan(((o.size || 10) * Math.PI) / 360));
    m.lookAt(0, 0, 0);   // (a Mesh's lookAt turns its +z, the plane's face, to the arena)
    m.rotateZ(((o.roll || 0) * Math.PI) / 180);
    // which way the light comes from, on the picture (canvas y runs down)
    const l = sunDir.clone().applyQuaternion(m.quaternion.clone().invert()), k = Math.hypot(l.x, l.y) || 1;
    PAINT[o.kind](g, o, l.x / k, -l.y / k, dice(i + 3 + (o.seed || 0)));
    mat.map = new THREE.CanvasTexture(c); mat.map.colorSpace = THREE.SRGBColorSpace; mat.map.anisotropy = 4;
    m.renderOrder = -19 + i * 0.01; m.frustumCulled = true; m.name = 'sky:' + o.kind;
    sky.add(m);
  });
}
