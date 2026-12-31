// ---------------------------------------------------------------------------
// turretBubble.js - the open gunner's cockpit all turrets share: a glass bubble round your head on a few thin beams, and a small dash low down.
// A gunner has to see the whole of what the gun can reach, so nothing solid stands within 45 degrees of straight ahead, the horizon has no
// beam in it, and what must be solid (the hoop, the chair) is at your shoulders and behind you. scripts/test-turret-view.mjs measures it.
//
//   bubble(sides) -> { front, mid, hoop, panes, beams }   the corners of its three rings (your eye = the origin, -z = forward), the glass
//                    between them (where it can crack, canopyDamage.js), and beams = [a, b, wide, thick, lit]
//   lowDash(geo)     puts a shape made for the old yoke (display in the middle, a grip each side) small and low, tilted up at you
//   placeScreen(m)   ...and its display
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const DEG = Math.PI / 180, R = 0.95;
// how far from straight ahead the corners of each ring are, in degrees: the front window, the bend in the ribs, the hoop at your shoulders
const FRONT = 50, MID = 76, HOOP = 104;

export function bubble(sides) {
  // (corners at the very top and bottom, so no rib runs along the horizon)
  const ring = (deg) => Array.from({ length: sides + 1 }, (_, k) => { const a = Math.PI / 2 + k * 2 * Math.PI / sides, r = R * Math.sin(deg * DEG); return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, -R * Math.cos(deg * DEG)); });
  const front = ring(FRONT), mid = ring(MID), hoop = ring(HOOP), beams = [];
  for (let k = 0; k < sides; k++) {
    beams.push([front[k], front[k + 1], 0.02, 0.02, true], [front[k], mid[k], 0.018, 0.02, false], [mid[k], hoop[k], 0.022, 0.024, false], [hoop[k], hoop[k + 1], 0.09, 0.05, true]);
  }
  // the front window as one flat pane, in rows from the bottom corner to the top one, so that a crack runs right across it
  const heights = [...new Set(front.map((p) => Math.round(p.y * 1e4) / 1e4))].sort((a, b) => a - b);
  const pane = heights.map((y) => { const x = Math.max(...front.filter((p) => Math.abs(p.y - y) < 1e-3).map((p) => Math.abs(p.x))); return [-1, 0, 1].map((s) => new THREE.Vector3(s * x, y, front[0].z)); });
  const ribs = [hoop, mid, front]; ribs.facets = true;
  return { front, mid, hoop, beams, panes: [pane, ribs] };
}

const DASH = new THREE.Matrix4().makeTranslation(0, -0.55, -0.36).multiply(new THREE.Matrix4().makeRotationX(-0.45)).multiply(new THREE.Matrix4().makeScale(0.7, 0.7, 0.7)).multiply(new THREE.Matrix4().makeTranslation(0, 0.277, 0.44));
export const lowDash = (geo) => geo.applyMatrix4(DASH);
export function placeScreen(m) { m.position.set(0, -0.27, -0.424); m.rotation.x = -0.35; m.updateMatrix(); m.matrix.premultiply(DASH).decompose(m.position, m.quaternion, m.scale); }
