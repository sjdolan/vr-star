// ---------------------------------------------------------------------------
// cockpit.js - the fighter cockpits (Talon and Kestrel canopy shells), built from simple shapes.
//
// Everything is a child of the ship, so it never moves relative to the player:
// a steady frame of reference is the best cure for VR motion sickness.
// The pilot's eyes are at (0,0,0) and the front of the ship is -Z.
// Nothing is placed straight ahead of the eyes, so the view is clear.
//
// Also here: seat calibration (moves the VR play-space so your real head sits in
// the seat) and simple hand models that follow the controllers.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { createBeamLog } from './litStrip.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { metalTexture, uvBox, onCockpitPalette, setShipPaint, projectUV } from './textures.js';
import { glassPane, glassMesh } from './glass.js';
import { seatParts, fittingMat } from './fittings.js';
import { buildCollectiveShell } from './collectiveCockpit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// A box with its centre at `p` and size `s` (a, b, c).
function box(p, s) {
  const g = uvBox(new THREE.BoxGeometry(s[0], s[1], s[2]), s[0], s[1], s[2]);
  g.translate(p[0], p[1], p[2]);
  return g;
}

// A chunky octagonal tube from a to b with ribbed collars along it: the armoured cockpit struts.
const UP = V(0, 1, 0);
function tube(a, b, t) {
  const A = V(...a), B = V(...b), len = A.distanceTo(B), r = t * 0.55;
  const q = new THREE.Quaternion().setFromUnitVectors(UP, B.clone().sub(A).normalize());
  const mid = A.clone().add(B).multiplyScalar(0.5);
  const M = new THREE.Matrix4().compose(mid, q, V(1, 1, 1));
  const parts = [];
  const mk = (rad, l, y) => {
    const g = new THREE.CylinderGeometry(rad, rad, l, 8);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rad * 6.28 / 0.3, uv.getY(i) * l / 0.3);
    g.translate(0, y, 0); g.applyMatrix4(M); return g;
  };
  parts.push(mk(r, len, 0));
  if (t >= 0.045) {
    const n = Math.max(1, Math.floor(len / 0.2));
    for (let k = 1; k <= n; k++) parts.push(mk(r * 1.28, 0.028, -len / 2 + (k / (n + 1)) * len));   // ribbed collars
    parts.push(mk(r * 1.4, 0.07, -len / 2 + 0.035), mk(r * 1.4, 0.07, len / 2 - 0.035));            // end sleeves
  }
  return parts;
}

// A thin beam from point a to point b (a canopy strut).
function strut(a, b, t = 0.035) {
  const A = V(...a), B = V(...b);
  const g = new THREE.BoxGeometry(t, t, A.distanceTo(B));
  const m = new THREE.Matrix4().lookAt(B, A, V(0, 1, 0)); // aims local +Z at A->B... rotation only
  g.applyMatrix4(m.setPosition(A.clone().add(B).multiplyScalar(0.5)));
  return g;
}
const mirrorX = (v) => [-v[0], v[1], v[2]];

