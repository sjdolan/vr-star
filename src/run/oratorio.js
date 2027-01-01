// ---------------------------------------------------------------------------
// oratorio.js - how the campaign ends: the Precentor falls at the Core, and the Choir's carrier, the ORATORIO, jumps in behind him.
//
//   calm   a few quiet seconds: it feels like the end
//   jump   the carrier streaks in a few km away
//   here   its hull guns are awake and fighters come out of its bays, again and again. Nothing can hurt it. A wingman (or Collective command) tells you
//          to run; a jump gate opens (departure.js), and through it you are out. If there is something to scan, the gate only opens once that is done,
//          and help jumps in first (missions.js scanRelief): Stephen's rule, the scan moves the story on and is not where you should fail.
//
// Which chapter it is depends on what you did on earlier runs (career.oratorio: 0 = never met it, 1 = met it, 2 = scanned it):
//   'escape'  the first time: get out
//   'scan'    met it before, and this run is volume `scanVolume` or louder: stay within `scan.range` metres of its hull for `scan.seconds` in all, then get out
//   'again'   any other time: get out
// The run is won from the moment the Precentor is down: shot down, ejected or quit on the way out, you only miss the bonus (and an unfinished scan).
// Not with two players, not in a single mission of the last boss. (SINGLE MISSION has two entries of its own: the chapters without the boss.)
//
//   ctx.oratorio = {
//     due()        will it come at the end of this mission?          steps()    builds it while the mission loads (objectives.finishBegin)
//     begin()      the Precentor is down (departure.js)              on, gateDue, hold (your side stays: you are not done yet)
//     chapterFor(node, spec)   the same before the mission starts (run.js: who has to come along)
//     lines() aims()   for the panel and the arrows                  approach(gate)   where the autopilot takes you
//     out()        you are through the gate                          fell()     you did not make it: -> the result (still won)
//     adrift(dt)   you ejected: true = somebody has picked you up    view(camera)   every frame, before drawing (carrierDepth.js)
//   }
//   What happened is kept in run.mission.encore = { chapter, escaped, scanned, fell }.
// It arrives at one of the places the Core map keeps free of rocks for it (CONFIG.world.visitor in maps.js: the map repeats, so there are many).
// Numbers: CONFIG.run.oratorio. Its shape, guns and depth trick are the carrier battle's: world/carrierModels.js, carrierParts.js, carrierDepth.js.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { boxSolid, hulkShape } from '../world/hulks.js';
import { foldable } from '../world/carriers.js';
import { carrierModel } from '../world/carrierModels.js';
import { carrierDepth } from '../world/carrierDepth.js';
import { callSign } from '../radio/chatter.js';
import { chapterAt } from './single.js';

const SKIP = /[?&]once\b/.test(location.search) && !/[?&]gate\b/.test(location.search);
const Y = new THREE.Vector3(0, 1, 0), NONE = new THREE.Vector3(), AWAY = 1e6;
const SAYS = {
  escape: ['That is a Choir carrier! Our guns won\'t even scratch it. Get out of here!', 'There\'s a ring opening. Fly for it!'],
  scan: ['The Oratorio again. Get in close and scan it. The gate opens when we have the scan!', 'The ring is open. Jump!'],
  again: ['The Oratorio again! We can\'t hurt it like this. Get out!', 'The ring is open. Go!'],
};

const RELIEF = {
  authority: 'You have been a friend to the Authority. Your ship is patched up. We take their fighters, you scan.',
  syndicate: 'The Fat Cat looks after his friends. Your ship is patched up. We take the fighters, you scan.',
  collective: 'The Patch never leaves you alone out here. Your ship is patched up. We take their fighters, you scan!',
};

