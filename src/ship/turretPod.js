// ---------------------------------------------------------------------------
// turretPod.js - the gunner's cockpit round your eyes in a big ship's turret: a glass bubble on thin beams (turretBubble.js),
// light strips, a seat. It is fixed to the ship (not to the swinging barrels), so in VR it never moves with
// the gun, and from inside the turret dome it frames your view. One pod per turret, shown only while you sit in it.
// Built in "up" space (+y = away from the hull); the ventral pod is turned upside down.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { metalTexture, uvBox } from './textures.js';
import { glassMesh } from './glass.js';
import { band, skin } from './collectiveCockpit.js';
import { bubble, lowDash, placeScreen } from './turretBubble.js';
import { collectivePod } from './collectiveBridge.js';
import { CONFIG } from '../config.js';

const flat = (g) => (g.index ? g.toNonIndexed() : g);
function box(p, s) { const g = uvBox(new THREE.BoxGeometry(s[0], s[1], s[2]), s[0], s[1], s[2]); g.translate(p[0], p[1], p[2]); return flat(g); }

// flank: 0 = a top / belly turret; +1 / -1 = a flank turret (Bastion): the pod stays upright and faces outboard.
// face: +1 = the seat faces the bow, -1 = the stern (a top / belly turret faces away from the middle of the ship, like its gun at rest).
// own: the class, on the Collective's ships: their own canopy and seat (collectiveBridge.js).
// root.userData.screen(ctx) = refresh the little display on the gun yoke (seats.js calls it while you sit here).
// root.userData.head = where a VR player's head goes (ship space); root.quaternion = which way they face.
export function createTurretPod(ship, glowMat, eye, up, flank = 0, label = null, face = 1, own = null) {
  const root = new THREE.Group(); root.name = 'turretPod';
  root.position.copy(eye);
  if (flank) root.rotation.y = -flank * Math.PI / 2;
  else root.rotation.set(0, face < 0 ? Math.PI : 0, up < 0 ? Math.PI : 0);
  root.userData.head = root.position.clone();   // a VR player's head: the middle of the bubble
  ship.add(root);
  const kit = own ? collectivePod(own === 'corvette' ? 'talon' : 'bassdrop', glowMat) : sharedPod(glowMat);
  root.add(...kit.meshes); root.userData.panes = kit.panes;   // (panes: where the glass can crack, canopyDamage.js)
  const scope = scopeScreen(label || (up < 0 ? 'VENTRAL' : 'DORSAL'));
  root.userData.screen = scope.update;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.16), new THREE.MeshBasicMaterial({ map: scope.tex, toneMapped: false }));
  placeScreen(scr); root.add(scr);
  root.visible = false;
  return root;
}

// The shared pod: a rounder bubble, a plain seat.
function sharedPod(glowMat) {
  const mat = new THREE.MeshLambertMaterial({ map: metalTexture(), color: 0xdfe8f2, emissive: 0x1a2028 });
  const parts = [], glow = [], yoke = [], yokeGlow = [], B = bubble(8);
  for (const [a, b, wide, thick, lit] of B.beams) band(a, b, wide, thick, parts, lit ? glow : []);
  // the gunner's seat: cushion, high back with wings, headrest, struts to the hoop
  parts.push(box([0, -0.62, 0.2], [0.5, 0.08, 0.5]), box([0, -0.2, 0.5], [0.46, 0.8, 0.08]), box([0, 0.2, 0.52], [0.26, 0.2, 0.08]));
  for (const s of [-1, 1]) parts.push(box([s * 0.25, -0.2, 0.47], [0.06, 0.6, 0.14]), box([s * 0.3, -0.7, 0.36], [0.05, 0.3, 0.05]));
  // gun yoke: a column, a crossbar, two grips with trigger guards, a scope display between them
  yoke.push(box([0, -0.62, -0.42], [0.08, 0.42, 0.08]), box([0, -0.4, -0.42], [0.5, 0.05, 0.06]), box([0, -0.27, -0.47], [0.3, 0.2, 0.03]));
  for (const s of [-1, 1]) {
    { const g = new THREE.CylinderGeometry(0.024, 0.028, 0.16, 10); g.translate(s * 0.24, -0.32, -0.42); yoke.push(flat(g)); }
    yoke.push(box([s * 0.24, -0.23, -0.42], [0.06, 0.03, 0.06]), box([s * 0.24, -0.33, -0.45], [0.012, 0.06, 0.04]));
    yokeGlow.push(box([s * 0.24, -0.213, -0.42], [0.03, 0.006, 0.03]));
  }
  parts.push(lowDash(mergeGeometries(yoke))); glow.push(lowDash(mergeGeometries(yokeGlow)));
  const glass = []; skin(B.mid, B.hoop, glass);   // (tinted only at the sides, so it costs the Quest next to nothing)
  const glassGeo = new THREE.BufferGeometry().setFromPoints(glass); glassGeo.computeVertexNormals();
  return { meshes: [new THREE.Mesh(mergeGeometries(parts), mat), new THREE.Mesh(mergeGeometries(glow), glowMat), glassMesh(glassGeo)], panes: B.panes };
}

// The display on the gun yoke: which turret this is, the loaded gun, and the ship's shield and hull. Redrawn only when one of them changes.
function scopeScreen(name) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c), COL = CONFIG.cockpit.colors, N = 12;
  tex.colorSpace = THREE.SRGBColorSpace;
  let key = '';
  function update(ctx) {
    const d = ctx.player.defenses, sf = Math.max(0, d.shield / d.maxShield), hf = Math.max(0, d.hull / d.maxHull);
    const gun = ctx.turretGuns ? ctx.turretGuns.mode.toUpperCase() : '';
    const k = `${gun}|${Math.ceil(sf * 100)}|${Math.ceil(hf * 100)}`;
    if (k === key) return;
    key = k;
    g.fillStyle = '#0a0703'; g.fillRect(0, 0, 256, 160);
    g.strokeStyle = COL.main; g.lineWidth = 3; g.strokeRect(2, 2, 252, 156);
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = COL.main;
    g.font = 'bold 20px monospace'; g.fillText(`${name} TURRET`, 12, 24, 232);
    g.font = 'bold 30px monospace'; g.fillStyle = gun === 'FLAK' ? '#ffb040' : '#40ffb0'; g.fillText(gun, 12, 58, 232);
    for (const [y, label, f, col] of [[98, 'SHLD', sf, sf < 0.25 ? COL.warn : COL.shield], [134, 'HULL', hf, hf < 0.35 ? COL.warn : COL.main]]) {
      g.font = 'bold 20px monospace'; g.fillStyle = col; g.fillText(label, 12, y);
      g.textAlign = 'right'; g.fillText(`${Math.ceil(f * 100)}%`, 246, y); g.textAlign = 'left';
      for (let i = 0; i < N; i++) { g.globalAlpha = i < Math.ceil(f * N) ? 1 : 0.2; g.fillRect(68 + i * 10, y - 11, 8, 22); }
      g.globalAlpha = 1;
    }
    tex.needsUpdate = true;
  }
  return { tex, update };
}
