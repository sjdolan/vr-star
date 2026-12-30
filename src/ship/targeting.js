// ---------------------------------------------------------------------------
// targeting.js - pick a target to chase and show where it is.
//
//   Press the target button (controls.targetNext):
//     first press  -> locks the target closest to your crosshair
//     next presses -> cycle through the others (next closest to the crosshair)
//   When the locked target is destroyed, the lock jumps to the next target
//   closest to the crosshair (as soon as one exists).
//
// HUD (fixed to ctx.view, the ship's nose or a gunner's aim, so it works in VR too):
//   - the locked target gets a yellow bracket (drawn by the target itself)
//   - a lead pip shows where to aim; once it is inside the gimbal ring the cannons auto-lead it (pip turns green)
//   - an arrow beside the crosshair points toward the target when it is off to the side
//   - a readout under the crosshair shows its name, distance and shield/hull (or hits left)
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { solveLead } from '../weapons/lead.js';

const DEG = Math.PI / 180;

export function createTargeting(ship, view) {
  const T = CONFIG.targeting;
  const dist = CONFIG.weapons.convergence;
  const hudMat = { depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true };

  const hud = new THREE.Group();
  hud.position.set(0, 0, -dist);
  view.add(hud);

  // Arrow: a triangle pointing +Y; rotated around Z to aim at the target.
  const arrowMat = new THREE.MeshBasicMaterial({ color: T.color, ...hudMat });
  const shape = new THREE.Shape();
  const a = dist * Math.tan(1.1 * DEG); // arrow half-size
  shape.moveTo(0, a * 1.4); shape.lineTo(a, -a * 0.8); shape.lineTo(0, -a * 0.2); shape.lineTo(-a, -a * 0.8); shape.closePath();
  const arrow = new THREE.Mesh(new THREE.ShapeGeometry(shape), arrowMat);
  arrow.renderOrder = 1001;
  arrow.visible = false;
  hud.add(arrow);

  // Lead pip: a ring with a dot, drawn where the target WILL be when a bolt gets there.
  // Put the crosshair on it and your shots land. (Same crosshair-distance trick as the arrow.)
  const pipCanvas = document.createElement('canvas');
  pipCanvas.width = pipCanvas.height = 64;
  const pg = pipCanvas.getContext('2d');
  pg.strokeStyle = '#fff'; pg.fillStyle = '#fff'; pg.lineWidth = 6;
  pg.beginPath(); pg.arc(32, 32, 22, 0, Math.PI * 2); pg.stroke();
  pg.beginPath(); pg.arc(32, 32, 4.5, 0, Math.PI * 2); pg.fill();
  const pipMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(pipCanvas), color: T.leadColor, ...hudMat });
  const pip = new THREE.Sprite(pipMat);
  pip.renderOrder = 1002;
  pip.visible = false;
  hud.add(pip);
  const pipSize = dist * Math.tan(2.4 * DEG);
  const onColor = new THREE.Color(T.leadOnColor), offColor = new THREE.Color(T.leadColor);
  const pipDir = new THREE.Vector3(), leadV = new THREE.Vector3(), shipVel = new THREE.Vector3(), invQ = new THREE.Quaternion();

  // Faint ring showing how far the gimbal can swing the cannons off your nose.
  const baseCone = CONFIG.weapons.gimbal.coneDeg;
  const coneR = dist * Math.tan(baseCone * DEG);
  const coneRing = new THREE.Mesh(new THREE.RingGeometry(coneR * 0.985, coneR, 64),
    new THREE.MeshBasicMaterial({ color: T.leadOnColor, opacity: 0.22, ...hudMat }));
  coneRing.renderOrder = 1000;
  coneRing.visible = false;
  hud.add(coneRing);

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
  let lastKey = '', lastOf = null, nextDraw = 0;
  // Line 1: name and distance. Line 2: the target's shield and hull bars (or "hits left" for drones).
  function draw(key, name, range, t) {
    if (key === lastKey || (t === lastOf && performance.now() < nextDraw)) return;
    lastKey = key; lastOf = t; nextDraw = performance.now() + 1000 / CONFIG.cockpit.targetFps;   // (a new target shows at once)
    g2.clearRect(0, 0, 512, 128);
    g2.fillStyle = 'rgba(0,10,20,0.45)'; g2.fillRect(0, 0, 512, 128);
    g2.strokeStyle = '#ffd21a'; g2.lineWidth = 3; g2.strokeRect(2, 2, 508, 124);
    g2.fillStyle = '#ffd21a'; g2.font = 'bold 40px system-ui, sans-serif';
    g2.textAlign = 'center'; g2.textBaseline = 'middle';
    g2.fillText(`${name}  ${range} m`, 256, 36, 490);   // (long names are squeezed to fit)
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

  // Alive opponents (never your wingman), sorted by angle from the nose (closest to the crosshair first).
  function sortedTargets(ctx) {
    const list = [];
    for (const t of ctx.targets) {
      if (t.dead || (t.team && t.team === ctx.player.team)) continue; // only opponents can be locked
      local.copy(t.position); view.worldToLocal(local).normalize();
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
    get pip() { return pip; }, // the lead pip sprite (position is in ship space; used by tests)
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
      // A lock left over from the last mission: that rock is gone, or that pilot flies on your side now.
      if (selected && ((selected.team && selected.team === ctx.player.team) || !ctx.targets.includes(selected))) { select(null, ctx); want = true; }
      if (want && !selected) {
        const list = sortedTargets(ctx);
        if (list.length) { select(list[0], ctx); want = false; }
      }

      // --- HUD ---
      if (!selected) { arrow.visible = false; readout.visible = false; pip.visible = false; coneRing.visible = false; ctx.gimbalOn = false; ctx.gimbalAim = null; return; }
      local.copy(selected.position); view.worldToLocal(local);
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

      // Lead pip + gimbal
      pip.visible = false; coneRing.visible = false; ctx.gimbalOn = false; ctx.gimbalAim = null;
      const gunner = ctx.seats && ctx.seats.gunner;   // (a turret has no gimbal: you lead the target yourself)
      if (T.leadIndicator && selected.velocity && !gunner) {
        const W = CONFIG.weapons, fl = ctx.flight.state;
        shipVel.copy(fl.velocity);
        const tHit = solveLead(leadV, ship.position, shipVel, selected.position, selected.velocity, W.boltSpeed, W.boltLife);
        if (tHit > 0) {                                                       // else out of range: bolts fizzle first
          invQ.copy(ship.quaternion).invert();
          pipDir.copy(leadV).applyQuaternion(invQ).normalize();               // direction to fire, in ship space
          const off = Math.acos(Math.max(-1, Math.min(1, -pipDir.z))) / DEG;  // degrees from the nose
          if (pipDir.z < 0 && off < T.leadHideDeg) {
            pip.visible = true;
            pip.position.copy(pipDir).multiplyScalar(dist);
            // Gimbal "on": the lead point is inside the cone, so the cannons auto-aim at it.
            const on = W.gimbal.enabled && off <= W.gimbal.coneDeg;
            ctx.gimbalOn = on;
            ctx.gimbalAim = on ? pipDir : null; // ship-space direction the cannons are aimed (the crosshair follows it)
            pipMat.color.copy(on ? onColor : offColor);
            pip.scale.setScalar(pipSize * (on ? 1.25 : 1));
          }
          coneRing.visible = W.gimbal.enabled;
          coneRing.scale.setScalar(Math.tan(W.gimbal.coneDeg * DEG) / Math.tan(baseCone * DEG)); // (rhythm mode widens the cone)
        }
      }

      const r5 = Math.round(range / 5) * 5;
      const key = [selected.name, r5, Math.ceil(selected.shield || 0), Math.ceil(selected.hull || selected.health || 0)].join('|');
      draw(key, selected.name || 'TARGET', r5, selected);
      readout.visible = true;
    },
  };
}