// Each fighter has its own canopy shell (the dash, panels, stick and throttle are shared, see instruments.js):
//   talon   - heavy and armoured: thick ribbed struts, a visor brow, cheek armour, an armoured skylight
//   bassdrop - the heavy bomber: the thickest struts, a wide armoured brow, a twin glass roof and a big glass bomb-sight window in the floor
//   kestrel - a light fighter's frameless bubble: no A-pillars, a glass dome, one rear hoop, pale paint, lit bars on the dash
// Both have glass under and around the seat (a see-through floor) so you can feel where "down" is in VR.
export function createCockpit(ship) {
  const root = new THREE.Group();
  root.name = 'cockpit';
  ship.add(root);
  const hullMat = new THREE.MeshLambertMaterial({ map: metalTexture(), color: 0xf0f8f6, emissive: 0x1d2625 });
  onCockpitPalette((P) => { hullMat.color.setHex(P ? P.tint : 0xf0f8f6); hullMat.emissive.setHex(P ? P.glow : 0x1d2625); });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x9a4f0e, toneMapped: false });
  // the Kestrel's frame is pale, light-alloy blue-grey; the Talon keeps the dark green-grey armour
  const kestrelMat = new THREE.MeshLambertMaterial({ map: metalTexture('ship'), color: 0xc9d6e6, emissive: 0x1a2230 });
  // the Bass Drop's frame is warm bronze-grey like its hull
  const bassMat = new THREE.MeshLambertMaterial({ map: metalTexture('ship'), color: 0xd8bea4, emissive: 0x2a1e14 });
  const shells = { talon: buildShell('talon', hullMat, glowMat), kestrel: buildShell('kestrel', kestrelMat, glowMat), bassdrop: buildShell('bassdrop', bassMat, glowMat) };
  // the Collective's own fighters: canopies that match their hulls (collectiveCockpit.js), on the same seat, walls and floor
  const frameMat = new THREE.MeshLambertMaterial({ map: metalTexture(), color: 0xffffff, emissive: 0x1d2625 });
  onCockpitPalette((P) => { frameMat.color.setHex(P ? P.frame || P.tint : 0xf0f8f6); frameMat.emissive.setHex(P ? P.glow : 0x1d2625); });
  for (const k of ['talon', 'kestrel', 'bassdrop']) {
    shells['collective-' + k] = buildCollectiveShell(k, frameMat, glowMat, (group, bulk) => buildTub(group, k, hullMat, bulk));
  }
  for (const k in shells) { root.add(shells[k]); for (const m of shells[k].children) m.userData.inkJoin = true; }   // (nothing in a shell moves: one ink outline for all of it)
  let variant = 'talon';
  const setVariant = (key, own = true) => {   // own: one of the Collective's ships, not another faction's
    variant = shells[key] ? key : 'talon'; const show = own ? 'collective-' + variant : variant;
    for (const k in shells) shells[k].visible = k === show;
    setShipPaint(own ? key : null);
  };
  setVariant('talon');
  // glowMat: the light strips (rhythm mode pulses them). setVariant('talon' | 'kestrel') picks the shell.
  // setTint(colour | null): a faction's fighter (phase 5a) paints the frame in its colour; null = the class's own paint
  const frameMats = [hullMat, kestrelMat, bassMat], own = frameMats.map((m) => [m.color.getHex(), m.emissive.getHex()]);
  onCockpitPalette((P) => { own[0] = [P ? P.tint : 0xf0f8f6, P ? P.glow : 0x1d2625]; });
  const setTint = (c) => frameMats.forEach((m, i) => { m.color.setHex(c == null ? own[i][0] : c); if (c == null) m.emissive.setHex(own[i][1]); else m.emissive.setHex(c).multiplyScalar(0.14); });
  return { object: root, glowMat, setVariant, setTint, get variant() { return variant; }, get shell() { return Object.values(shells).find((s) => s.visible); }, update() {} };
}

