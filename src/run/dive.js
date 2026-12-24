// ---------------------------------------------------------------------------
// dive.js - the PLANET DIVE mission (design doc phase 8b; a script of run/objectives.js: type 'dive').
//
// You are alone and more hunters than you can beat jump in behind you. Dive into the atmosphere and follow the markers to the escape point.
//   - There is a thin safe WINDOW just over the burn: `window` metres tall, thinner toward the end. Inside it they lose you after `loseAfter` seconds.
//     It is drawn ahead of you as a lane between a red floor and a blue roof, with a height gauge left of the crosshair (diveLane.js). Hidden = ctx.player.unseen, which fighter.js
//     chooseTarget() skips. They fly on to wait over the way up to the next climb (so they come down on your tail), and see you again at once when you climb out, or for `flashSeconds` when you fire.
//   - Under planet.damageAlt the hull burns (world/planet.js), and the air drags you down (`sink` m/s): keep the nose up a little.
//   - A marker flown through pays, and tops up the boost. A missed one costs nothing else. A few of them lie up in the open: `hops`.
//   - Win = fly through the escape point. Out of time = a fail (the run goes on).
//
//   const dive = createDive(ctx, helpers of the director);   dive.start(cur, s), dive.update(dt, s), dive.aims(), dive.end()
// s = the mission's script in CONFIG.run.missions.dive (explained there). The markers lie in the middle of the window, but for the `climbs`; the last one is the
// escape point.  shadowSpeed = how much faster than usual they fly to their place over the next climb.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createDiveLane } from './diveLane.js';

const LOW = 0xff9a3a, OPEN = 0x35e0ff, EXIT = 0x5dff8a, NEXT = 0xff5cf0;

