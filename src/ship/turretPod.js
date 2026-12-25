// ---------------------------------------------------------------------------
// turretPod.js - the gunner's cockpit round your eyes in a big ship's turret (same style as the bridge: armoured
// ribs, light strips, a seat). It is fixed to the ship (not to the swinging barrels), so in VR it never moves with
// the gun, and from inside the turret dome it frames your view. One pod per turret, shown only while you sit in it.
// Built in "up" space (+y = away from the hull); the ventral pod is turned upside down.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { metalTexture, uvBox } from './textures.js';
import { glassPane, glassMesh } from './glass.js';
import { collectivePod } from './collectiveBridge.js';
import { CONFIG } from '../config.js';

const flat = (g) => (g.index ? g.toNonIndexed() : g);
function box(p, s) { const g = uvBox(new THREE.BoxGeometry(s[0], s[1], s[2]), s[0], s[1], s[2]); g.translate(p[0], p[1], p[2]); return flat(g); }

// flank: 0 = a top / belly turret; +1 / -1 = a flank turret (Bastion): the pod stays upright, faces outboard and
// sits lower, so its rim ring is under your eye line when you look out sideways.
// face: +1 = the seat faces the bow, -1 = the stern (a top / belly turret faces away from the middle of the ship, like its gun at rest).
// own: the class, on the Collective's ships: their own canopy and seat (collectiveBridge.js).
// root.userData.screen(ctx) = refresh the little display on the gun yoke (seats.js calls it while you sit here).
// root.userData.head = where a VR player's head goes (ship space); root.quaternion = which way they face.
export function createTurretPod(ship, glowMat, eye, up, flank = 0, label = null, face = 1, own = null) {
  const root = new THREE.Group(); root.name = 'turretPod';
  root.position.copy(eye);
  if (flank) { root.rotation.y = -flank * Math.PI / 2; root.position.y -= 0.75; }
  else root.rotation.set(0, face < 0 ? Math.PI : 0, up < 0 ? Math.PI : 0);
  // VR head: a seated eye height above the cushion (the desktop camera of a flank pod sits higher, to see over the rim)
  root.userData.head = root.position.clone().add(new THREE.Vector3(0, flank ? 0.2 : 0, 0).applyQuaternion(root.quaternion));
  ship.add(root);
  const kit = own ? collectivePod(own === 'corvette' ? 'talon' : 'bassdrop', glowMat, !!flank) : sharedPod(glowMat);
  root.add(...kit.meshes); root.userData.panes = kit.panes;   // (panes: where the glass can crack, canopyDamage.js)
  const scope = scopeScreen(label || (up < 0 ? 'VENTRAL' : 'DORSAL'));
  root.userData.screen = scope.update;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.16), new THREE.MeshBasicMaterial({ map: scope.tex, toneMapped: false }));
  scr.position.set(0, -0.27, -0.424); scr.rotation.x = -0.35; root.add(scr);
  root.visible = false;
  return root;
}

