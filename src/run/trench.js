// ---------------------------------------------------------------------------
// trench.js - the REACTOR RUN (a script of run/objectives.js: type 'trench'): alone down the trench of a giant fortress station, to its reactor.
//
//   THE TRENCH  a trench that winds in from the rim to the tower (trenchTrack.js), lined with turrets (trenchGuns.js), with things in the way.
//     The planet dive's rules, on a station: a thin safe BAND over the hull, drawn as a red floor and a blue roof with the height gauge (diveLane.js).
//     Under the red line its shield burns your hull (the map's planet.damageAlt, world/planet.js). Over the blue one, or outside the trench,
//     all its guns see you after `seenAfter` seconds: every turret fires on every beat, and so do the big guns.
//     You start over the hull; guide rings lead down into its mouth (s.entry: [metres along the trench, height, radius], below 0 = before the mouth).
//     Rings mark a clear way through. Each one pays and tops up the boost; a missed one costs nothing.
//   THE CORE    the reactor hangs in the gap of the tower, dead ahead when the trench opens. Miss it, and you come round for another go.
//   GET OUT     the station blows up after `escapeTime` seconds; the gap where the core hung is wide enough to fly through. Win = `escapeFar` metres
//               away, or live through the blast, which leaves you `blastLeaves` of your hull. Out of time before the core is down = a fail.
//
//   const trench = createTrench(ctx, helpers of the director);   trench.start(cur, s), .update(dt, s), .aims(), .end()
// s = the mission's script in CONFIG.run.missions.trench. ctx.groundTargets = what your own AI gunners may shoot at that is no ship.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createDiveLane } from './diveLane.js';
import { createTrack } from './trenchTrack.js';
import { createGuns } from './trenchGuns.js';

const RING = 0x35e0ff, NEXT = 0xff5cf0, HOT = '#ff5a4a', GOOD = '#5dff8a', rand = (a, b) => a + Math.random() * (b - a);