function buildShell(kind, hullMat, glowMat) {
  const group = new THREE.Group(); group.name = 'shell-' + kind;
  const heavy = kind !== 'kestrel', bass = kind === 'bassdrop';
  // --- Hull: canopy beams, seat, walls, merged into ONE mesh ---
  // Built so it looks right in every direction in VR, with nothing in the forward view.
  const hull = [], glow = [], glass = [];
  const beamLog = createBeamLog();
  const k = bass ? 1.5 : heavy ? 1.2 : 0.85;   // strut thickness: the Talon is armoured, the Kestrel is light
  // [from, to, thickness]: the front pillars are chunky like armoured A-pillars.
  const struts = [
    [[-1.0, -0.4, -0.85], [-0.9, -0.4, 0.62], 0.075 * k],                // side sill (left)
  ];
  // the Talon's armoured A-pillars carry the lit bars; the Kestrel has none: its windscreen is the frameless bubble
  if (heavy && !bass) struts.push([[-1.0, -0.4, -0.85], [-0.42, 0.52, -0.30], 0.085]);
  if (heavy && !bass) struts.push([[-0.42, 0.52, -0.30], [0.42, 0.52, -0.30], 0.055 * k]);   // brow (joins the pillar tops, above the view)
  if (heavy && !bass) struts.push(
    [[0, 0.58, -0.30], [0, 0.58, 0.62], 0.05 * k],            // roof spine
    [[-0.42, 0.52, -0.30], [-0.55, 0.30, 0.62], 0.065 * k],   // roof side rail (left)
    [[-0.55, 0.30, 0.62], [-0.82, -0.4, 0.62], 0.065 * k],    // rear pillar (left)
    [[-0.55, 0.30, 0.62], [0.55, 0.30, 0.62], 0.055 * k],     // rear bow
    [[-0.5, 0.40, 0.0], [0.5, 0.40, 0.0], 0.035],             // roof rib (middle)
    [[-0.5, 0.35, 0.3], [0.5, 0.35, 0.3], 0.035],             // roof rib (rear)
    [[-0.9, -0.4, 0.0], [-0.47, 0.42, 0.0], 0.07],            // mid side pillar (left)
    [[-0.748, 0, -0.61], [-0.69, 0, 0], 0.05],                // armoured side-window rails (left), front pane
    [[-0.69, 0, 0], [-0.666, 0, 0.62], 0.05],                 // ...and rear pane
  );
  // The Bass Drop is a bomber's greenhouse: three big octagonal hoops (front, middle, rear) tied by long roof and shoulder rails,
  // instead of the Talon's sloping A-pillars. Wide and low, with armoured knuckles at the corners.
  if (bass) {
    const ring = (z, w, top, t) => {
      const P = [[-w, -0.4], [-w, 0.12], [-w * 0.62, top], [w * 0.62, top]];   // the left half, then the cross piece over the top (the right half is mirrored below)
      for (let i = 0; i < P.length - 1; i++) struts.push([[P[i][0], P[i][1], z], [P[i + 1][0], P[i + 1][1], z], t]);
    };
    ring(-0.5, 1.12, 0.62, 0.1); ring(0.12, 1.0, 0.6, 0.085); ring(0.66, 0.9, 0.52, 0.085);
    struts.push([[-0.7, 0.62, -0.5], [-0.62, 0.6, 0.12], 0.07], [[-0.62, 0.6, 0.12], [-0.56, 0.52, 0.66], 0.07]);                          // roof rails (left; the mirror is added below)
    struts.push([[-1.12, 0.12, -0.5], [-1.0, 0.12, 0.12], 0.075], [[-1.0, 0.12, 0.12], [-0.9, 0.12, 0.66], 0.075]);                        // shoulder rails
  }
  for (const [a, b, t] of struts) {
    hull.push(...tube(a, b, t));
    const cross = a[0] === -b[0] && a[1] === b[1]; // centre cross-pieces are not mirrored
    if (!cross && (a[0] !== 0 || b[0] !== 0)) hull.push(...tube(mirrorX(a), mirrorX(b), t));
    // A thin glowing light strip along the inside of the big beams (toward the pilot).
    if (heavy) {
      // the Talon's chunky ribbed tubes: the strip is laid on the pilot-facing side, clear of the collars
      beamLog.add(a, b, t);
      if (!cross && (a[0] !== 0 || b[0] !== 0)) beamLog.add(mirrorX(a), mirrorX(b), t);
    } else if (t >= 0.045) {
      const o = t * 0.6; // sits on the skin of the thicker tube, facing the pilot
      const off = (v, sx) => [v[0] + sx * o * 0.75, v[1], v[2] + o * 0.65];
      glow.push(strut(off(a, 1), off(b, 1), 0.008));
      if (!cross && (a[0] !== 0 || b[0] !== 0)) glow.push(strut(off(mirrorX(a), -1), off(mirrorX(b), -1), 0.008));
    }
  }
  if (heavy) glow.push(...beamLog.strips(0.05, null, V(0, 0, 0.15), 0.72));
  { const T = buildTub(group, kind, hullMat); glow.push(...T.glow); glass.push(...T.glass); }
  if (heavy) {
    // --- Talon armour: a visor brow over the windscreen, armour cladding on the A-pillars, cheek plates ---
    if (!bass) hull.push(...chamfer([0, 0.6, -0.36], [1.0, 0.09, 0.2], -0.35));             // visor brow
    if (bass) for (const sx of [-1, 1]) for (const [z, w, top] of [[-0.5, 1.12, 0.62], [0.12, 1.0, 0.6], [0.66, 0.9, 0.52]]) {   // armoured knuckles at the hoop corners
      hull.push(box([sx * w, 0.12, z], [0.16, 0.2, 0.2]), box([sx * w * 0.62, top, z], [0.2, 0.1, 0.2]), box([sx * w, -0.4, z], [0.18, 0.12, 0.2]));
    }
    if (!bass) for (const sx of [-1, 1]) {
      const A = V(sx * 1.0, -0.4, -0.85), Bp = V(sx * 0.42, 0.52, -0.30);
      hull.push(cladding(A.toArray(), Bp.toArray(), sx));                            // pillar cladding plates
      hull.push(...chamfer([sx * 0.97, -0.3, -0.15], [0.06, 0.16, 1.3], 0, sx * 0.25)); // cheek armour along the sill
      for (let n = 0; n < 5; n++) hull.push(box([sx * 1.0, -0.3, -0.7 + n * 0.3], [0.03, 0.05, 0.05])); // armour bolts
    }
    // armoured skylight: a framed glass roof light ahead of the overhead panel, solid roof behind it
    hull.push(bass ? box([0, 0.60, 0.85], [1.15, 0.04, 0.24]) : box([0, 0.60, 0.61], [1.15, 0.04, 0.72]));   // solid roof (behind the skylight; the Bass Drop's is short: a second glass pane sits ahead of it)
    for (const x of [-0.45, 0.45]) hull.push(box([x, 0.60, -0.03], [0.06, 0.046, 0.56]));  // skylight side frames
    hull.push(box([0, 0.60, -0.29], [0.96, 0.05, 0.05]));
    glass.push(glassPane([0, 0.6, -0.03], 0.86, 0.52));
    if (bass) {   // twin glass roof: a second skylight pane behind the first, and a heavier brow
      hull.push(box([0, 0.6, 0.3], [1.0, 0.05, 0.05]));
      glass.push(glassPane([0, 0.6, 0.52], 0.9, 0.42));
      hull.push(box([0, 0.66, -0.5], [1.4, 0.06, 0.1]));   // heavy forward header across the top of the windscreen
    }
  } else {
    // --- Kestrel bubble: a glass dome from the sills up, one slim rear hoop, a light strip along each sill ---
    const C = V(0, -0.4, -0.02), R = V(1.05, 1.02, 1.1);
    const dome = new THREE.SphereGeometry(1, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(R.x, R.y, R.z); dome.translate(C.x, C.y, C.z);
    glass.push(dome);
    const zh = 0.42, f = Math.sqrt(1 - ((zh - C.z) / R.z) ** 2), pts = [];
    for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI; pts.push(V(Math.cos(a) * R.x * f * 0.985, C.y + Math.sin(a) * R.y * f * 0.985, zh)); }
    const hoop = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.03, 8, false);
    hull.push(hoop.index ? hoop.toNonIndexed() : hoop);
    const gp = pts.map((p) => p.clone().multiplyScalar(0.96).setZ(zh + 0.04).setY(C.y + (p.y - C.y) * 0.96));
    const gh = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gp), 24, 0.006, 4, false);
    glow.push(gh.index ? gh.toNonIndexed() : gh);
    hull.push(box([0, 0.66, 0.92], [1.9, 0.08, 0.12]));                        // turtle-deck cap on the bulkhead
    // a low coaming round the dash top where the bubble meets the nose, with a light strip
    const co = [V(-0.95, -0.36, -0.6), V(-0.8, -0.27, -0.98), V(0, -0.22, -1.08), V(0.8, -0.27, -0.98), V(0.95, -0.36, -0.6)];
    const cg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(co), 28, 0.035, 8, false);
    hull.push(cg.index ? cg.toNonIndexed() : cg);
    const cgl = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(co.map((p) => p.clone().add(V(0, 0.035, 0.02)))), 28, 0.006, 4, false);
    glow.push(cgl.index ? cgl.toNonIndexed() : cgl);
  }
  const flat = (g) => (g.index ? g.toNonIndexed() : g);
  group.add(new THREE.Mesh(mergeGeometries(hull.map(flat)), hullMat));
  if (heavy) glow.push(box([-0.3, 0.575, 0.6], [0.03, 0.008, 0.6]), box([0.3, 0.575, 0.6], [0.03, 0.008, 0.6]));   // roof edge lights
  group.add(new THREE.Mesh(mergeGeometries(glow.map(flat)), glowMat));
  group.add(glassMesh(mergeGeometries(glass.map(flat))));
  group.userData.panes = shellPanes(kind);
  return group;
}