// The shared pod: round ribs, a plain seat, two consoles.
function sharedPod(glowMat) {
  const mat = new THREE.MeshLambertMaterial({ map: metalTexture(), color: 0xdfe8f2, emissive: 0x1a2028 });
  const parts = [], glow = [];
  const R = 0.95;
  // canopy frame: 6 ribs rising from the rim to a small apex ring (the top stays open, so nothing converges where you look when aiming up)
  const top = 1.13;   // radians (65 degrees)
  for (let k = 0; k < 6; k++) {
    const g = new THREE.TorusGeometry(R, 0.028, 5, 10, top);   // arc in the XY plane from +x upward
    g.rotateY((k / 6) * Math.PI * 2);
    parts.push(flat(g));
  }
  // thin light strips on the inside of each rib, the rings and the rim (they pulse with the beat in Rhythm mode)
  for (let k = 0; k < 6; k++) {
    const g = new THREE.TorusGeometry(R - 0.03, 0.007, 4, 10, top);
    g.rotateY((k / 6) * Math.PI * 2);
    glow.push(flat(g));
  }
  { const g = new THREE.TorusGeometry(R - 0.045, 0.009, 4, 28); g.rotateX(Math.PI / 2); g.translate(0, 0.01, 0); glow.push(flat(g)); }
  { const a = 0.55, g = new THREE.TorusGeometry(R * Math.cos(a) - 0.03, 0.007, 4, 24); g.rotateX(Math.PI / 2); g.translate(0, R * Math.sin(a), 0); glow.push(flat(g)); }
  for (const a of [0.55, top]) { const g = new THREE.TorusGeometry(R * Math.cos(a), 0.025, 5, 24); g.rotateX(Math.PI / 2); g.translate(0, R * Math.sin(a), 0); parts.push(flat(g)); }
  { const g = new THREE.TorusGeometry(R, 0.05, 6, 28); g.rotateX(Math.PI / 2); parts.push(flat(g)); }   // rim ring
  // floor: a glass disc in a ring frame with a cross-brace, so you can see the hull (or space) under your feet
  { const g = new THREE.TorusGeometry(0.8, 0.04, 6, 28); g.rotateX(Math.PI / 2); g.translate(0, -0.82, 0.05); parts.push(flat(g)); }
  parts.push(box([0, -0.84, 0.05], [1.6, 0.04, 0.08]), box([0, -0.84, 0.05], [0.08, 0.04, 1.6]));
  const glassGeo = new THREE.CircleGeometry(0.8, 28); glassGeo.rotateX(-Math.PI / 2); glassGeo.translate(0, -0.85, 0.05);
  // the gunner's seat on a post: cushion, high back with wings, headrest
  parts.push(box([0, -0.55, 0.2], [0.5, 0.08, 0.5]), box([0, -0.2, 0.5], [0.46, 0.7, 0.08]), box([0, 0.2, 0.52], [0.26, 0.2, 0.08]));
  parts.push(box([0, -0.7, 0.25], [0.12, 0.26, 0.12]));
  for (const s of [-1, 1]) parts.push(box([s * 0.25, -0.2, 0.47], [0.06, 0.6, 0.14]));
  // gun yoke: a column up from the floor, a crossbar, two grips with trigger guards, a scope display between them
  parts.push(box([0, -0.62, -0.42], [0.08, 0.42, 0.08]), box([0, -0.4, -0.42], [0.5, 0.05, 0.06]));
  for (const s of [-1, 1]) {
    { const g = new THREE.CylinderGeometry(0.024, 0.028, 0.16, 10); g.translate(s * 0.24, -0.32, -0.42); parts.push(flat(g)); }
    parts.push(box([s * 0.24, -0.23, -0.42], [0.06, 0.03, 0.06]), box([s * 0.24, -0.33, -0.45], [0.012, 0.06, 0.04]));
    glow.push(box([s * 0.24, -0.213, -0.42], [0.03, 0.006, 0.03]));
  }
  parts.push(box([0, -0.27, -0.47], [0.3, 0.2, 0.03]));     // display housing
  for (const s of [-1, 1]) {
    parts.push(box([s * 0.62, -0.5, -0.1], [0.22, 0.3, 0.9]), box([s * 0.62, -0.33, -0.1], [0.24, 0.04, 0.9]));
    glow.push(box([s * 0.62, -0.3, -0.1], [0.12, 0.012, 0.6]));
  }
  glow.push(box([0, -0.8, -0.5], [0.9, 0.012, 0.012]));
  // the glass between the ribs: rows round the dome, framed along the rim
  const dome = [0.08, 0.32, 0.55, 0.8, 1.05].map((a) => Array.from({ length: 25 }, (_, i) => new THREE.Vector3(Math.cos(i * Math.PI / 12) * Math.cos(a), Math.sin(a), Math.sin(i * Math.PI / 12) * Math.cos(a)).multiplyScalar(R)));
  dome.edges = [true];
  return { meshes: [new THREE.Mesh(mergeGeometries(parts), mat), new THREE.Mesh(mergeGeometries(glow), glowMat), glassMesh(glassGeo)], panes: [dome] };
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