export function createOratorio(ctx, { scene }) {
  const C = CONFIG.run.oratorio;
  const stage = new THREE.Group(); stage.name = 'oratorio'; stage.visible = false; scene.add(stage);
  const v = new THREE.Vector3(), w = new THREE.Vector3(), glow = new THREE.Color(0xffd890);
  let h = null, solid = null, view = null, half = null, cur = null, adriftT = 0;
  const parts = () => ctx.battle.parts;

  function chapter() {
    const run = ctx.run, m = run && run.inMission && run.mission;
    if (SKIP || !C.on || !m || m.two) return null;
    return chapterFor(m.node, m.spec);
  }
  function chapterFor(node, spec) {
    const run = ctx.run; if (SKIP || !C.on) return null;
    const own = spec && spec.script && spec.script.chapter; if (own) return own;
    if (node.kind !== 'boss' || run.data.sectorIdx + 1 < CONFIG.run.sectors.length) return null;
    if (run.data.trial) return chapterAt(run.volume);   // (a single mission: the volume picked there decides)
    return !run.career.oratorio ? 'escape' : run.career.oratorio === 1 && run.volume >= C.scanVolume ? 'scan' : 'again';
  }

  // ---------------- built while the mission loads, and kept out of sight ----------------
  function* steps() {
    clear(); if (!chapter()) return;
    const V = CONFIG.world.visitor, { root, near, parts: boxes, bays, guns, domes, tunnel } = yield* carrierModel('choir', CONFIG.lobby.teamColors[1]); yield;
    const shape = hulkShape({ parts: boxes }, 1), quat = new THREE.Quaternion().setFromAxisAngle(Y, ((V && V.yawDeg[0]) || 0) * Math.PI / 180);
    h = { center: new THREE.Vector3(0, AWAY, 0), quat, invQuat: quat.clone().invert(), parts: shape.parts, boundR: shape.boundR, samples: shape.samples, mesh: root, faction: 'choir', bays, guns, domes, tunnel, near };
    root.position.copy(h.center); root.quaternion.copy(quat); foldable(h); stage.add(root); yield;
    const box = new THREE.Box3(); for (const o of root.children) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox); } half = box;
    solid = boxSolid([h], 1e7); h.solid = solid;
    view = ctx.multiview ? null : carrierDepth(stage, [h]); yield;
    parts().sealed = true; parts().start([{ h, team: 'team2', color: 0xffc84a }]); yield;
    if (ctx.rhythm && ctx.rhythm.enabled) yield* ctx.rhythm.prepareSteps(C.track, tempo(), true);
  }
  const tempo = () => (ctx.run && ctx.run.rules && ctx.run.rules.tempo) || 1;
  function clear() {
    cur = null; adriftT = 0; stage.visible = false;
    if (!h) return;
    const i = ctx.solids.providers.indexOf(solid); if (i >= 0) ctx.solids.providers.splice(i, 1);
    parts().stop(); parts().sealed = false;
    const all = []; stage.traverse((o) => { if (o.geometry) all.push(o); });
    for (const o of all) { o.geometry.dispose(); if (!o.userData.inkOutline) o.material.dispose(); o.removeFromParent(); }   // (off their parents, so that the ink look forgets them)
    stage.clear(); h = solid = view = half = null;
  }
  ctx.entities.on('menuOpen', clear);

  // ---------------- where it comes in ----------------
  // How far a spot is from the hull (its box), if the carrier lay at `at`
  const gap = (pos, at) => half.distanceToPoint(w.copy(pos).sub(at).applyQuaternion(h.invQuat));
  function choose() {
    const V = CONFIG.world.visitor, P = ctx.ship.position, nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ctx.ship.quaternion), at = new THREE.Vector3(), best = new THREE.Vector3(), hole = new THREE.Vector3(), star = ctx.spawns.toStar(P, hole) && hole; let least = Infinity;
    const low = ctx.planet ? ctx.planet.entryAlt : -Infinity;
    if (V) {
      const F = CONFIG.world.asteroidFieldSize, [x, y, z] = V.at[0], n = [x, y, z].map((c, i) => Math.round((P.getComponent(i) - c) / F));
      for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) for (let k = -2; k <= 2; k++) {
        at.set(x + (n[0] + i) * F, y + (n[1] + j) * F, z + (n[2] + k) * F);
        if (ctx.planet && ctx.planet.altitude(v.copy(at).addScaledVector(Y, half.min.y)) < low) continue;
        const d = gap(P, at); if (d < C.leastAt) continue;
        const cost = v.copy(at).sub(P).angleTo(nose) * 57.3 + (star ? v.setY(0).angleTo(star) * 57.3 * C.starSide : 0) + Math.max(0, Math.abs(d - C.arriveAt) - 300) * C.perKm / 1000;
        if (cost < least) { least = cost; best.copy(at); }
      }
    }
    if (least === Infinity) best.copy(P).addScaledVector(nose.setY(Math.max(0, nose.y)).normalize(), C.arriveAt + half.max.z);
    return best;
  }

  // ---------------- who tells you ----------------
  function tell(text) {
    const mate = ctx.ships.filter((s) => s !== ctx.player && s.team === ctx.player.team && s.active && !s.held && !s.dead && !s.out && !s.mount && !(s.jumping > 0)).sort((a, b) => a.position.distanceTo(ctx.ship.position) - b.position.distanceTo(ctx.ship.position))[0];
    ctx.entities.emit('radio', { speaker: mate ? callSign(mate) : 'COLLECTIVE COMMAND', text, color: '#7dff9a', voice: mate ? 'wing' : 'patchbay', seconds: C.saySeconds });
  }
  const note = () => ctx.run.mission.encore;

  // ---------------- every frame ----------------
  function update(dt) {
    if (!cur || !h || !ctx.game || ctx.game.state !== 'playing') return;
    cur.t += dt;
    if (cur.phase === 'calm') {
      if (!cur.last && cur.t >= C.lastWords && ctx.run.mission.node.kind === 'boss') { cur.last = true; ctx.entities.emit('radio', { speaker: 'THE PRECENTOR', text: 'The hymn does not end with me, little noise-maker. Listen. It has only begun.', color: '#ffd34a', voice: 'precentor', seconds: C.saySeconds }); }
      if (cur.t < C.calm) return;
      cur.to = choose(); cur.phase = 'jump'; cur.t = 0; stage.visible = true;
      ctx.entities.emit('bossJump', { boss: true, position: cur.to });
      if (ctx.rhythm && ctx.rhythm.change) ctx.rhythm.change(C.track, tempo());
    }
    if (cur.phase === 'jump') {   // (as a fighter jumps in: a streak that slows down into a ship)
      const k = Math.max(0, 1 - cur.t / C.jumpTime);
      h.mesh.scale.set(1 - 0.6 * k, 1 - 0.6 * k, 1 + 6 * k * k); h.center.copy(cur.to).addScaledVector(v.set(0, 0, 1).applyQuaternion(h.quat), C.jumpFrom * k * k); h.mesh.position.copy(h.center);
      if (k <= 0) arrived();
    }
    if (cur.phase === 'here') here(dt);
    const c = ctx.rhythm && ctx.rhythm.enabled && ctx.rhythm.started ? ctx.rhythm.clock() : null;
    parts().update(dt, c && c.started ? (c.m - c.t0) / c.spb : ctx.elapsed / 0.7, null);
  }
  function arrived() {
    cur.phase = 'here'; cur.t = 0; cur.nextWing = C.launch.first; h.mesh.scale.set(1, 1, 1);
    ctx.solids.providers.push(solid); parts().awake = true;
    ctx.beams.flash(h.center, NONE, glow, 1500, 0.8, 1.5); ctx.beams.ring(h.center, NONE, glow, 1600, 1.4, 1.5);
    ctx.entities.emit('bossSlam', { step: 2 });
    cur.horn = true;
    if (ctx.rhythm && ctx.rhythm.say) ctx.rhythm.say('THE ORATORIO', '#ffd34a', 'a Choir carrier has jumped in');
  }
  function here(dt) {
    const P = ctx.player, L = C.launch, says = SAYS[cur.chapter];
    if (cur.horn && cur.t >= C.hornAt) { cur.horn = false; ctx.entities.emit('foghorn', { position: h.center }); }
    if (cur.said === 0 && cur.t >= C.warnAt) { cur.said = 1; tell(says[0]); }
    if (cur.said === 1 && cur.open && cur.t >= cur.open + 1.5) { cur.said = 2; tell(says[1]); }
    if (cur.t >= cur.nextWing && !ctx.match.over) {
      cur.nextWing = cur.t + L.every;
      const n = Math.min(L.atOnce, L.most - ctx.departure.foes().length);
      if (n > 0) ctx.objective.sendOut(h.bays.map((y) => ({ pos: v.set(y.s * (y.x + L.off), y.y, y.z).applyQuaternion(h.quat).add(h.center).clone(), dir: w.set(y.s, 0, 0).applyQuaternion(h.quat).clone() })), n);
    }
    if (cur.chapter === 'scan' && !cur.relief && cur.t >= C.scan.help.at) { cur.relief = true; relief(); }
    if (cur.word && cur.t >= C.warnAt + C.saySeconds + 0.3) { const e = cur.word; cur.word = null; if (scanning()) ctx.entities.emit('radio', e); }   // (the warning first: it says what to do)
    if (!cur.open && cur.t >= C.gateAfter && cur.t >= cur.scannedAt + C.scan.gateAfter) cur.open = cur.t;
    if (cur.marks > 0) cur.marks -= dt;
    if (cur.chapter !== 'scan' || cur.scan >= C.scan.seconds || P.dead || P.adrift || ctx.match.over) return;
    cur.gap = gap(ctx.ship.position, h.center); cur.near = cur.gap <= C.scan.range;
    if (!cur.near) return;
    const was = Math.floor(cur.scan); cur.scan += dt;
    if (cur.scan >= C.scan.seconds) {
      note().scanned = true; cur.scannedAt = cur.t; cur.marks = C.scan.showSeconds; ctx.entities.emit('scanned', {});
      if (ctx.rhythm && ctx.rhythm.say) ctx.rhythm.say('SCAN COMPLETE', '#7dff9a', 'three shield domes, and a reactor behind them');
      tell('Got it! Three shield domes, and a reactor deep inside. Now get out!');
    } else if (Math.floor(cur.scan) !== was) ctx.entities.emit('scanTick', { k: cur.scan / C.scan.seconds });
  }
  // Help for the scan: whoever missions.js scanRelief put aside. They jump in beside you, on the carrier's side.
  function relief() {
    const R = ctx.run.mission.spec.relief; if (!R) return;
    const up = ctx.ships.filter((s) => !s.out && !s.held), mine = up.filter((s) => s.team === ctx.player.team).length;
    const n = Math.max(C.scan.help.least, Math.min(R.ships, CONFIG.run.maxShips - mine - C.launch.most));
    const to = v.copy(h.center).sub(ctx.ship.position).normalize().clone(), side = new THREE.Vector3().crossVectors(to, Y).normalize();
    const came = ctx.objective.relief((i, out) => out.copy(ctx.ship.position).addScaledVector(to, 260).addScaledVector(side, (i % 2 ? 1 : -1) * (120 + 90 * i)).addScaledVector(Y, 60 * (i % 3)), n);
    if (!came) return;
    for (const s of ctx.ships) if (s.team === ctx.player.team && !s.out && !s.dead && !s.held && s.defenses) { const d = s.defenses; d.shield = d.maxShield; d.hull = Math.max(d.hull, d.maxHull * C.scan.help.repair); }   // (and they patch you up)
    if (ctx.rhythm && ctx.rhythm.say) ctx.rhythm.say('HELP IS HERE', '#7dff9a', R.faction ? `${CONFIG.factions[R.faction].short} ships with you   shields full, hull patched` : 'The Patch is with you   shields full, hull patched');
    cur.word = { speaker: R.faction ? `${CONFIG.factions[R.faction].short} RELIEF` : 'COLLECTIVE COMMAND', text: RELIEF[R.faction || 'collective'], color: '#7dff9a', voice: R.faction ? 'wing' : 'patchbay', seconds: C.saySeconds + 1 };
  }
  const scanning = () => !!cur && cur.chapter === 'scan' && cur.scan < C.scan.seconds;
  const m = (d) => `${Math.round(d / 20) * 20} m`;

  const api = {
    update, steps, chapter, chapterFor, choose,
    due: () => !!h && !!chapter(),
    get on() { return !!cur; },
    get here() { return !!cur && cur.phase === 'here'; },
    get gateDue() { return !!cur && cur.phase === 'here' && cur.open > 0; },
    get hunters() { return cur && cur.t > C.scan.huntAfter ? C.scan.hunters : 0; },   // how many of them go for you while you scan
    get hold() { return scanning(); },
    get state() { return cur; }, get hull() { return h; },   // (for the tests)
    begin() { cur = { chapter: chapter(), phase: 'calm', t: 0, said: 0, scan: 0, gap: Infinity, near: false, marks: 0, relief: false, word: null, horn: false, scannedAt: chapter() === 'scan' ? Infinity : -Infinity, open: 0 }; ctx.run.mission.encore = { chapter: cur.chapter, escaped: false, scanned: false, fell: false }; },
    lines(gate) {
      if (cur.phase !== 'here') return ['PRECENTOR DOWN', ['THE CORE IS OPEN', ''], ''];
      const way = gate ? `GATE ${m(ctx.ship.position.distanceTo(gate))}` : 'GATE OPENING';
      if (!scanning()) return ['THE ORATORIO', ['GET OUT', way], cur.chapter === 'scan' ? 'scan complete' : 'your guns cannot hurt it'];
      return ['SCAN THE ORATORIO', [`SCAN ${Math.floor(cur.scan)} / ${C.scan.seconds} s`, cur.near ? 'IN RANGE' : `${m(cur.gap)} AWAY`], cur.near ? 'then the gate opens' : `get within ${C.scan.range} m`];
    },
    aims() {
      if (!cur || cur.phase !== 'here') return [];
      if (cur.marks > 0) return h.domes.map((d) => ({ pos: v.set(d.x, d.y + d.up * d.r * 0.75, d.z).applyQuaternion(h.quat).add(h.center).clone(), label: 'WEAK POINT', color: '#ff5cf0' }));
      return scanning() ? [{ pos: h.center, label: 'SCAN', color: '#ffd34a' }] : [];
    },
    // The autopilot (you sit in a turret): close to the hull for as long as the scan takes, then the gate
    approach(gate) {
      if (!scanning() || cur.phase !== 'here') return gate;
      half.clampPoint(v.copy(ctx.ship.position).sub(h.center).applyQuaternion(h.invQuat), w); v.sub(w); if (v.lengthSq() < 1) v.set(-1, 0, 0);
      return (cur.spot || (cur.spot = new THREE.Vector3())).copy(w).addScaledVector(v.normalize(), C.scan.range * 0.6).applyQuaternion(h.quat).add(h.center);
    },
    out() { note().escaped = true; },
    fell() {
      const e = ctx.run.mission.encore || (ctx.run.mission.encore = { chapter: chapter(), escaped: false, scanned: false });
      e.fell = true; return { outcome: 'win', names: '', core: true };
    },
    adrift(dt) {
      if (scanning() && ctx.eject.rescuers().length) { adriftT = 0; return false; }   // (a ship of yours can still fetch you: the scan is not lost)
      adriftT += dt; return adriftT >= C.adriftSeconds; },
    view(camera) { if (view && stage.visible) view(camera); },
  };
  ctx.oratorio = api;
  return api;
}