export function createDive(ctx, H) {
  const up = new THREE.Vector3(), v = new THREE.Vector3(), rel = new THREE.Vector3(), rand = (a, b) => a + Math.random() * (b - a);
  let cur = null;
  const lane = createDiveLane(ctx);
  const bandAt = (s, i) => s.window[0] + (s.window[1] - s.window[0]) * Math.min(1, i / (s.markers - 1));   // how tall the window is on the way to marker i

  function start(c, s) {
    cur = c; ctx.planet.calm = true;
    const PL = ctx.planet, P = ctx.ship.position, top = PL.entryAlt, low = PL.damageAlt;
    const level = (d, p) => { PL.up(p, up); return d.addScaledVector(up, -d.dot(up)).normalize(); };   // a heading along the ground
    // the way there bends a little from marker to marker, round whatever is in the way
    let best = null;
    for (let t = 0; t < 24 && !(best && best.bad === 0); t++) {
      const dir = level(v.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion).clone(), P).applyAxisAngle(PL.up(P, up), t ? rand(-1, 1) * Math.min(Math.PI, 0.15 * t) : 0);
      const list = []; let pos = P.clone(), len = 0, bad = 0;
      for (let i = 0; i < s.markers; i++) {
        const last = i === s.markers - 1, k = s.climbs[i], open = k !== undefined, band = bandAt(s, i), at = open ? low + k * (top - low) : low + band / 2, radius = open ? s.radius : Math.min(s.radius, band / 2 + 2);   // (a low one just fills the window)
        let spot = null;
        for (let n = 0; n < 30 && !spot; n++) {
          const d = level(dir.clone(), pos).applyAxisAngle(PL.up(pos, up), rand(-1, 1) * (s.bendDeg + n * 1.5) * Math.PI / 180);
          const q = pos.clone().addScaledVector(d, s.leg * rand(0.9, 1.1)); PL.up(q, up); q.addScaledVector(up, at - PL.altitude(q));
          if (n < 29 && (ctx.solids.blocked(q, radius + 40) || ctx.solids.segmentHit(pos, q, null) >= 0)) continue;
          if (n === 29) bad++;
          spot = q; dir.copy(d);
        }
        const normal = spot.clone().sub(pos).normalize(); len += pos.distanceTo(spot);
        list.push({ pos: spot, normal, radius, open, last }); pos = spot;
      }
      if (!best || bad < best.bad) best = { list, len, bad };
    }
    cur.bad = best.bad;   // (markers that found no clear spot: for the tests)
    cur.gates = best.list.map((g) => {
      const ring = H.makeRing(g.radius, g.last ? EXIT : g.open ? OPEN : LOW, 2);
      ring.group.position.copy(g.pos); ring.group.lookAt(rel.copy(g.pos).add(g.normal)); H.group().add(ring.group);
      return { ...g, ring };
    });
    cur.next = 0; cur.passed = 0; cur.prev = P.clone(); cur.low = 0; cur.flash = 0; cur.beacons = cur.gates;
    cur.waves = s.waves.map((w) => ({ ...w, fired: false }));
    cur.limit = best.len / Math.min(s.pace, CONFIG.flight.maxSpeed * 0.75) + s.spare;
    cur.marker = H.makeMarker('#ff5cf0'); H.group().add(cur.marker);
    H.say('DIVE! LOSE THEM', '#ff9a3a', 4);
  }

  const hideAlt = (s) => ctx.planet.damageAlt + bandAt(s, cur.next);   // the roof of the window
  function track(dt, s, alt) {   // do they see you?
    const p = ctx.player, was = !!p.unseen;
    cur.flash = Math.max(0, cur.flash - dt);
    cur.low = alt < hideAlt(s) ? cur.low + dt : 0;
    p.unseen = cur.low >= s.loseAfter && !(cur.flash > 0) && !p.dead;
    if (p.unseen && !was) H.say('THEY LOST YOU', '#5dff8a', 2.5);
    if (!p.unseen && was && !p.dead) H.say(cur.flash > 0 ? 'YOUR SHOT GAVE YOU AWAY' : 'THEY SEE YOU!', '#ff5a4a', 2.5);
    // unseen: they fly on above the clouds, spread out over the last low marker before the next climb: you come up right in front of them
    const PL = ctx.planet, climb = cur.gates.findIndex((g, i) => i > cur.next && g.open), roof = hideAlt(s), wait = cur.gates[climb > 0 ? climb - 1 : cur.gates[cur.next].open ? cur.next : cur.gates.length - 1].pos, high = PL.altitude(wait); let i = 0;
    for (const f of ctx.fighters.all) {
      if (!f.active || f.held || f.dead || f.team === p.team) continue;
      f.noRecall = true; f.aimLoose = s.hunters.aimLoose; f.floorAlt = roof + s.hunters.floor;
      if (!p.unseen) { f.goto = null; continue; }
      const a = (i++) * 2.4; f.goto = f.goto || new THREE.Vector3(); f.gotoMul = f.position.distanceTo(wait) > 700 ? s.shadowSpeed : 1;
      PL.up(wait, up);
      f.goto.copy(wait).addScaledVector(up, roof + s.shadowAbove - high).add(v.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(s.shadowSpread));
    }
  }

  function update(dt, s) {
    const pos = ctx.ship.position, PL = ctx.planet, alt = PL.altitude(pos), G = cur.gates, beat = H.pulse();
    H.timedWaves();
    track(dt, s, alt);
    if (alt < PL.entryAlt && !ctx.player.dead) { PL.up(pos, up); pos.addScaledVector(up, -s.sink * dt * Math.min(1, (PL.entryAlt - alt) / 60)); }   // thick air drags you down
    G.forEach((g, i) => {
      g.ring.group.visible = i >= cur.next && i < cur.next + 3;
      if (i === cur.next && !g.last) g.ring.setColor(NEXT);
      g.ring.pulse(beat, i === cur.next ? 1 : 0.5);
    });
    const g = G[cur.next];
    cur.marker.position.copy(g.pos); H.markerScale(cur.marker);
    const a = v.copy(cur.prev).sub(g.pos).dot(g.normal), b = rel.copy(pos).sub(g.pos).dot(g.normal);
    if (a < 0 && b >= 0 && !ctx.player.dead) {   // through its plane
      const off = rel.copy(cur.prev).lerp(pos, a / (a - b)).sub(g.pos).length(), hit = off <= g.radius + 6;
      if (hit) {
        cur.passed++; H.award(s.perGate, 'marker');
        const st = ctx.flight.state; st.boostCharge = Math.min(1, st.boostCharge + s.boostBack);
        if (g.last) { H.say('YOU LOST THEM', '#5dff8a', 4); return H.finish('win', '', `${cur.passed} of ${G.length} markers`); }
        H.say(`MARKER ${cur.passed}  +BOOST`, '#ff9a3a', 1.4);
      } else H.say(g.last ? 'MISSED: come round' : 'MARKER MISSED', '#ffd34a', 1.5);
      if (!g.last) { g.ring.group.visible = false; cur.next++; 
        if (G[cur.next].open && !g.open) {
          H.say('CLIMB: STAY FAST', '#35e0ff', 2.5);
          const w = cur.waves.find((x) => !x.fired && x.at === undefined);   // (the first time up: more of them, across your way)
          if (w) { w.fired = true; cur.nextB = cur.next; H.releaseGroup(w.group, 'beacon', w.msg); }
        }
      }
    }
    cur.prev.copy(pos);
    const left = cur.limit - cur.t;
    if (left <= 0) { H.say('THE WAY OUT IS SHUT', '#ff5a4a', 4); return H.finish('fail', 'The escape window closed'); }
    lane.update(dt, { floor: PL.damageAlt, roof: hideAlt(s), alt, to: G[cur.next].pos, on: !G[cur.next].open && !ctx.player.dead, hidden: !!ctx.player.unseen });
    const state = alt < PL.damageAlt ? 'BURNING: CLIMB!' : ctx.player.unseen ? 'HIDDEN' : alt < hideAlt(s) ? 'LOSING THEM...' : 'THEY SEE YOU: DIVE';
    const n = G[cur.next];
    H.drawPanel('PLANET DIVE', [state, `${Math.min(cur.next + 1, G.length)}/${G.length}  ${H.clock(left)}`], `${Math.round(n.pos.distanceTo(pos))} m: ${H.aimHint(n.pos)}  |  stay ${Math.round(PL.damageAlt)}-${Math.round(hideAlt(s))} m`);
  }
  ctx.entities.on('fire', () => { if (cur && cur.script.type === 'dive' && !cur.over && cur.low > 0) cur.flash = cur.script.flashSeconds; });

  return {
    start, update,
    aims: () => { const g = cur && cur.gates[cur.next]; return g ? [{ pos: g.pos, label: g.last ? 'ESCAPE' : 'MARKER', color: g.last ? '#5dff8a' : '#ff5cf0' }] : []; },
    end() { cur = null; lane.hide(); if (ctx.planet) ctx.planet.calm = false; ctx.player.unseen = false; },
  };
}
