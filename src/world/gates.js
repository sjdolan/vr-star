// ---------------------------------------------------------------------------
// gates.js - BEAT GATES: big six-sided frames with an energy curtain that switches on and off with the music.
//   - open: fly through, shoot through
//   - live: the curtain stops lasers, and flying through it zaps your shields (no bounce: that would be nasty in VR)
//   - for the last beats before it comes back on it flickers, so you can judge it
// Half the gates run in step with each other and half the other way round, so some are always open.
// The frame is solid. The AI pilots always go round, as if the curtain were on: their avoidance looks seconds ahead.
// Two draw calls for all the gates (frames, curtains) plus the frames' ink outline. Tuning: CONFIG.gates.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { cullEach } from '../render/cullInstances.js';
import { createCompound } from './compound.js';
import { archSegments } from './solidKernels.js';
import { beatNow } from './beat.js';
import { rnd, randomSpot, spotOk } from './placement.js';

const G = CONFIG.gates;
const TAU = Math.PI * 2, TUBE = 0.075, IN = 0.86;   // (IN: the curtain's inner circle, what counts as "through the gate")

export function createGates(scene, ctx) {
  const field = CONFIG.world.asteroidFieldSize, list = [];
  // Frame spheres along the six sides; `fill` = spheres that plug the opening (only for the AI's look-ahead and for placing things)
  const offs = [], fill = [];
  for (let s = 0; s < 6; s++) for (let i = 0; i < 6; i++) {
    const a = (s / 6) * TAU, b = ((s + 1) / 6) * TAU, t = i / 6;
    offs.push(new THREE.Vector3(Math.cos(a) * (1 - t) + Math.cos(b) * t, Math.sin(a) * (1 - t) + Math.sin(b) * t, 0));
  }
  for (const [r, n] of [[0, 1], [0.32, 6], [0.64, 12]]) for (let i = 0; i < n; i++) fill.push(new THREE.Vector3(Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r, 0));
  const frameR = 0.095, fillR = 0.22;
  const solid0 = createCompound(list, field, CONFIG.hulks.damageScale, 'gate'), near = solid0.near;

  for (let i = 0; i < G.count; i++) for (let t = 0; t < 60; t++) {
    const scale = rnd(G.scaleMin, G.scaleMax), pos = randomSpot(i < Math.ceil(G.count * 0.7));
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-0.25, 0.25), rnd(0, TAU), rnd(-0.3, 0.3), 'YXZ'));   // standing up
    const turn = (o) => o.clone().multiplyScalar(scale).applyQuaternion(quat);
    const world = offs.map(turn), plug = fill.map(turn), radii = world.map(() => frameR * scale), plugR = plug.map(() => fillR * scale);
    const bound = scale * 1.1;
    if (!spotOk(ctx, pos, world.concat(plug), radii.concat(plugR), bound, 60, solid0)) continue;
    list.push({ pos, quat, scale, world, radii, sr: frameR * scale, bound, normal: new THREE.Vector3(0, 0, 1).applyQuaternion(quat), phase: i % 2, live: false, level: 0,
      ai: { pos, world: world.concat(plug), radii: radii.concat(plugR), sr: 0, bound } });
    break;
  }
  const aiList = list.map((g) => g.ai), aiSeg = archSegments(aiList, field);

  let frames = null, curtains = null;
  if (list.length) {
    const fg = new THREE.TorusGeometry(1, TUBE, 5, 6);
    frames = new THREE.InstancedMesh(fg, new THREE.MeshLambertMaterial({ color: 0x8a95a8, flatShading: true, emissive: 0x141a28 }), list.length);
    curtains = new THREE.InstancedMesh(new THREE.CircleGeometry(0.95, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, toneMapped: false, fog: false }), list.length);
    cullEach(frames); cullEach(curtains);
    frames.name = 'gateFrames'; curtains.name = 'gateCurtains';
    for (let i = 0; i < list.length; i++) curtains.setColorAt(i, new THREE.Color(0));
    scene.add(frames, curtains);
  }

  // Where does the line a -> b cross gate g's curtain? 0..1, or -1.
  const c = new THREE.Vector3(), pa = new THREE.Vector3(), pb = new THREE.Vector3();
  function crossing(g, a, b) {
    near(g, a, c);
    pa.subVectors(a, c); pb.subVectors(b, c);
    const da = pa.dot(g.normal), db = pb.dot(g.normal);
    if (da * db > 0 || da === db) return -1;
    const u = da / (da - db);
    pa.lerp(pb, u);
    return pa.lengthSq() < (g.scale * IN) ** 2 ? u : -1;
  }

  let focused = false;   // between focus() and focus(null) the AI's look-ahead is asking (solids.js): gates count as shut
  const solid = {
    ...solid0,
    focus(centre, R) { focused = !!centre; aiSeg.focus(centre, R); },
    segmentHit(a, b, normalOut) {
      if (focused) return aiSeg.segmentHit(a, b, normalOut);
      let best = solid0.segmentHit(a, b, normalOut);
      for (const g of list) {
        if (!g.live) continue;
        const u = crossing(g, a, b);
        if (u >= 0 && (best < 0 || u < best)) { best = u; if (normalOut) { normalOut.copy(g.normal); if (pb.dot(g.normal) > 0) normalOut.negate(); } }
      }
      return best;
    },
    blocked(point, margin = 0) {   // (nothing is placed, and nobody comes back to life, in the opening)
      if (solid0.blocked(point, margin)) return true;
      for (const g of list) { near(g, point, c); if (c.distanceToSquared(point) < (g.scale * 0.8 + margin) ** 2) return true; }
      return false;
    },
    snapshot: () => ({ type: 'arch', field, items: aiList.map((r) => ({ pos: r.pos.toArray(), world: r.world.map((w) => w.toArray()), sr: r.sr, radii: r.radii, bound: r.bound })) }),
  };

  // --- each frame: switch the curtains, zap whoever flies through a live one ---
  const dummy = new THREE.Object3D(), colour = new THREE.Color(G.color), now = new THREE.Color(), last = new Map(), hitAt = new THREE.Vector3();
  function zap(s) {
    const p = s.position, l = last.get(s);
    if (!l) { last.set(s, p.clone()); return; }
    if (!s.dead && l.distanceToSquared(p) < 100 * 100) for (const g of list) {   // (a longer hop is a respawn, not flying)
      if (!g.live) continue;
      const u = crossing(g, l, p);
      if (u < 0) continue;
      hitAt.copy(l).lerp(p, u);
      s.hit(G.damage, hitAt.clone(), { gate: true, shake: 0.5 });
      if (s.stats) s.stats.gateZaps = (s.stats.gateZaps || 0) + 1;
      ctx.entities.emit('gateZap', { ship: s, gate: g });
      ctx.explosions.spawn(hitAt, 0.35);
      break;
    }
    l.copy(p);
  }
  return {
    solid,
    list,
    update(dt, c2) {
      if (!list.length) return;
      const b = beatNow(c2), period = G.onBeats + G.offBeats, ship = c2.ship.position;
      list.forEach((g, i) => {
        const t = (((b.x + g.phase * G.onBeats) % period) + period) % period;   // 0 = just switched on
        g.live = t < G.onBeats;
        const warn = !g.live && t > period - G.warnBeats;
        g.level = g.live ? 0.3 + 0.35 * b.pulse : warn ? 0.22 * (b.p * 4 % 1 < 0.5 ? 1 : 0) : 0;
        near(g, ship, dummy.position);
        dummy.quaternion.copy(g.quat); dummy.scale.setScalar(g.scale); dummy.updateMatrix();
        frames.setMatrixAt(i, dummy.matrix); curtains.setMatrixAt(i, dummy.matrix);
        curtains.setColorAt(i, now.copy(colour).multiplyScalar(g.level));
      });
      frames.instanceMatrix.needsUpdate = curtains.instanceMatrix.needsUpdate = curtains.instanceColor.needsUpdate = true;
      if (c2.game && c2.game.state !== 'playing') { last.clear(); return; }
      if (c2.player) zap(c2.player);
      for (const e of c2.fighters ? c2.fighters.all : []) if (e && e.active) zap(e);
    },
  };
}