// Where the glass of these canopies can crack (canopyDamage.js): each pane is rows of points, from the sill upward.
function shellPanes(kind) {
  const P = (list) => list.map((p) => V(...p)), both = (rows) => [rows, rows.map((r) => r.map(mirrorX))].map((rs) => rs.map(P));
  if (kind === 'kestrel') {   // the bubble (same centre and size as the dome above), as far back as the hoop
    const dome = [0.12, 0.4, 0.7, 1.0].map((el) => Array.from({ length: 21 }, (_, i) => {
      const az = (i / 20 - 0.5) * 3.6; return V(Math.sin(az) * Math.cos(el) * 1.05, -0.4 + Math.sin(el) * 1.02, -0.02 - Math.cos(az) * Math.cos(el) * 1.1);
    }));
    dome.edges = [true]; return [dome];   // (framed only along the bottom)
  }
  if (kind === 'bassdrop') return [   // the front hoop (it stands nearer than the dash: only what is above the dash), and the shoulder panes between the hoops
    Object.assign([P([[-1.12, -0.14, -0.5], [1.12, -0.14, -0.5]]), P([[-1.12, 0.12, -0.5], [1.12, 0.12, -0.5]]), P([[-0.69, 0.62, -0.5], [0.69, 0.62, -0.5]])], { edges: [false, true, true, true] }),
    ...both([[[-1.12, -0.4, -0.5], [-1.0, -0.4, 0.12]], [[-1.12, 0.12, -0.5], [-1.0, 0.12, 0.12]], [[-0.69, 0.62, -0.5], [-0.62, 0.6, 0.12]]]),
  ];
  return [   // the windscreen, and the two side windows
    [P([[-1.0, -0.4, -0.85], [1.0, -0.4, -0.85]]), P([[-0.42, 0.52, -0.3], [0.42, 0.52, -0.3]])],
    ...both([[[-1.0, -0.4, -0.85], [-0.9, -0.4, 0]], [[-0.42, 0.52, -0.3], [-0.47, 0.42, 0]]]),
    ...both([[[-0.9, -0.4, 0], [-0.9, -0.4, 0.62]], [[-0.47, 0.42, 0], [-0.55, 0.3, 0.62]]]),
  ];
}

