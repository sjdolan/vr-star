// ---------------------------------------------------------------------------
// speedArc.js - how fast you are really going, on a thin arc just outside the hull arc: the mirror image of the throttle arc.
//
//   Same scale as the throttle arc, so in steady flight both stand at the same height: throttle left = what you asked for, speed right =
//   what you have. The notch is a standstill. Fills upwards ahead, downwards in reverse (yellow); past top speed the boost fills the
//   short violet piece on top. The number under it is metres per second.
//   Two arrows, one ahead and one in reverse, stand at the slowest speed with full turning (cornering.js). They are green while you
//   have it. In a drift the arc shows the speed you slide at, whichever way that is: turning goes by that too.
//
// It hangs on ctx.view (main.js) like the other arcs. A gunner does not see it: the AI does the flying then.
// One mesh and one small picture (the digits), never redrawn: only corners and colours change, so it is a single draw call.
// Sizes: CONFIG.hud.speedArc.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { cornerSpeed } from './cornering.js';

const DEG = Math.PI / 180;

// The speed the ship turns by (as in flight.js): + = ahead, - = backwards; in a drift the size of the slide.
export const turnSpeed = (fs) => (fs.drift ? fs.vel.length() : fs.speed);

// How many steps are lit from the notch: + = ahead (past `ahead` = in the boost piece), - = reverse. Never 0 while the ship really moves.
export function speedSteps(speed, maxSpeed, boostMultiplier, { step, boostSteps }, reverseMax) {
  const v = Math.abs(speed), ahead = Math.round(1 / step);
  if (v < 0.5) return 0;
  const n = Math.max(1, Math.round(v / maxSpeed / step));
  if (speed < 0) return -Math.min(n, Math.round(reverseMax / step));
  const over = (v / maxSpeed - 1) / Math.max(0.01, boostMultiplier - 1);   // 0 = top speed .. 1 = top boosted speed
  return over < 0.02 ? Math.min(n, ahead) : ahead + Math.max(1, Math.min(boostSteps, Math.round(over * boostSteps)));
}

