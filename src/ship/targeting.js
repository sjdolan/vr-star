// ---------------------------------------------------------------------------
// targeting.js - pick a target to chase and show where it is.
//
//   Press the target button (controls.targetNext):
//     first press  -> locks the target closest to your crosshair
//     next presses -> cycle through the others (next closest to the crosshair)
//   When the locked target is destroyed, the lock jumps to the next target
//   closest to the crosshair (as soon as one exists).
//
// HUD (fixed to the ship, so it works in VR too):
//   - the locked target gets a yellow bracket (drawn by the target itself)
//   - an arrow beside the crosshair points toward the target when it is off to the side
//   - a readout under the crosshair shows its name, distance and shield/hull (or hits left)
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180;

export function createTargeting(ship) {
  const T = CONFIG.targeting;
  const dist = CONFIG.weapons.convergence;
  const hudMat = { depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true };

  const hud = new THREE.Group();
  hud.position.set(0, 0, -dist);
  ship.add(hud);

  // Arrow: a triangle pointing +Y; rotated around Z to aim at the target.
  const arrowMat = new THREE.MeshBasicMaterial({ color: T.color, ...hudMat });
  const shape = new THREE.Shape();
  const a = dist * Math.tan(1.1 * DEG); // arrow half-size
  shape.moveTo(0, a * 1.4); shape.lineTo(a, -a * 0.8); shape.lineTo(0, -a * 0.2); shape.lineTo(-a, -a * 0.8); shape.closePath();
  const arrow = new THREE.Mesh(new THREE.ShapeGeometry(shape), arrowMat);
  arrow.renderOrder = 1001;
  arrow.visible = false;
  hud.add(arrow);

  // Readout: text drawn onto a canvas, shown on a sprite below the crosshair.
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const g2 = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  const readout = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, ...hudMat }));
  const rw = dist * Math.tan(15 * DEG);
  readout.scale.set(rw, rw * (128 / 512), 1);
  readout.position.set(0, -dist * Math.tan(9.5 * DEG), 0);
  readout.renderOrder = 1001;
  readout.visible = false;
  hud.add(readout);
  let lastKey = '';
  // Line 1: name and distance. Line 2: the target's shield and hull bars (or "hits left" for drones).
  function draw(key, name, range, t) {
    if (key === lastKey) return;
    lastKey = key;
    g2.clearRect(0, 0, 512, 128);
    g2.fillStyle = 'rgba(0,10,20,0.45)'; g2.fillRect(0, 0, 512, 128);
    g2.strokeStyle = '#ffd21a'; g2.lineWidth = 3; g2.strokeRect(2, 2, 508, 124);
    g2.fillStyle = '#ffd21a'; g2.font = 'bold 40px system-ui, sans-serif';
    g2.textAlign = 'center'; g2.textBaseline = 'middle';
    g2.fillText(`${name}  ${range} m`, 256, 36);
    if (t.maxShield) {
      const bar = (x, label, v, max, col) => {
        g2.font = 'bold 26px system-ui, sans-serif'; g2.textAlign = 'left'; g2.fillStyle = col;
        g2.fillText(label, x, 94);
        g2.strokeStyle = col; g2.lineWidth = 2; g2.strokeRect(x + 62, 78, 150, 32);
        g2.fillRect(x + 64, 80, Math.max(0, 146 * v / max), 28);
      };
      bar(24, 'SH', t.shield, t.maxShield, '#4fc8ff');
      bar(268, 'HULL', t.hull, t.maxHull, t.hull / t.maxHull < 0.35 ? '#ff4a3a' : '#ffa31a');
    } else if (t.maxHealth) {
      g2.font = 'bold 34px system-ui, sans-serif'; g2.textAlign = 'center';
      g2.fillText(`HITS ${Math.max(0, Math.ceil(t.health))}/${t.maxHealth}`, 256, 94);
    }
    tex.needsUpdate = true;
  }

  let selected = null;
  let want = CONFIG.targeting.autoLock; // true while we are waiting to lock a (replacement) target
  let wasDown = false;
  const local = new THREE.Vector3();

  // Alive targets, sorted by angle from the nose (closest to the crosshair first).
  function sortedTargets(ctx) {
    const list = [];
    for (const t of ctx.targets) {
      if (t.dead) continue;
      local.copy(t.position); ship.worldToLocal(local).normalize();
      list.push({ t, angle: Math.acos(Math.max(-1, Math.min(1, -local.z))) });
    }
    return list.sort((p, q) => p.angle - q.angle).map((e) => e.t);
  }

  function select(t, ctx) {
    if (selected && selected.setSelected) selected.setSelected(false);
    selected = t;
    if (selected && selected.setSelected) selected.setSelected(true);
    if (t) ctx.entities.emit('targetSelected', { target: t });
  }

  return {
    get selected() { return selected; },
    update(dt, ctx) {
      // Button press (edge): lock the first / cycle to the next.
      const down = ctx.controls.targetNext;
      if (down && !wasDown) {
        const list = sortedTargets(ctx);
        if (list.length) {
          const i = list.indexOf(selected);
          select(list[(i + 1) % list.length], ctx); // i = -1 when nothing is locked -> first
          want = false;
        }
      }
      wasDown = down;

      // Locked target destroyed: move on to the next closest to the crosshair.
      if (selected && selected.dead) { selected = null; want = true; }
      if (want && !selected) {
        const list = sortedTargets(ctx);
        if (list.length) { select(list[0], ctx); want = false; }
      }

      // --- HUD ---
      if (!selected) { arrow.visible = false; readout.visible = false; return; }
      local.copy(selected.position); ship.worldToLocal(local);
      const range = local.length();
      local.normalize();
      const angle = Math.acos(Math.max(-1, Math.min(1, -local.z))) / DEG;

      // Arrow: on a ring around the crosshair, pointing toward the target's direction.
      const show = angle > T.arrowHideDeg;
      arrow.visible = show;
      if (show) {
        const ang = Math.atan2(local.y, local.x);
        const ring = dist * Math.tan(T.arrowRingDeg * DEG);
        arrow.position.set(Math.cos(ang) * ring, Math.sin(ang) * ring, 0);
        arrow.rotation.z = ang - Math.PI / 2;
        // Behind you: the arrow blinks red as a "turn around" warning.
        const behind = local.z > 0;
        arrowMat.color.set(behind ? 0xff3a2a : T.color);
        arrowMat.opacity = behind ? (Math.sin(ctx.elapsed * 14) > 0 ? 1 : 0.35) : 1;
      }

      const r5 = Math.round(range / 5) * 5;
      const key = [selected.name, r5, Math.ceil(selected.shield || 0), Math.ceil(selected.hull || selected.health || 0)].join('|');
      draw(key, selected.name || 'TARGET', r5, selected);
      readout.visible = true;
    },
  };
}
