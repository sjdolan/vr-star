// ---------------------------------------------------------------------------
// objectiveArrows.js - arrows on the HUD that point at the mission's key objectives (the next ring, the nearest cargo pod, the
// freighter you are guarding...).
//
//   createObjectiveArrows(ctx, ship) -> { show(aims) }
//     aims = up to CONFIG.run.objectives.arrows.max of { pos: Vector3, label: 'RING', color: '#35e0ff', ship: the ship it is, if any }
//     Call it every frame; an empty list (or none) hides them all.
// They sit on a ring round the crosshair, outside the yellow target arrow, each with a name and distance. An arrow hides once its
// objective is in front of you, and while that ship is your locked target (the yellow arrow already points at it).
// Behind you: it blinks. They hang on ctx.view like the rest of the HUD (the nose of the ship, or a gunner's aim), so it works in VR.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180;

export function createObjectiveArrows(ctx, ship) {
  const A = CONFIG.run.objectives.arrows, dist = CONFIG.weapons.convergence;
  const base = { depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true };
  const at = (deg) => dist * Math.tan(deg * DEG);
  const root = new THREE.Group(); root.position.set(0, 0, -dist); ctx.view.add(root);
  // a double chevron, so it does not look like the target arrow
  const s = at(A.sizeDeg), geo = new THREE.BufferGeometry(), v = [];
  for (const y of [0.55, -0.55]) for (const m of [1, -1]) {
    const tip = [0, (y + 0.7) * s], tipIn = [0, (y + 0.15) * s], out = [m * s, (y - 0.35) * s], outIn = [m * s, (y - 0.9) * s];
    const q = [tip, tipIn, out, tipIn, outIn, out];
    for (const [px, py] of q) v.push(px, py, 0);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  const items = [];
  for (let i = 0; i < A.max; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, forceSinglePass: true, ...base });
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 1001; mesh.visible = false; root.add(mesh);
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 40;
    const tex = new THREE.CanvasTexture(cv);
    const text = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, ...base })); text.renderOrder = 1001; text.visible = false;
    text.scale.set(at(A.labelDeg), at(A.labelDeg) * 40 / 256, 1); root.add(text);
    items.push({ mesh, mat, g: cv.getContext('2d'), tex, text, key: '' });
  }
  function write(it, str, color) {
    const key = str + color;
    if (key === it.key) return;
    it.key = key;
    const g = it.g;
    g.clearRect(0, 0, 256, 40);
    g.font = 'bold 28px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 5; g.strokeStyle = 'rgba(0,10,20,0.8)'; g.strokeText(str, 128, 21, 250);
    g.fillStyle = color; g.fillText(str, 128, 21, 250);
    it.tex.needsUpdate = true;
  }
  const p = new THREE.Vector3(), placed = [];
  function show(aims) {
    placed.length = 0;
    const locked = ctx.targeting && ctx.targeting.selected;
    for (let i = 0; i < items.length; i++) {
      const it = items[i], a = aims && aims[i];
      it.mesh.visible = it.text.visible = false;
      if (!a || (ctx.player && ctx.player.dead) || (a.ship && a.ship === locked)) continue;
      ctx.view.worldToLocal(p.copy(a.pos));   // (your view: the nose, or a gunner's aim)
      const d = p.length();
      if (d < 1 || Math.acos(Math.max(-1, Math.min(1, -p.z / d))) / DEG < A.hideDeg) continue;
      let ang = Math.atan2(p.y, p.x);
      for (const o of placed) {   // two objectives the same way: fan them out so the labels can be read
        const off = Math.atan2(Math.sin(ang - o), Math.cos(ang - o));
        if (Math.abs(off) < A.spreadDeg * DEG) ang = o + (off < 0 ? -1 : 1) * A.spreadDeg * DEG;
      }
      placed.push(ang);
      const x = Math.cos(ang), y = Math.sin(ang), r = at(A.ringDeg);
      it.mesh.visible = it.text.visible = true;
      it.mesh.position.set(x * r, y * r, 0); it.mesh.rotation.z = ang - Math.PI / 2;
      it.text.position.set(x * r * 1.1 + x * at(A.labelDeg) * 0.5, y * r * 1.1 + y * at(1.8), 0);
      it.mat.color.set(a.color);
      it.mat.opacity = it.text.material.opacity = p.z > 0 && Math.sin(ctx.elapsed * 10) < 0 ? 0.45 : 1;
      write(it, `${a.label} ${d < 1000 ? Math.round(d / 20) * 20 + ' m' : (d / 1000).toFixed(1) + ' km'}`, a.color);
    }
  }
  return { show, items };
}