export function createTrench(ctx, H) {
  const v = new THREE.Vector3(), w = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4();
  const lane = createDiveLane(ctx);
  let cur = null;
  const roofAt = (s, d) => s.floor + s.window[0] + (s.window[1] - s.window[0]) * Math.max(0, Math.min(1, d / cur.track.length));

  // put your ship d metres along the trench, y over the hull, looking down it
  function put(d, y, x = 0) {
    const T = cur.track, P = ctx.ship.position;
    T.at(d, x, y, P); T.at(d + 400, 0, d < 0 ? y - 90 : y, w); ctx.ship.quaternion.setFromRotationMatrix(m4.lookAt(P, w, UP)); ctx.flight.reset(); ctx.controls.throttle = CONFIG.flight.launchThrottle; cur.prev = null;
  }

  function start(c, s) {
    cur = c; const PL = ctx.planet, fac = (ctx.run && ctx.run.sectorDef && ctx.run.sectorDef.faction) || 'authority', paint = CONFIG.paints[fac];
    PL.calm = true;
    const T = cur.track = createTrack(PL.center, PL.radius, s, paint); cur.stage = 'trench'; cur.high = 0; cur.far = 0; cur.passed = 0; cur.next = 0; cur.shot = 0; cur.gain = 0;
    // things in the way, and after each of them a ring on the clear side
    const kinds = ['left', 'over', 'right', 'under', 'post'], y0 = s.floor, gates = [], taken = []; let bag = [], last = '';
    for (let d = s.gateEvery; d < T.length - 420; d += s.gateEvery) {
      const top = roofAt(s, d), band = top - y0, mid = y0 + band / 2, at = d - s.gateEvery * 0.3, W = T.half; let x = 0, y = mid;
      if (gates.length) {
        if (!bag.length) { bag = kinds.slice().sort(() => Math.random() - 0.5); if (bag[bag.length - 1] === last) bag.unshift(bag.pop()); }
        const kind = last = bag.pop(), h = T.wall / 2; taken.push(at);
        if (kind === 'left' || kind === 'right') { const m = kind === 'left' ? -1 : 1; T.block(at, m * W * 0.5, h, 14, W * 0.5, h, 'warn'); x = -m * W * 0.5; }
        if (kind === 'post') { T.block(at, 0, h, 16, 24, h, 'warn'); x = (Math.random() < 0.5 ? -1 : 1) * W * 0.6; }
        if (kind === 'over') { const t = y0 + band * 0.36; T.block(at, 0, t / 2, 16, W, t / 2, 'warn'); y = (t + top) / 2; }
        if (kind === 'under') { const t = y0 + band * 0.62; T.block(at, 0, (t + T.wall + 8) / 2, 16, W, (T.wall + 8 - t) / 2, 'warn'); y = (y0 + t) / 2; }
      }
      const r = Math.min(s.gateRadius, y - y0 - 1, top - y - 1), pos = T.at(d, x, y, new THREE.Vector3()), ring = H.makeRing(r, RING, 1.6);
      ring.group.position.copy(pos); ring.group.lookAt(w.copy(pos).add(T.frame(d).t)); H.group().add(ring.group);
      gates.push({ d, x, y, r, pos, ring });
    }
    // the way in: rings from where you start, down over the hull and into the mouth. They only show the way: no pay, no count.
    for (const [d, y, r] of s.entry.slice().reverse()) {
      const pos = T.at(d, 0, y, new THREE.Vector3()), ring = H.makeRing(r, RING, 1.8); ring.group.position.copy(pos); ring.group.lookAt(T.at(d - 200, 0, y + 45, w)); H.group().add(ring.group);
      gates.unshift({ d, x: 0, y, r, pos, ring, guide: true });
    }
    cur.gates = gates; cur.rings = gates.filter((g) => !g.guide).length; const hub = T.tower(); T.skyline(s.towers);
    ctx.solids.providers.push(T.solid);
    H.group().add(T.build());
    // the turrets: on brackets along both walls and on posts in the middle, thicker toward the end
    const G = cur.guns = createGuns(ctx, s, paint, H.group()), K = s.guns, sector = (ctx.run && ctx.run.data && ctx.run.data.sectorIdx) || 0, crowd = K.crowd[Math.min(K.crowd.length - 1, sector)]; let side = Math.random() < 0.5 ? -1 : 1, n = 0;
    for (let d = 380; d < T.length - 120; d += (K.apart[0] + (K.apart[1] - K.apart[0]) * d / T.length) * crowd * rand(0.85, 1.15)) {
      if (taken.some((t) => Math.abs(t - d) < 45) || gates.some((g) => Math.abs(g.d - d) < 30)) continue;
      const f = T.frame(d);
      if (++n % 4 === 0) { const x = rand(-0.55, 0.55) * T.half; G.add(T.at(d, x, y0 + 4, v), UP, y0 + 4, d); continue; }
      const y = rand(y0 + 16, roofAt(s, d) - 12); side = -side; G.add(T.at(d, side * (T.half - 17), y, v), w.copy(f.n).multiplyScalar(-side), 17, d);
    }
    for (const [x, z] of [[-1, 0.5], [1, 0.5], [-1, -0.6], [1, -0.6]]) { const f = T.frame(T.length); G.add(v.copy(hub.pos).addScaledVector(f.n, x * 230).addScaledVector(f.t, -z * 260).setY(PL.center.y + 40), UP, 40, T.length + s.bowl - 260 * z); }
    G.ready(); G.onDown = () => { cur.shot++; H.award(s.perGun, 'turret'); downSound(); };
    buildCore(hub.pos, s);
    cur.limit = (T.length + s.runUp + s.bowl) / (CONFIG.flight.maxSpeed * s.pace) + s.spare;
    put(-s.runUp, s.startAlt);
    H.say('DOWN INTO THE TRENCH', '#5ad8ff', 4);
  }
  const downSound = () => { ctx.audio.explosion(); if (ctx.rhythm && ctx.rhythm.enabled) ctx.rhythm.noteKill(); };

  function buildCore(pos, s) {
    const g = new THREE.Group(), hot = new THREE.MeshBasicMaterial({ color: 0xff6a2a, toneMapped: false, fog: false }), cage = new THREE.MeshLambertMaterial({ color: 0x8a90a8, emissive: 0x20242e }), hp = s.coreHealth[Math.min(s.coreHealth.length - 1, (ctx.run && ctx.run.data && ctx.run.data.sectorIdx) || 0)];
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(s.coreRadius * 0.78, 2), hot));
    for (const [x, y] of [[0, 0], [Math.PI / 2, 0], [0, Math.PI / 2]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(s.coreRadius, 1.6, 8, 40), cage); t.rotation.set(x, y, 0); g.add(t); }
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, s.coreAlt * 2 - 4, 10, 1, true), hot));   // the beam it hangs in, from the floor to the crown
    g.position.copy(pos); H.group().add(g);
    const core = { name: 'REACTOR', team: 'station', position: g.position, radius: s.coreRadius, velocity: new THREE.Vector3(), dead: false, health: hp, maxHealth: hp, mesh: g, hot, hurt: 0, setSelected() {},
      hit(dmg) { if (core.dead || !cur || cur.stage === 'out') return; core.health -= dmg; core.hurt = 1; if (core.health <= 0) blow(); } };
    cur.core = core; cur.coreOpen = false;
  }
  function openCore(on) {
    if (cur.coreOpen === on) return; cur.coreOpen = on;
    for (const l of [ctx.targets, ctx.groundTargets]) { const i = l.indexOf(cur.core); if (on && i < 0) l.push(cur.core); if (!on && i >= 0) l.splice(i, 1); }
  }
  function blow() {
    const s = cur.script, c = cur.core; c.dead = true; c.mesh.visible = false; openCore(false);
    for (let i = 0; i < 4; i++) ctx.explosions.spawn(v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(18).add(c.position).clone(), 4);
    downSound(); H.award(s.corePay, 'reactor'); cur.guns.silence(); lane.hide(); for (const g of cur.gates) g.ring.group.visible = false;
    cur.stage = 'out'; cur.out = s.escapeTime; cur.pop = 0; H.say('GET OUT OF THERE!', HOT, 4);
  }

  function update(dt, s) {
    const T = cur.track, P = ctx.ship.position, PL = ctx.planet, beat = H.pulse(), dead = ctx.player.dead, near = T.near(P), d = near.d, x = near.x, y = near.y;
    const mid = cur.core.position, hubD = Math.hypot(P.x - mid.x, P.z - mid.z), rc = ctx.rhythm && ctx.rhythm.started ? ctx.rhythm.clock() : null;
    PL.beat.value = rc && rc.started ? (((rc.m - rc.t0) / rc.spb) % 4096 + 4096) % 4096 : ctx.elapsed / 0.7;
    T.pulse(beat); cur.core.hurt = Math.max(0, cur.core.hurt - dt * 5); cur.core.hot.color.setRGB(1, 0.32 + 0.3 * beat + 0.4 * cur.core.hurt, 0.12 + 0.8 * cur.core.hurt); cur.core.mesh.rotation.y += dt * 0.5;
    if (cur.stage === 'out') return escape(dt, s, mid);
    if (cur.back && !dead) { cur.back = false; put(cur.stage === 'core' ? T.length - 700 : Math.max(0, cur.far - 150), s.floor + 45); return; }   // (the Teleporter put you in another of your ships: back in where you were)

    const inBowl = hubD < s.bowl + 150, inTrench = d > 0 && d <= T.length && Math.abs(x) < T.half + 6; if (inTrench) cur.far = Math.max(cur.far, d);
    const roof = roofAt(s, d);
    // over the roof, or out of the trench: they see you
    if (dead || (cur.far < 150 && !inBowl) || ((inTrench || inBowl) && y <= roof)) cur.high = Math.max(0, cur.high - dt * 2); else cur.high = Math.min(s.seenAfter + 0.4, cur.high + dt);
    const seen = cur.high >= s.seenAfter;
    if (seen && !cur.seen) H.say('THE BIG GUNS SEE YOU!', HOT, 2.5); cur.seen = seen;
    if (seen && !dead) {   // one big gun a beat, from the top of a wall ahead (in the bowl: from the crown of the tower)
      const k = Math.floor(PL.beat.value); if (k !== cur.heavyBeat) { cur.heavyBeat = k; cur.guns.heavy(inBowl ? v.copy(mid).setY(PL.center.y + 350) : T.at(Math.min(T.length, Math.max(0, d) + 500), (k % 2 ? 1 : -1) * (T.half + 16), T.wall + 25, v)); }
    }
    cur.guns.update(dt, inBowl && d > T.length - 100 ? T.length + s.bowl - 300 : d, seen);   // (round the tower its own guns are always in reach)

    // the rings
    const g = cur.gates[cur.next];
    cur.gates.forEach((q, i) => { q.ring.group.visible = i >= cur.next && i < cur.next + (g && g.guide ? 4 : 2); q.ring.setColor(i === cur.next ? NEXT : RING); q.ring.pulse(beat, i === cur.next ? 1 : 0.5); });
    if (g && (inTrench || g.guide) && !dead && d >= g.d) {
      if (cur.prev && cur.prev.d < g.d && Math.hypot(x - g.x, y - g.y) <= g.r + 6) {
        if (g.guide) { if (!cur.gates[cur.next + 1].guide) H.say('YOU ARE IN. STAY LOW', GOOD, 2.5); } else {
        cur.passed++; H.award(s.perGate, 'ring'); const st = ctx.flight.state; st.boostCharge = Math.min(1, st.boostCharge + s.boostBack); H.say(`RING ${cur.passed}  +BOOST`, '#35e0ff', 1.2); }
      }
      cur.next++;
    }
    cur.prev = cur.prev || {}; cur.prev.d = d;

    // the core: open as soon as you can see it
    if (cur.stage === 'trench' && d > T.length - 260) { cur.stage = 'core'; H.say('HIT THE REACTOR!', '#ff9a3a', 4); }
    openCore(cur.stage === 'core');
    if (cur.stage === 'core' && !dead) {
      const toward = v.copy(mid).sub(P).dot(w.copy(ctx.flight.state.velocity)) > 0;
      if (toward !== cur.toward) { cur.toward = toward; if (!toward) H.say('COME ROUND AGAIN', '#ff9a3a', 2.5); }
    }
    const left = cur.limit - cur.t;
    if (left <= 0) { H.say('THE REACTOR IS SEALED', HOT, 4); return H.finish('fail', 'The station sealed its reactor'); }
    // the band, drawn toward a point down the middle of the trench
    if (cur.stage === 'core') v.copy(mid); else T.at(Math.max(0, d) + 420, 0, y, v);
    lane.update(dt, { floor: s.floor, roof, alt: PL.altitude(P), to: v, on: !dead && (cur.stage === 'core' ? inBowl || inTrench : d > -500), hidden: !seen });
    const lines = y < s.floor ? 'SHIELD BURN: CLIMB!' : seen ? 'THEY SEE YOU: GET DOWN' : d < 0 ? (g && g.guide ? 'FOLLOW THE RINGS DOWN' : 'DIVE INTO THE TRENCH') : cur.high > 0.1 ? 'TOO HIGH!' : 'IN THE BAND';
    const togo = cur.stage === 'core' ? `REACTOR ${Math.max(1, Math.round(100 * cur.core.health / cur.core.maxHealth))}%` : `${((T.length - Math.max(0, d)) / 1000).toFixed(1)} km to go`;
    H.drawPanel('REACTOR RUN', [lines, `${togo}  ${H.clock(left)}`], cur.stage === 'core' ? H.aimHint(mid) : `${cur.shot} turrets  |  stay ${s.floor}-${Math.round(roof)} m`);
  }

  function escape(dt, s, mid) {   // the station is going up, faster and faster
    const P = ctx.ship.position, d = P.distanceTo(mid); cur.out -= dt; cur.pop -= dt; cur.guns.update(dt, cur.track.near(P).d, false);
    if (cur.pop <= 0) { cur.pop = 0.12 + 0.4 * cur.out / s.escapeTime; const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * s.bowl; ctx.explosions.spawn(v.set(Math.cos(a) * r, rand(-60, 160), Math.sin(a) * r).add(mid).clone(), rand(2, 5)); }
    if (d >= s.escapeFar || cur.out <= 0) {
      const clear = d >= s.escapeFar;
      for (let i = 0; i < 6; i++) ctx.explosions.spawn(v.set(rand(-300, 300), rand(0, 250), rand(-300, 300)).add(mid).clone(), 8);
      if (!clear && !ctx.player.dead) { const D = ctx.player.defenses; D.shield = 0; D.hull = Math.max(1, Math.min(D.hull, D.maxHull * s.blastLeaves)); ctx.player.shake = 1; }
      H.say(clear ? 'STATION DESTROYED' : 'CAUGHT IN THE BLAST', clear ? GOOD : '#ff9a3a', 4);
      return H.finish('win', '', `${cur.shot} turrets, ${cur.passed} of ${cur.rings} rings${clear ? '' : ', caught in the blast'}`);
    }
    H.drawPanel('GET OUT!', [H.clock(cur.out + 0.99), `${Math.round(s.escapeFar - d)} m to go`], 'climb away from it, on the boost');
  }
  ctx.entities.on('playerReturned', () => { if (cur && !cur.over && cur.stage !== 'out') cur.back = true; });

  return {
    start, update,
    aims() {
      if (!cur || cur.stage === 'out') return [];
      if (cur.stage === 'core') return [{ pos: cur.core.position, label: 'REACTOR', color: '#ff8a5a', ship: cur.core }];
      const g = cur.gates[cur.next]; return g ? [{ pos: g.pos, label: g.guide ? 'WAY IN' : 'RING', color: '#ff5cf0' }] : [{ pos: cur.core.position, label: 'REACTOR', color: '#ff8a5a' }];
    },
    end() {
      if (!cur) return;
      lane.hide(); cur.guns.end(); openCore(false);
      const i = ctx.solids.providers.indexOf(cur.track.solid); if (i >= 0) ctx.solids.providers.splice(i, 1);
      if (ctx.planet) ctx.planet.calm = false; cur = null;
    },
  };
}
