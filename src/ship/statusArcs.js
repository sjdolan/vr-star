// ---------------------------------------------------------------------------
// statusArcs.js - your own shield and hull beside the crosshair, so you can check them without looking away from the beat.
//
//   left arc  = shield (blue), right arc = hull (orange). They empty from the top down, turn red when low, and an empty shield blinks.
//   In a turret a small line under the crosshair also names the loaded gun and the other one you can swap to.
//
// It hangs on ctx.view (main.js), so it follows a gunner's aim. Both arcs are one mesh: colours are only rewritten when something
// changes (or blinks). Sizes and limits: CONFIG.hud.arcs.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180;

export function createStatusArcs(view) {
  const A = CONFIG.hud.arcs, COL = CONFIG.cockpit.colors, dist = CONFIG.weapons.convergence;
  const at = (deg) => dist * Math.tan(deg * DEG), N = A.segments;
  const base = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false };
  const root = new THREE.Group(); root.name = 'statusArcs'; root.position.z = -dist; root.visible = false; view.add(root);

  // --- the two arcs: N blocks a side, counted from the bottom up; four corners a block ---
  const pos = [], idx = [], r0 = at(A.innerDeg), r1 = at(A.outerDeg), step = 2 * A.halfSpanDeg / N;
  for (const side of [-1, 1]) for (let i = 0; i < N; i++) {
    const a0 = (-A.halfSpanDeg + i * step + A.gapDeg / 2) * DEG, a1 = (-A.halfSpanDeg + (i + 1) * step - A.gapDeg / 2) * DEG, b = pos.length / 3;
    for (const [r, a] of [[r0, a0], [r1, a0], [r1, a1], [r0, a1]]) pos.push(side * Math.cos(a) * r, Math.sin(a) * r, 0);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const colors = new THREE.Float32BufferAttribute(new Float32Array(N * 2 * 4 * 4), 4);   // (rgb + how solid)
  geo.setAttribute('color', colors); geo.setIndex(idx);
  const arcs = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, forceSinglePass: true, ...base }));
  arcs.renderOrder = 1001; root.add(arcs);
  const shieldCol = new THREE.Color(COL.shield), hullCol = new THREE.Color(COL.main), warnCol = new THREE.Color(COL.warn);
  function paint(side, lit, col, dim) {
    for (let i = 0; i < N; i++) {
      const alpha = i < lit ? A.opacity : dim;
      for (let k = 0; k < 4; k++) colors.setXYZW((side * N + i) * 4 + k, col.r, col.g, col.b, alpha);
    }
  }

  // --- the gunner's line ---
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 48;
  const g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv);
  const line = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, ...base }));
  line.scale.set(at(A.gunLabelDeg), at(A.gunLabelDeg) * 48 / 512, 1); line.position.y = -at(A.gunLineDeg); line.renderOrder = 1001; line.visible = false;
  root.add(line);
  let lineKey = '';
  function drawLine(str, col) {
    if (str === lineKey) return;
    lineKey = str;
    g.clearRect(0, 0, 512, 48); g.font = 'bold 32px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 6; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,10,20,0.8)'; g.strokeText(str, 256, 25, 500);
    g.fillStyle = col; g.fillText(str, 256, 25, 500);
    tex.needsUpdate = true;
  }

  let key = '';
  return {
    object: root, line,
    update(dt, ctx) {
      const p = ctx.player, d = p && p.defenses;
      root.visible = !!d && !p.dead && !!ctx.game && ctx.game.state === 'playing';
      if (!root.visible) return;
      const sf = d.shield / d.maxShield, hf = d.hull / d.maxHull;
      const blocks = (f) => (f <= 0 ? 0 : Math.max(1, Math.round(f * N)));   // (never looks empty while something is left)
      const down = d.shield <= 0, blink = (down || hf < A.lowHull) && Math.sin(ctx.elapsed * 9) > 0;
      const k = `${blocks(sf)}|${blocks(hf)}|${sf < A.lowShield}|${hf < A.lowHull}|${down}|${blink}`;
      if (k !== key) {
        key = k;
        paint(0, blocks(sf), sf < A.lowShield ? warnCol : shieldCol, down && blink ? A.blinkOpacity : A.emptyOpacity);
        paint(1, blocks(hf), hf < A.lowHull ? warnCol : hullCol, hf < A.lowHull && blink ? A.blinkOpacity : A.emptyOpacity);
        colors.needsUpdate = true;
      }
      const gun = ctx.seats && ctx.seats.gunner && ctx.turretGuns;
      line.visible = !!gun;
      if (gun) drawLine(ctx.seats.hint || ctx.turretGuns.shortLabel(ctx.controls.vr), ctx.turretGuns.mode === 'plasma' ? '#40ffb0' : '#ffb040');
    },
  };
}
