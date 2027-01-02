// ---------------------------------------------------------------------------
// paint.js - puts the player's colours (ship/style.js) on a model of a Collective fighter that is already built: nothing is rebuilt, so a change shows at once.
//
//   paintShip(root, look)    look = style.look(cls): 'hull|trim|lights', null = as built
//   wear(root, cls)          ...and keep it in the player's colours from now on, whenever they change
// The models mark what is what: material.userData.paint = 'hull' | 'dark' | 'neon' (enemies/collectiveModels.js), or 'own' for the two paints in the corners of one
// mesh (the part of your ship you see from your seat: ship/collectiveCockpit.js).
// The lit parts: a corner that has a colour of the sunset gets the same place in the new lights; cyan lamps and your team's colour stay.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { OUTSIDE, pick, style } from './style.js';
import { SUNSET, NIGHT } from '../enemies/collectiveModels.js';

const C = (hex) => new THREE.Color(hex), NEAR = 0.05;
const SUN = [...SUNSET, NIGHT];   // (the glass of the canopy runs on into the night sky)
const lightsOf = (id) => [...pick(OUTSIDE.lights, id).colors.map(C), NIGHT];

// Where a colour lies on the sunset: 0 (top) to 4 (night), or -1 when it is not one of its colours
const d = new THREE.Vector3(), e = new THREE.Vector3(), v3 = (c) => new THREE.Vector3(c.r, c.g, c.b), SUN3 = SUN.map(v3);
function onSunset(r, g, b) {
  let best = NEAR, at = -1;
  for (let i = 0; i < SUN3.length - 1; i++) {
    d.subVectors(SUN3[i + 1], SUN3[i]); e.set(r, g, b).sub(SUN3[i]); const k = THREE.MathUtils.clamp(e.dot(d) / d.lengthSq(), 0, 1), far = e.addScaledVector(d, -k).length();
    if (far < best) { best = far; at = i + k; }
  }
  return at;
}
const first = new WeakMap();   // geometry -> { colors: as built, at: a number per corner }
function asBuilt(geo, sort) {
  let f = first.get(geo);
  if (!f) { const a = geo.attributes.color, colors = a.array.slice(), at = new Float32Array(a.count); for (let i = 0; i < a.count; i++) at[i] = sort(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]); f = { colors, at }; first.set(geo, f); }
  return f;
}
const col = new THREE.Color();
function corners(geo, sort, paint) {   // paint(at, col): true = this corner changes to col
  const f = asBuilt(geo, sort), a = geo.attributes.color; a.array.set(f.colors);
  for (let i = 0; i < a.count; i++) if (f.at[i] >= 0 && paint(f.at[i])) col.toArray(a.array, i * 3);
  a.needsUpdate = true;
}

export function paintShip(root, look) {
  const [hull, trim, lights] = (look || 'factory|factory|factory').split('|'), H = pick(OUTSIDE.hull, hull).color, T = pick(OUTSIDE.trim, trim).color, L = pick(OUTSIDE.lights, lights).id === 'factory' ? null : lightsOf(lights);
  const seen = new Set();
  root.traverse((o) => {
    const m = o.isMesh && !o.userData.inkOutline && o.material, kind = m && m.userData && m.userData.paint; if (!kind || seen.has(o.geometry)) return;
    seen.add(o.geometry);
    if (kind === 'hull' || kind === 'dark') {
      const was = m.userData.asBuilt || (m.userData.asBuilt = { color: m.color.getHex(), emissive: m.emissive.getHex() }), c = kind === 'hull' ? H : T;
      if (c) { m.color.set(c); m.emissive.set(c).multiplyScalar(0.05); } else { m.color.setHex(was.color); m.emissive.setHex(was.emissive); }
    } else if (kind === 'neon') { if (L || first.has(o.geometry)) corners(o.geometry, onSunset, (t) => { if (!L) return false; const i = Math.min(3, Math.floor(t)); col.lerpColors(L[i], L[i + 1], t - i); return true; }); }
    else if (kind === 'own') {
      if (!H && !T && !first.has(o.geometry)) return;
      const two = m.userData.paints.map(C), near = (c, r, g, b) => Math.abs(c.r - r) + Math.abs(c.g - g) + Math.abs(c.b - b);
      corners(o.geometry, (r, g, b) => (near(two[0], r, g, b) <= near(two[1], r, g, b) ? 0 : 1), (k) => { const c = k ? T : H; if (c) col.set(c); return !!c; });
    }
  });
}

const worn = [];
export function wear(root, cls) { worn.push([root, cls, null]); repaint(worn[worn.length - 1]); return root; }
function repaint(w) { const look = style.look(w[1]); if (look !== w[2]) { w[2] = look; paintShip(w[0], look); } }
style.on(() => worn.forEach(repaint));