// The seat, side walls, rear bulkhead and glass floor every fighter shares, added to `group`.
// Returns its light strips and glass, for the canopy to merge with its own.
function buildTub(group, kind, hullMat, bulk = null) {
  const heavy = kind !== 'kestrel', bass = kind === 'bassdrop', hull = [], glow = [], glass = [], flat = (g) => (g.index ? g.toNonIndexed() : g);
  // --- seat on a pedestal (the floor under it is glass), walls, rear bulkhead ---
  const bulkTop = bulk ? 0.3 : heavy ? 1.15 : 0.62;  // the Kestrel's bulkhead stops at a low turtle-deck behind your head
  const seat = seatParts(bulk ? kind : 'classic'); group.add(new THREE.Mesh(seat.soft, fittingMat()));   // (fittings.js)
  const bulkhead = [box([0, (bulkTop - 1.15) / 2, 0.92], [1.9, bulkTop + 1.15, 0.06])];
  if (bulk) {   // cut to the outline of the canopy: bulk = its corners, right sill to left sill
    const sh = new THREE.Shape(); sh.moveTo(0.95, -1.15); for (const [x, y] of bulk) sh.lineTo(x, y); sh.lineTo(-0.95, -1.15);
    bulkhead[0] = projectUV(new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: false }), 0.3).translate(0, 0, 0.89);
  }
  hull.push(
    ...seat.shell,
    ...bulkhead,                                    // rear bulkhead (behind the seat)
    box([-0.93, -0.75, 0.1], [0.06, 0.7, 1.9]),    // lower side wall (left) below the sill
    box([0.93, -0.75, 0.1], [0.06, 0.7, 1.9]),     // lower side wall (right)
    box([-0.93, -0.4, 0.1], [0.08, 0.04, 1.9]),    // armrest ledge (left)
    box([0.93, -0.4, 0.1], [0.08, 0.04, 1.9]),     // armrest ledge (right)
    box([-0.5, (bulkTop - 1.15) / 2, 0.88], [0.04, bulkTop + 1.15 - 0.1, 0.04]),     // rear bulkhead ribs
    box([0.5, (bulkTop - 1.15) / 2, 0.88], [0.04, bulkTop + 1.15 - 0.1, 0.04]),
  );
  // --- glass floor: a framed window under your feet and seat, a solid keel under the pedals (the Bass Drop: a glass bomb-sight window instead) ---
  if (bass) { for (const sx of [-1, 1]) hull.push(box([sx * 0.27, -1.1, -0.62], [0.06, 0.04, 0.96])); glass.push(glassPane([0, -1.12, -0.62], 0.48, 0.96)); }
  hull.push(
    ...(bass ? [] : [box([0, -1.1, -0.62], [0.5, 0.04, 0.96])]),      // keel (pedal well)
    box([0, -1.1, 0.84], [1.9, 0.04, 0.16]),       // rear floor strip
    box([0, -1.1, -1.05], [1.9, 0.04, 0.1]),       // front floor strip (under the dash)
  );
  for (const z of [-0.14, 0.76]) hull.push(...tube([-0.9, -1.1, z], [0.9, -1.1, z], 0.05));
  for (const x of [-0.6, -0.25, 0.25, 0.6]) hull.push(...tube([x, -1.11, -1.0], [x, -1.11, 0.78], 0.035));
  glass.push(glassPane([0, -1.12, -0.12], 1.86, 1.86));
  glow.push(box([0, -0.5, 0.88], [1.2, 0.01, 0.01]), box([0, 0.4, 0.88], [bulk ? 0.8 : 1.2, 0.01, 0.01]));   // across the bulkhead
  glow.push(box([0, -1.07, -0.14], [1.7, 0.008, 0.012]), box([0, -1.07, 0.76], [1.7, 0.008, 0.012]));          // floor frame edge lights
  group.add(new THREE.Mesh(mergeGeometries(hull.map(flat)), hullMat));
  return { glow, glass };
}

