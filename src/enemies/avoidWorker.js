// ---------------------------------------------------------------------------
// avoidWorker.js - runs the AI's obstacle-avoidance fan searches (avoidProbe.js) on another CPU core.
// The game's code otherwise shares ONE core in the browser; on the Quest these searches were the AI's
// biggest cost and caused the frame spikes in busy fights. See avoidService.js for the main-thread side.
//
// Messages in:
//   { t: 'world', ver, solids: [snapshot, ...] }      rebuild the solids (rocks, debris, arches, wrecks, mission rocks)
//   { t: 'probe', ver, dyn: [[index, positions, radii?]], reqs: [[id, q], ...] }
//                                                     fresh centres for the moving fields, then one probe per request
// Message out:
//   { t: 'res', ver, res: [[id, urgency, held, x, y, z], ...] }
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { createSphereField } from '../world/sphereField.js';
import { archSegments, hulkSegments } from '../world/solidKernels.js';
import { probeAvoid } from './avoidProbe.js';

const V = (a) => new THREE.Vector3().fromArray(a);
let ver = -1, providers = [];

function build(snap) {
  if (snap.type === 'sphere') {
    const list = snap.rad.map((radius, i) => ({ pos: new THREE.Vector3(snap.pos[i * 3], snap.pos[i * 3 + 1], snap.pos[i * 3 + 2]), radius }));
    return createSphereField(list, snap.fieldSize, snap.damageScale, snap.kind);
  }
  if (snap.type === 'arch') {
    const list = snap.items.map((r) => ({ pos: V(r.pos), world: r.world.map(V), sr: r.sr, radii: r.radii, bound: r.bound }));
    return { list, ...archSegments(list, snap.field) };
  }
  if (snap.type === 'hulk') {
    const hulks = snap.items.map((h) => {
      const quat = new THREE.Quaternion().fromArray(h.quat);
      const center = V(h.center);
      return { center, pos: center, quat, invQuat: quat.clone().invert(), boundR: h.boundR,
        parts: h.parts.map((p) => ({ half: V(p.half), rot: new THREE.Quaternion().fromArray(p.rot), inv: new THREE.Matrix4().fromArray(p.inv), c: V(p.c), r: p.r })) };
    });
    return { list: hulks, ...hulkSegments(hulks, snap.field) };
  }
  throw new Error('avoid worker: unknown solid ' + snap.type);
}

// The same shape as solids.js, but only what the probes use: focus / unfocus / segmentHit.
const n = new THREE.Vector3();
const solids = {
  focus(centre, radius) { for (const p of providers) p.focus(centre, radius); },
  unfocus() { for (const p of providers) p.focus(null); },
  segmentHit(a, b, normalOut) {
    let best = -1;
    for (const p of providers) {
      const u = p.segmentHit(a, b, normalOut ? n : null);
      if (u >= 0 && (best < 0 || u < best)) { best = u; if (normalOut) normalOut.copy(n); }
    }
    return best;
  },
};

const out = { urgency: 0, held: false, choice: [0, 0, 0] };
self.onmessage = (e) => {
  const m = e.data;
  if (m.t === 'world') { ver = m.ver; providers = m.solids.map(build); return; }
  if (m.t !== 'probe' || m.ver !== ver) return;   // (a batch for a world we no longer have: the main thread will ask again)
  for (const [i, pos, rad] of m.dyn) {
    const list = providers[i] && providers[i].list;
    if (list) for (let k = 0; k < list.length; k++) list[k].pos.set(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
    if (list && rad) for (let k = 0; k < list.length; k++) list[k].radius = rad[k];   // (a mine that went off: radius 0)
  }
  const res = [];
  for (const [id, q] of m.reqs) {
    probeAvoid(solids, q, out);
    res.push([id, out.urgency, out.held, out.choice[0], out.choice[1], out.choice[2]]);
  }
  self.postMessage({ t: 'res', ver, res });
};
