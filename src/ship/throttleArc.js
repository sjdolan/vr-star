// ---------------------------------------------------------------------------
// throttleArc.js - where your throttle is set, on a thin arc just outside the shield arc (the throttle is your left hand).
//
//   The notch is zero. The arc fills upwards from it for ahead (THR) and downwards for reverse (REV, yellow); at zero it says STOP.
//   It shows the lever, not the speed: the ship takes a moment to catch up.
//   Two marks, one ahead and one in reverse, show the least throttle that gives full turning (cornering.js). Turning goes by the
//   ship's real speed, so the marks light up green only while it is fast enough: in a boost or a drift too.
//
// It hangs on ctx.view (main.js) like the shield and hull arcs. A gunner does not see it: the AI has the throttle then.
// One mesh, recoloured only when the throttle moves a step, and labels drawn once, so it costs next to nothing.
// Sizes: CONFIG.hud.throttleArc.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { cornerSpeed } from './cornering.js';

const DEG = Math.PI / 180;

// How many steps are lit from the notch: + = ahead, - = reverse. Never 0 while the throttle is set to anything.
export function throttleSteps(throttle, perStep) {
  if (Math.abs(throttle) < 0.005) return 0;
  return Math.sign(throttle) * Math.max(1, Math.round(Math.abs(throttle) / perStep));
}

export function createThrottleArc(view) {
  const A = CONFIG.hud.throttleArc, back = CONFIG.flight.reverseMax, dist = CONFIG.weapons.convergence;
  const at = (deg) => dist * Math.tan(deg * DEG);
  const nBack = Math.round(back / A.step), N = nBack + Math.round(1 / A.step), span = 2 * A.halfSpanDeg / N;
  const base = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false };
  const root = new THREE.Group(); root.name = 'throttleArc'; root.position.z = -dist; root.visible = false; view.add(root);

  // N steps counted from full reverse (bottom) to full ahead (top), then the notch at zero; four corners each
  const pos = [], idx = [];
  const block = (degIn, degOut, a0, a1) => {
    const b = pos.length / 3;
    for (const [r, a] of [[at(degIn), a0], [at(degOut), a0], [at(degOut), a1], [at(degIn), a1]]) pos.push(-Math.cos(a * DEG) * r, Math.sin(a * DEG) * r, 0);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  for (let i = 0; i < N; i++) block(A.innerDeg, A.outerDeg, -A.halfSpanDeg + i * span, -A.halfSpanDeg + (i + 1) * span);
  const zero = -A.halfSpanDeg + nBack * span;
  block(A.innerDeg - A.notchDeg, A.outerDeg + A.notchDeg, zero - 0.4, zero + 0.4);
  const marks = [1, -1].map(() => { block(A.innerDeg, A.outerDeg, 0, 0); return pos.length / 3 - 4; });   // (placed by placeMarks)
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const colors = new THREE.Float32BufferAttribute(new Float32Array((N + 3) * 4 * 4), 4);   // (rgb + how solid)
  geo.setAttribute('color', colors); geo.setIndex(idx);
  const arc = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, ...base }));
  arc.renderOrder = 1001; root.add(arc);
  const ahead = new THREE.Color(A.color), reverse = new THREE.Color(A.reverseColor);
  const paint = (i, col, alpha) => { for (let k = 0; k < 4; k++) colors.setXYZW(i * 4 + k, col.r, col.g, col.b, alpha); };
  const turning = new THREE.Color(A.turnColor);
  paint(N, ahead, 1);
  // The marks stand on the throttle that settles at the corner speed: a pointer on the outside of the arc.
  let placed = null;
  function placeMarks(frac) {
    if (frac === placed) return;
    placed = frac;
    marks.forEach((b, k) => {
      const a = zero + (k ? -1 : 1) * frac / A.step * span, p = geo.attributes.position;
      [[A.outerDeg + 0.15, 0], [A.outerDeg + 1.1, -1], [A.outerDeg + 1.1, 1], [A.outerDeg + 0.15, 0]].forEach(([r, s], i) =>
        p.setXYZ(b + i, -Math.cos((a + s * 1.6) * DEG) * at(r), Math.sin((a + s * 1.6) * DEG) * at(r), 0));
      p.needsUpdate = true;
    });
  }

  // the word under the arc: three little pictures, one shown at a time
  const labels = {};
  for (const [word, col] of [['THR', A.color], ['STOP', A.color], ['REV', A.reverseColor]]) {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 48;
    const g = cv.getContext('2d'); g.font = 'bold 34px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 6; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,10,20,0.8)'; g.strokeText(word, 64, 25);
    g.fillStyle = col; g.fillText(word, 64, 25);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), ...base }));
    const a = (A.halfSpanDeg + A.labelGapDeg) * DEG, r = at((A.innerDeg + A.outerDeg) / 2);
    s.scale.set(at(A.labelDeg), at(A.labelDeg) * 48 / 128, 1); s.position.set(-Math.cos(a) * r, -Math.sin(a) * r, 0);
    s.renderOrder = 1001; s.visible = false; root.add(s); labels[word] = s;
  }

  let shown = null, full = null;
  return {
    object: root,
    get steps() { return shown; }, get fullTurn() { return full; },
    update(dt, ctx) {
      const p = ctx.player;
      root.visible = !!p && !p.dead && !!ctx.game && ctx.game.state === 'playing' && !(ctx.seats && ctx.seats.gunner);
      if (!root.visible) return;
      const F = CONFIG.flight, fs = ctx.flight.state, corner = cornerSpeed(F.maxSpeed);
      placeMarks(corner / F.maxSpeed);
      const quick = (fs.drift ? fs.vel.length() : Math.abs(fs.speed)) >= corner - 0.5;   // (the speed flight.js turns by)
      if (quick !== full) {
        full = quick;
        for (const i of [N + 1, N + 2]) paint(i, full ? turning : ahead, full ? 1 : A.turnOff);
        colors.needsUpdate = true;
      }
      const n = throttleSteps(ctx.controls.throttle, A.step);
      if (n === shown) return;
      shown = n;
      for (let i = 0; i < N; i++) {
        const k = i - nBack, lit = n > 0 ? k >= 0 && k < n : k < 0 && k >= n;
        paint(i, k < 0 ? reverse : ahead, lit ? A.opacity : A.emptyOpacity);
      }
      colors.needsUpdate = true;
      const word = n > 0 ? 'THR' : n < 0 ? 'REV' : 'STOP';
      for (const w in labels) labels[w].visible = w === word;
    },
  };
}
