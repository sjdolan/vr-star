// ---------------------------------------------------------------------------
// carriers.js - puts the two carriers of the carrier battle in the arena, one for each team. What they look like, and the way through
// them: carrierModels.js. The battle itself (stock, big guns, phases): carrierBattle.js.
//
//   ctx.carriers = { list, solid, key }   list = [{ center, quat, invQuat, parts, boundR, samples, mesh, faction, bays, guns, domes, tunnel, setGun, setDome, fold, block }], team 1's first
//   ctx.carriers.moveTo(k)   0 = where the battle starts (C.from), 1 = where they end up side by side (C.at)
//   list[i].setGun(n, on), setDome(n, on)    big gun n loses its barrels, dome n is gone (looks and collision); on = it is back
//   ctx.carriers.view(camera)   every frame, before drawing: no flicker from afar (carrierDepth.js)
//   carrierKey()   which two are wanted now: ctx.sides = [faction, faction] (the lobby: the first pilot of each team, launchScreen.js),
//                  or CONFIG.world.carriers.factions. world.js builds the arena again when it no longer matches.
// Where they lie: CONFIG.world.carriers (src/maps.js).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { boxSolid, hulkShape } from './hulks.js';
import { carrierModel } from './carrierModels.js';
import { carrierDepth } from './carrierDepth.js';

const NO_REPEAT = 1e7;   // the period of the "repeating" field: so long that there is only ever one

export const carrierSides = (ctx) => (CONFIG.world.carriers ? CONFIG.world.carriers.factions : []).map((f, i) => (ctx.sides && ctx.sides[i]) || f);
export const carrierKey = (ctx) => carrierSides(ctx).join();

export function* carrierSteps(scene, ctx) {
  const C = CONFIG.world.carriers, sides = carrierSides(ctx), list = [];
  for (const [i, at] of C.at.entries()) {
    const { root, near, parts, bays, guns, domes, tunnel } = yield* carrierModel(sides[i], CONFIG.lobby.teamColors[i]); yield;
    const shape = hulkShape({ parts }, 1), quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), C.yawDeg[i] * Math.PI / 180);
    root.position.set(...(C.from || C.at)[i]); root.quaternion.copy(quat); scene.add(root);
    const h = { center: root.position.clone(), quat, invQuat: quat.clone().invert(), parts: shape.parts, boundR: shape.boundR, samples: shape.samples, mesh: root, faction: sides[i], bays, guns, domes, tunnel, near };
    foldable(h); list.push(h);
    yield;
  }
  const solid = boxSolid(list, NO_REPEAT); solid.dynamic = true;   // (they move: the AI's avoid worker gets their places every frame)
  const from = (C.from || C.at).map((p) => new THREE.Vector3(...p)), to = C.at.map((p) => new THREE.Vector3(...p));
  const moveTo = (k) => list.forEach((h, i) => { h.center.lerpVectors(from[i], to[i], k); h.mesh.position.copy(h.center); });
  return { list, solid, moveTo, view: ctx.multiview ? () => {} : carrierDepth(scene, list), key: sides.join() };
}

// Guns, domes and all are part of the hull's one mesh: what is shot to pieces is folded into a point, looks and collision both.
//   h.fold(key, gone)     gone = { hit(x, y, z): is this corner a part of it?, to: [x, y, z] }, or null: whole again
//   h.block(key, boxes)   more solid boxes, { x, y, z, w, h, d } (the shields over the tunnel mouths, a shut bay), or null: gone again
export function foldable(h) {
  const all = h.parts, folds = new Map(), blocks = new Map(), kept = new Map();   // kept: position attribute -> its numbers as built
  const solid = () => { const gone = [...folds.values()]; h.parts = [...(gone.length ? all.filter((p) => !gone.some((g) => g.hit(p.c.x, p.c.y, p.c.z))) : all), ...[...blocks.values()].flat()]; };
  h.block = (key, boxes) => { if (boxes) blocks.set(key, hulkShape({ parts: boxes.map((b) => ({ rx: 0, ry: 0, rz: 0, ...b })) }, 1).parts); else blocks.delete(key); solid(); };
  h.fold = (key, what) => {
    if (what) folds.set(key, what); else if (!folds.delete(key)) return;
    solid(); const gone = [...folds.values()];
    h.mesh.traverse((o) => {
      if (o.userData.ghost) return;   // (shares the hull's corners)
      const at = o.geometry && o.geometry.attributes.position; if (!at || at.isInterleavedBufferAttribute) return;
      if (!kept.has(at)) kept.set(at, at.array.slice());
      const was = kept.get(at), a = at.array; a.set(was);
      for (let i = 0; i < a.length; i += 3) for (const g of gone) if (g.hit(was[i], was[i + 1], was[i + 2])) { a[i] = g.to[0]; a[i + 1] = g.to[1]; a[i + 2] = g.to[2]; break; }
      at.needsUpdate = true;
    });
  };
  h.setGun = (n, on) => { const g = h.guns[n], k = g.k; h.fold('gun' + n, on ? null : { hit: (x, y, z) => x > g.x + 64 * k && x < g.x + 210 * k && Math.abs(y - g.y) < 14 * k && Math.abs(z - g.z) < 30 * k, to: [g.x + 60 * k, g.y, g.z] }); };
  h.setDome = (n, on) => { const g = h.domes[n], r = g.r; h.fold('dome' + n, on ? null : { hit: (x, y, z) => (y - g.y) * g.up > r * 0.44 && Math.hypot(x - g.x, y - g.y - g.up * r * 0.58, z - g.z) < r * 1.12, to: [g.x, g.y + g.up * r * 0.4, g.z] }); };
  // (its foot stays: a broken stump)
}