// A box with chamfered (cut) top edges, tilted by rx about X and rz about Z: armour plating.
function chamfer(p, s, rx = 0, rz = 0) {
  const g = uvBox(new THREE.BoxGeometry(s[0], s[1], s[2]), s[0], s[1], s[2]);
  const cap = uvBox(new THREE.BoxGeometry(s[0] * 0.8, s[1] * 0.4, s[2] * 0.85), s[0], s[1], s[2]); cap.translate(0, s[1] * 0.6, 0);
  const m = new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), V(1, 1, 1));
  g.applyMatrix4(m); cap.applyMatrix4(m);
  return [g, cap];
}
// Flat armour plates bolted along the outside of an A-pillar.
function cladding(a, b, sx) {
  const A = V(...a), B = V(...b), len = A.distanceTo(B);
  const g = uvBox(new THREE.BoxGeometry(0.15, 0.05, len * 0.7), 0.15, 0.05, len * 0.7);
  const dir = B.clone().sub(A).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), dir);
  const out = V(sx * 0.06, 0.02, -0.05);
  g.applyMatrix4(new THREE.Matrix4().compose(A.clone().lerp(B, 0.5).add(out), q, V(1, 1, 1)));
  return g;
}

// Little stylised "hands" that follow the controllers (stick / throttle grips).
export function addHandModels(grips) {
  const mat = new THREE.MeshLambertMaterial({ color: 0x8794a8 });
  const knob = new THREE.MeshLambertMaterial({ color: 0xff8c1a });
  for (const grip of grips) {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.12, 10), mat);
    handle.rotation.x = Math.PI / 2; // lie along the pointing direction
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), knob);
    top.position.z = -0.065;
    g.add(handle, top);
    grip.add(g); grip.userData.hand = g;   // (main.js hides it while it holds the stick or the throttle)
  }
}

// In VR the player's real head position is wherever they sit. This slides the
// whole play-space (the rig) so that the head lands exactly on the cockpit seat.
// It waits for the headset to report a real height, and can be redone any time.
export function createSeatCalibration(rig, camera) {
  let pending = true, waited = 0;
  const seat = CONFIG.seat;
  return {
    restart() { pending = true; waited = 0; rig.position.set(0, 0, 0); },
    update(requested) {
      if (requested) pending = true;
      if (!pending) return;
      if (camera.position.y < 0.3 && ++waited < 60) return; // headset not tracking yet; try next frame (but not for ever: the headset may have its floor wrong, or you lie down)
      // turn the play-space to face the way the seat faces (a turret pod), then slide it so the head lands on the seat
      if (seat.q) rig.quaternion.copy(seat.q); else rig.quaternion.identity();
      const h = camera.position.clone().applyQuaternion(rig.quaternion);
      rig.position.set(seat.x - h.x, seat.y - h.y, seat.z - h.z);
      pending = false; waited = 0;
    },
  };
}