export function createSpeedArc(view) {
  const A = CONFIG.hud.speedArc, T = CONFIG.hud.throttleArc, reverseMax = CONFIG.flight.reverseMax, dist = CONFIG.weapons.convergence;
  const at = (deg) => dist * Math.tan(deg * DEG);
  const nBack = Math.round(reverseMax / A.step), nAhead = Math.round(1 / A.step), N = nBack + nAhead + A.boostSteps;
  const span = 2 * T.halfSpanDeg / (nBack + nAhead), zero = -T.halfSpanDeg + nBack * span;   // (the throttle arc's own scale)

  // --- the digits, "m/s" and a plain white patch, in one picture ---
  const CELL = 40, H = 64, cv = document.createElement('canvas'); cv.width = 512; cv.height = H;
  const g = cv.getContext('2d'); g.font = 'bold 48px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,10,20,0.8)'; g.fillStyle = '#ffffff';
  for (let d = 0; d < 10; d++) { g.strokeText(d, (d + 0.5) * CELL, H / 2 + 2); g.fillText(d, (d + 0.5) * CELL, H / 2 + 2); }
  g.font = 'bold 30px system-ui, sans-serif'; g.strokeText('m/s', 436, H / 2 + 7); g.fillText('m/s', 436, H / 2 + 7);
  g.fillRect(480, 0, 32, H);
  const UNIT = [402, 470], WHITE = 496 / cv.width;

  // --- the mesh: the steps from full reverse (bottom) to full boost (top), the notch, two arrows (and their dark edges), three digits and the unit ---
  const pos = [], uv = [], idx = [];
  const quad = (corners) => {
    const b = pos.length / 3;
    for (const [x, y] of corners) { pos.push(x, y, 0); uv.push(WHITE, 0.5); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    return b / 4;
  };
  const polar = (r, a) => [Math.cos(a * DEG) * at(r), Math.sin(a * DEG) * at(r)];
  const block = (r0, r1, a0, a1) => quad([polar(r0, a0), polar(r1, a0), polar(r1, a1), polar(r0, a1)]);
  for (let i = 0; i < N; i++) {
    const a = -T.halfSpanDeg + i * span + (i >= nBack + nAhead ? A.boostGapDeg : 0);
    block(T.innerDeg, T.outerDeg, a, a + span);
  }
  const NOTCH = block(T.innerDeg - T.notchDeg, T.outerDeg + T.notchDeg, zero - 0.4, zero + 0.4);
  const none = [[0, 0], [0, 0], [0, 0], [0, 0]];
  const EDGES = [quad(none), quad(none)], ARROWS = [quad(none), quad(none)],   // (each arrow lies on a dark one, a bit bigger, so it shows up over a bright planet)
    DIGITS = [quad(none), quad(none), quad(none)], UNITS = quad(none), QUADS = UNITS + 1;

  const geo = new THREE.BufferGeometry();
  const P = new THREE.Float32BufferAttribute(pos, 3), U = new THREE.Float32BufferAttribute(uv, 2);
  const colors = new THREE.Float32BufferAttribute(new Float32Array(QUADS * 4 * 4), 4);   // (rgb + how solid)
  geo.setAttribute('position', P); geo.setAttribute('uv', U); geo.setAttribute('color', colors); geo.setIndex(idx);
  const root = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(cv), vertexColors: true, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
  }));
  root.name = 'speedArc'; root.position.z = -dist; root.renderOrder = 1001; root.visible = false; root.frustumCulled = false; view.add(root);

  const ahead = new THREE.Color(T.color), reverse = new THREE.Color(T.reverseColor), boost = new THREE.Color(A.boostColor), turning = new THREE.Color(A.turnColor);
  const paint = (q, col, alpha) => { for (let k = 0; k < 4; k++) colors.setXYZW(q * 4 + k, col.r, col.g, col.b, alpha); };
  paint(NOTCH, ahead, 1);
  for (const q of EDGES) paint(q, new THREE.Color(0x000a14), 0.7);

  // The arrows stand outside the arc and point in at the corner speed.
  let placed = null;
  function placeArrows(frac) {
    if (frac === placed) return;
    placed = frac;
    ARROWS.forEach((q, k) => {
      const a = zero + (k ? -1 : 1) * frac / A.step * span, tip = T.outerDeg + 0.4, back = tip + A.arrowDeg;
      const point = (quadNo, r0, r1, half) => [[r0, 0], [r1, -1], [r1, 1], [r0, 0]].forEach(([r, s], i) => P.setXY(quadNo * 4 + i, ...polar(r, a + s * half)));
      point(q, tip, back, A.arrowHalfDeg);
      point(EDGES[k], tip - 0.35, back + 0.18, A.arrowHalfDeg + 1.3);
    });
    P.needsUpdate = true;
  }

  // The number, centred under the arc like the throttle's word.
  const [cx, cy] = polar((T.innerDeg + T.outerDeg) / 2, -(T.halfSpanDeg + T.labelGapDeg)), px = at(A.numberDeg) / H;   // (metres per pixel of the picture)
  const PITCH = 29;   // (digits stand closer together than their cells)
  function glyph(q, x, u0, u1) {
    const w = (u1 - u0) * px / 2, h = H * px / 2;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy], i) => { P.setXY(q * 4 + i, x + sx * w, cy + sy * h); U.setXY(q * 4 + i, (sx < 0 ? u0 : u1) / cv.width, sy < 0 ? 0 : 1); });
  }
  function drawNumber(v) {
    const s = String(Math.min(999, v)), unit = UNIT[1] - UNIT[0];
    let x = cx - (s.length * PITCH + unit) * px / 2;
    DIGITS.forEach((q, i) => {
      if (i >= s.length) { for (let k = 0; k < 4; k++) P.setXY(q * 4 + k, 0, 0); return; }
      glyph(q, x + PITCH * px / 2, s[i] * CELL, (+s[i] + 1) * CELL); x += PITCH * px;
    });
    glyph(UNITS, x + unit * px / 2, ...UNIT);
    P.needsUpdate = U.needsUpdate = true;
  }

  let steps = null, full = null, number = null;
  return {
    object: root,
    get steps() { return steps; }, get fullTurn() { return full; }, get number() { return number; },
    update(dt, ctx) {
      const p = ctx.player;
      root.visible = !!p && !p.dead && !!ctx.game && ctx.game.state === 'playing' && !(ctx.seats && ctx.seats.gunner);
      if (!root.visible) return;
      const F = CONFIG.flight, v = turnSpeed(ctx.flight.state), corner = cornerSpeed(F.maxSpeed);
      placeArrows(corner / F.maxSpeed);
      const quick = Math.abs(v) >= corner - 0.5;
      if (quick !== full) {
        full = quick;
        for (const q of ARROWS) paint(q, full ? turning : ahead, full ? 1 : A.turnOff);
        colors.needsUpdate = true;
      }
      const n = speedSteps(v, F.maxSpeed, F.boostMultiplier, A, reverseMax);
      if (n !== steps) {
        steps = n;
        for (let i = 0; i < N; i++) {
          const k = i - nBack, lit = n > 0 ? k >= 0 && k < n : k < 0 && k >= n;
          paint(i, k < 0 ? reverse : k >= nAhead ? boost : ahead, lit ? T.opacity : T.emptyOpacity);
        }
        for (const q of [...DIGITS, UNITS]) paint(q, n < 0 ? reverse : n > nAhead ? boost : ahead, 1);
        colors.needsUpdate = true;
      }
      const r = Math.round(Math.abs(v));
      if (r !== number) drawNumber(number = r);
    },
  };
}
