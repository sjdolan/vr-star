// ---------------------------------------------------------------------------
// oratorio.js - how the campaign ends: the Precentor falls at the Core, and the Choir's carrier, the ORATORIO, jumps in behind him.
//
//   calm   a few quiet seconds: it feels like the end
//   jump   the carrier streaks in a few km away
//   here   its hull guns are awake and fighters come out of its bays, again and again. Nothing can hurt it. A wingman (or the Patchbay) tells you
//          to run; a jump gate opens (departure.js), and through it you are out. If there is something to scan, the gate only opens once that is done,
//          and help jumps in first (missions.js scanRelief): Stephen's rule, the scan moves the story on and is not where you should fail.
//
// THE SHOWDOWN (chapter 3): you have built a carrier of your own on the way here (carrierBuild.js). The Oratorio makes its entrance, and then the LOOP STATION jumps in, over 4 km in front of its guns, with help on board.
//   From there it is a carrier battle (world/carrierBattle.js: they close in, and then the big guns fire): match.fightOn() takes back that the mission was decided, so now the run is only won if you destroy the Oratorio, and lost with your carrier.
//   Shot down, you launch again from the Loop Station while it has fighters. Until it is there the normal rules go.
//
// Which chapter it is depends on what you did on earlier runs (career.oratorio: 0 = never met it, 1 = met it, 2 = scanned it):
//   'escape'  the first time: get out
//   'scan'    met it before, and this run is volume `scanVolume` or louder: stay within `scan.range` metres of its hull for `scan.seconds` in all, then get out
//   'showdown'  your own carrier is ready
//   'again'   any other time: get out
// But for the showdown, the run is won from the moment the Precentor is down: shot down, ejected or quit on the way out, you only miss the bonus (and an unfinished scan).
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
//     final        it is the showdown                                 fought     ...and your carrier is there: the gate has no part in it any more
//   What happened is kept in run.mission.encore = { chapter, escaped, scanned, fell, fought, beaten }.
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
import { TRACKS } from '../rhythm/tracks.js';

const SKIP = /[?&]once\b/.test(location.search) && !/[?&]gate\b/.test(location.search);
const Y = new THREE.Vector3(0, 1, 0), NONE = new THREE.Vector3(), AWAY = 1e6;
const SAYS = {
  escape: ['That is a Choir carrier! Our guns won\'t even scratch it. Get out of here!', 'There\'s a ring opening. Fly for it!'],
  scan: ['The Oratorio again. Get in close and scan it. The gate opens when we have the scan!', 'The ring is open. Jump!'],
  showdown: ['The Oratorio again. Stay clear of it, and hold on!', ''],
  again: ['The Oratorio again! We can\'t hurt it like this. Get out!', 'The ring is open. Go!'],
};

const RELIEF = {
  authority: 'You have been a friend to the Authority. Your ship is patched up. We take their fighters, you scan.',
  syndicate: 'The Fat Cat looks after his friends. Your ship is patched up. We take the fighters, you scan.',
  collective: 'The Patch never leaves you alone out here. Your ship is patched up. We take their fighters, you scan!',
};

// The showdown on the radio. here = your carrier is in, with whoever came along; the rest: what carrierBattle.js calls back
const CALLS = {
  here: { authority: 'The Loop Station is here! The Authority flies with us today.', syndicate: 'The Loop Station is here! The Fat Cat sent some friends too.', collective: 'The Loop Station is here, and so is The Patch!' },
  closing: 'We\'re getting into range for the big guns. Keep their fighters busy until then!',
  phase2: 'In range! Big guns, fire! Stay out of their way, pilot.',
  phase3: 'Their shield is down. Three domes, just like your scan said. Break them!',
  phase4: 'The tunnel is open! Fly in and hit the reactor.',
  defend: 'They broke our domes. Keep them out of our tunnel!',
  sunk: 'The Oratorio is coming apart! We did it!',
  blown: 'That\'s the reactor! The Oratorio is coming apart!',
};

export function createOratorio(ctx, { scene }) {
  const C = CONFIG.run.oratorio, S = C.showdown;
  const stage = new THREE.Group(); stage.name = 'oratorio'; stage.visible = false; scene.add(stage);
  const v = new THREE.Vector3(), w = new THREE.Vector3(), glow = new THREE.Color(0xffd890);
  let h = null, solid = null, view = null, half = null, cur = null, adriftT = 0;
  let loop = null, both = null;   // your own carrier, and the two of them as ctx.carriers (the showdown)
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
    const mine = run.carrier(); if (mine && mine.whole) return 'showdown';
    return !run.career.oratorio ? 'escape' : run.career.oratorio === 1 && run.volume >= C.scanVolume ? 'scan' : 'again';
  }

  // ---------------- built while the mission loads, and kept out of sight ----------------
  function* steps() {
    clear(); if (!chapter()) return;
    const V = CONFIG.world.visitor, duel = chapter() === 'showdown';
    h = yield* hull('choir', 1, (V && V.yawDeg[0]) || 0, AWAY); half = h.extent;
    if (duel) { loop = yield* hull('collective', 0, ((V && V.yawDeg[0]) || 0) + 180, -AWAY); loop.mesh.visible = false; }   // (its guns face the other one's)
    solid = duel ? boxSolid([loop, h], 1e7) : h.solid; if (duel) solid.dynamic = true;
    view = ctx.multiview ? null : carrierDepth(stage, duel ? [loop, h] : [h]); yield;
    if (duel) {
      both = { list: [loop, h], solid, view() {}, key: '', moveTo(k) {   // (0 = where they jumped in, 1 = side by side)
        if (!cur || !cur.loopTo) return;
        const way = v.copy(cur.loopTo).sub(cur.to).normalize().multiplyScalar((S.from - S.apart) / 2 * k);
        h.center.copy(cur.to).add(way); loop.center.copy(cur.loopTo).sub(way); for (const c of both.list) c.mesh.position.copy(c.center);
      } };
      const mine = ctx.run.carrier(), n = mine.stock + mine.guests.reduce((a, e) => a + e.n, 0), r = mine.refill;
      ctx.battle.stage(both.list, { top: 'SHOWDOWN', tempo: tempo(), seconds: S.closing, range: (S.from - S.range) / (S.from - S.apart), on: call, forces: [{ stocks: [n, Math.ceil(n * 2 / 3), Math.ceil(n / 3)], refills: [r, r * 1.5, r * 2], dome: mine.dome }, { stocks: S.stocks, refills: S.refills, color: 0xffc84a }] }); yield;
      if (ctx.rhythm && ctx.rhythm.enabled) for (const [i, bpm] of CONFIG.carrierBattle.songs.slice(1)) yield* ctx.rhythm.prepareSteps(i, bpm / TRACKS[i].bpm * tempo(), true);
    } else { parts().sealed = true; parts().start([{ h, team: 'team2', color: 0xffc84a }]); yield; }
    if (ctx.rhythm && ctx.rhythm.enabled) yield* ctx.rhythm.prepareSteps(C.track, tempo(), true);
  }
  function* hull(faction, team, yawDeg, away) {
    const { root, near, parts: boxes, bays, guns, domes, tunnel } = yield* carrierModel(faction, CONFIG.lobby.teamColors[team]); yield;
    const shape = hulkShape({ parts: boxes }, 1), quat = new THREE.Quaternion().setFromAxisAngle(Y, yawDeg * Math.PI / 180);
    const c = { center: new THREE.Vector3(0, away, 0), quat, invQuat: quat.clone().invert(), parts: shape.parts, boundR: shape.boundR, samples: shape.samples, mesh: root, faction, bays, guns, domes, tunnel, near };
    root.position.copy(c.center); root.quaternion.copy(quat); foldable(c); stage.add(root); yield;
    c.extent = new THREE.Box3(); for (const o of root.children) { o.geometry.computeBoundingBox(); c.extent.union(o.geometry.boundingBox); }   // (in its own x, y, z; `box` is another one, enemies/lanes.js)
    c.solid = boxSolid([c], 1e7); return c;
  }
  const tempo = () => (ctx.run && ctx.run.rules && ctx.run.rules.tempo) || 1;
  function clear() {
    cur = null; adriftT = 0; stage.visible = false;
    if (!h) return;
    const i = ctx.solids.providers.indexOf(solid); if (i >= 0) ctx.solids.providers.splice(i, 1);
    parts().stop(); parts().sealed = false; if (ctx.carriers === both) ctx.carriers = null;
    const all = []; stage.traverse((o) => { if (o.geometry) all.push(o); });
    for (const o of all) { o.geometry.dispose(); if (!o.userData.inkOutline) o.material.dispose(); o.removeFromParent(); }   // (off their parents, so that the ink look forgets them)
    stage.clear(); h = solid = view = half = loop = both = null;
  }
  ctx.entities.on('menuOpen', clear);

  // ---------------- where it comes in ----------------
  // How far a spot is from the hull (its box), if the carrier lay at `at`
  const gap = (pos, at, c = h) => c.extent.distanceToPoint(w.copy(pos).sub(at).applyQuaternion(c.invQuat));
  const beside = (at, out) => out.set(S.from, 0, 0).applyQuaternion(h.quat).add(at);   // (where your own carrier goes: in front of its guns)
  function choose() {
    const V = CONFIG.world.visitor, P = ctx.ship.position, nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ctx.ship.quaternion), at = new THREE.Vector3(), best = new THREE.Vector3(), hole = new THREE.Vector3(), star = ctx.spawns.toStar(P, hole) && hole, side = new THREE.Vector3(); let least = Infinity;
    const low = ctx.planet ? ctx.planet.entryAlt : -Infinity;
    if (V) {
      const F = CONFIG.world.asteroidFieldSize, [x, y, z] = V.at[0], n = [x, y, z].map((c, i) => Math.round((P.getComponent(i) - c) / F));
      for (const shift of V.at.map((a) => a[0] - x)) for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) for (let k = -2; k <= 2; k++) {
        at.set(x + shift + (n[0] + i) * F, y + (n[1] + j) * F, z + (n[2] + k) * F);
        if (ctx.planet && ctx.planet.altitude(v.copy(at).addScaledVector(Y, half.min.y)) < low) continue;
        const d = gap(P, at); if (d < C.leastAt || (loop && gap(P, beside(at, side), loop) < S.least * 1.6)) continue;
        const cost = v.copy(at).sub(P).angleTo(nose) * 57.3 + (star ? v.setY(0).angleTo(star) * 57.3 * C.starSide : 0) + Math.max(0, Math.abs(d - C.arriveAt) - 300) * C.perKm / 1000 + (loop ? Math.max(0, gap(P, beside(at, side), loop) - 1000) * S.perKm / 1000 : 0);
        if (cost < least) { least = cost; best.copy(at); }
      }
    }
    if (least === Infinity) best.copy(P).addScaledVector(nose.setY(Math.max(0, nose.y)).normalize(), C.arriveAt + half.max.z);
    return best;
  }

  // ---------------- who tells you ----------------
  function tell(text) {
    const mate = ctx.ships.filter((s) => s !== ctx.player && s.team === ctx.player.team && s.active && !s.held && !s.dead && !s.out && !s.mount && !(s.jumping > 0)).sort((a, b) => a.position.distanceTo(ctx.ship.position) - b.position.distanceTo(ctx.ship.position))[0];
    ctx.entities.emit('radio', { speaker: mate ? callSign(mate) : 'PATCHBAY', text, color: '#7dff9a', voice: mate ? 'wing' : 'patchbay', seconds: C.saySeconds });
  }
  const note = () => ctx.run.mission.encore;

  // ---------------- every frame ----------------
  function update(dt) {
    if (!cur || !h || !ctx.game || ctx.game.state !== 'playing') return;
    cur.t += dt;
    if (cur.phase === 'battle') { if (cur.word && ctx.battle.phase === 1 && (cur.wordIn -= dt) <= 0) { cur.word = null; radio(CALLS.closing); } reserves(dt); return; }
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
    if (loop) yours(dt);
    if (cur.phase === 'battle') return;   // (carrierBattle.js has taken over)
    const c = ctx.rhythm && ctx.rhythm.enabled && ctx.rhythm.started ? ctx.rhythm.clock() : null;
    parts().update(dt, c && c.started ? (c.m - c.t0) / c.spb : ctx.elapsed / 0.7, null);
  }
  function arrived() {
    cur.phase = 'here'; cur.t = 0; cur.nextWing = C.launch.first; h.mesh.scale.set(1, 1, 1);
    ctx.solids.providers.push(solid); parts().awake = !loop;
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
      if (n > 0) launchWing(n);
    }
    if (cur.chapter === 'scan' && !cur.relief && cur.t >= C.scan.help.at) { cur.relief = true; relief(); }
    if (cur.word && cur.t >= C.warnAt + C.saySeconds + 0.3) { const e = cur.word; cur.word = null; if (scanning()) ctx.entities.emit('radio', e); }   // (the warning first: it says what to do)
    if (!loop && !cur.open && cur.t >= C.gateAfter && cur.t >= cur.scannedAt + C.scan.gateAfter) cur.open = cur.t;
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
    patchUp();   // (and they patch you up)
    if (ctx.rhythm && ctx.rhythm.say) ctx.rhythm.say('HELP IS HERE', '#7dff9a', R.faction ? `${CONFIG.factions[R.faction].short} ships with you   shields full, hull patched` : 'The Patch is with you   shields full, hull patched');
    cur.word = { speaker: R.faction ? `${CONFIG.factions[R.faction].short} RELIEF` : 'PATCHBAY', text: RELIEF[R.faction || 'collective'], color: '#7dff9a', voice: R.faction ? 'wing' : 'patchbay', seconds: C.saySeconds + 1 };
  }
  // ---------------- the showdown: your own carrier ----------------
  function yours(dt) {
    if (cur.phase !== 'here' || ctx.match.over) return;
    const P = ctx.ship.position;
    if (!cur.loopTo) {
      if (cur.t < S.at) return;
      const to = beside(h.center, new THREE.Vector3());
      if (gap(P, to, loop) < S.least && cur.t < S.at + 8) { if (!cur.room) { cur.room = true; if (ctx.objective) ctx.objective.say('MAKE ROOM BEHIND YOU', '#7dff9a', 4); } return; }   // (you are in the way: wait a little)
      cur.loopTo = to; cur.loopT = 0; loop.mesh.visible = true; ctx.entities.emit('bossJump', { boss: true, position: to });
    }
    cur.loopT += dt;
    const k = Math.max(0, 1 - cur.loopT / C.jumpTime);
    if (!cur.landed) {
      loop.mesh.scale.set(1 - 0.6 * k, 1 - 0.6 * k, 1 + 6 * k * k); loop.center.copy(cur.loopTo).addScaledVector(v.set(0, 0, 1).applyQuaternion(loop.quat), C.jumpFrom * k * k); loop.mesh.position.copy(loop.center);
      if (k > 0) return;
      cur.landed = true; loop.mesh.scale.set(1, 1, 1); makeRoom();
      ctx.beams.flash(loop.center, NONE, OURS, 1500, 0.8, 1.5); ctx.beams.ring(loop.center, NONE, OURS, 1600, 1.4, 1.5); ctx.entities.emit('bossSlam', { step: 2 });
      if (ctx.rhythm && ctx.rhythm.say) ctx.rhythm.say('THE LOOP STATION', '#35e0ff', 'your own carrier is here');
    }
    const since = cur.loopT - C.jumpTime;
    if (!cur.horn2 && since >= C.hornAt) { cur.horn2 = true; ctx.entities.emit('foghorn', { position: loop.center, ours: true }); }
    if (!cur.relief && since >= 1.5) { cur.relief = true; crew(); }
    if (!cur.cheer && since >= 3.2) { cur.cheer = true; const R = ctx.run.mission.spec.relief; radio(CALLS.here[(R && R.faction) || 'collective']); }
    if (since >= S.join) join();
  }
  const OURS = new THREE.Color(0x66e0ff);
  const radio = (text) => ctx.entities.emit('radio', { speaker: 'PATCHBAY', text, color: '#7dff9a', voice: 'patchbay', seconds: C.saySeconds + 1 });
  function call(key) {
    if (['blown', 'sunk', 'lost'].includes(key)) note().beaten = key !== 'lost';
    if (CALLS[key]) radio(CALLS[key]);
  }
  // Nobody may be inside it when it lands: out through the nearest side
  function makeRoom() {
    for (const s of ctx.ships) {
      if (s.dead || s.out || s.held) continue;
      const pos = s === ctx.player ? ctx.ship.position : s.position; w.copy(pos).sub(loop.center).applyQuaternion(loop.invQuat); const b = loop.extent; if (!b.containsPoint(w)) continue;
      w.y = w.y > (b.min.y + b.max.y) / 2 ? b.max.y + 80 : b.min.y - 80; pos.copy(w).applyQuaternion(loop.quat).add(loop.center);
    }
  }
  const sideCount = (mine) => ctx.ships.filter((s) => !s.out && !s.held && (s.team === ctx.player.team) === mine).length;
  // Your side is brought up to strength, out of the Loop Station, and patched up
  function crew() {
    const out = v.set(1, 0, 0).applyQuaternion(loop.quat).clone(), along = new THREE.Vector3(0, 0, 1).applyQuaternion(loop.quat), R = ctx.run.mission.spec.relief;
    if (R) ctx.objective.relief((i, to) => to.copy(loop.center).addScaledVector(out, 480).addScaledVector(along, (i - 2) * 150).addScaledVector(Y, 120 + 60 * (i % 2)), Math.max(0, Math.min(R.ships, S.side - sideCount(true))));
    patchUp();
  }
  function patchUp() { for (const s of ctx.ships) if (s.team === ctx.player.team && !s.out && !s.dead && !s.held && s.defenses) { const d = s.defenses; d.shield = d.maxShield; d.hull = Math.max(d.hull, d.maxHull * C.scan.help.repair); } }
  function launchWing(n) { return ctx.objective.sendOut(h.bays.filter((y) => !y.dead).map((y) => ({ pos: v.set(y.s * (y.x + C.launch.off), y.y, y.z).applyQuaternion(h.quat).add(h.center).clone(), dir: w.set(y.s, 0, 0).applyQuaternion(h.quat).clone() })), n); }
  function join() {
    const P = ctx.player;
    cur.phase = 'battle'; cur.more = 1; cur.word = 'closing'; cur.wordIn = 3.2; note().fought = true; ctx.departure.close(); ctx.match.fightOn(); ctx.carriers = both;
    for (const f of ctx.fighters.all) if (f.active) { f.guard = f.focus = f.goto = null; f.gotoMul = 0; f.leaving = false; f.noRecall = true; }
    ctx.battle.join();
    P.lives = ctx.battle.sides[0].stock + 1;
    if (P.adrift && ctx.eject) ctx.eject.forfeit();   // (you were out in your ejector seat: your carrier has a new ship for you)
  }
  // The Oratorio keeps its fighters up to strength: those that were gone before the battle began come out of its stock
  function reserves(dt) {
    if (!ctx.battle.active || ctx.match.over || (cur.more -= dt) > 0) return;
    cur.more = 4; const s = ctx.battle.sides[1], n = Math.min(C.launch.atOnce, s.stock, C.launch.most - sideCount(false)); if (n > 0) s.stock -= launchWing(n);
  }
  const scanning = () => !!cur && cur.chapter === 'scan' && cur.scan < C.scan.seconds;
  const m = (d) => `${Math.round(d / 20) * 20} m`;

  const api = {
    update, steps, chapter, chapterFor, choose,
    due: () => !!h && !!chapter() && !api.fought,
    get final() { return !!loop; },
    get fought() { return !!loop && !!cur && cur.phase === 'battle'; },
    get loop() { return loop; },
    get on() { return !!cur && cur.phase !== 'battle'; },
    get here() { return !!cur && cur.phase === 'here'; },
    get gateDue() { return !!cur && cur.phase === 'here' && cur.open > 0; },
    get hunters() { return cur && cur.t > C.scan.huntAfter ? C.scan.hunters : 0; },   // how many of them go for you while you scan
    get hold() { return scanning(); },
    get state() { return cur; }, get hull() { return h; },   // (for the tests)
    begin() { cur = { chapter: chapter(), phase: 'calm', t: 0, said: 0, scan: 0, gap: Infinity, near: false, marks: 0, relief: false, word: null, horn: false, scannedAt: chapter() === 'scan' ? Infinity : -Infinity, open: 0 }; ctx.run.mission.encore = { chapter: cur.chapter, escaped: false, scanned: false, fell: false }; },
    lines(gate) {
      if (cur.phase !== 'here') return ['PRECENTOR DOWN', ['THE CORE IS OPEN', ''], ''];
      const way = gate ? `GATE ${m(ctx.ship.position.distanceTo(gate))}` : 'GATE OPENING';
      if (loop) return ['THE ORATORIO', [cur.landed ? 'THE LOOP STATION IS HERE' : 'HOLD ON', ''], cur.landed ? 'get ready' : 'your guns cannot hurt it'];
      if (!scanning()) return ['THE ORATORIO', ['GET OUT', way], cur.chapter === 'scan' ? 'scan complete' : 'your guns cannot hurt it'];
      return ['SCAN THE ORATORIO', [`SCAN ${Math.floor(cur.scan)} / ${C.scan.seconds} s`, cur.near ? 'IN RANGE' : `${m(cur.gap)} AWAY`], cur.near ? 'then the gate opens' : `get within ${C.scan.range} m`];
    },
    aims() {
      if (!cur || cur.phase !== 'here') return [];
      if (cur.marks > 0) return h.domes.map((d) => ({ pos: v.set(d.x, d.y + d.up * d.r * 0.75, d.z).applyQuaternion(h.quat).add(h.center).clone(), label: 'WEAK POINT', color: '#ff5cf0' }));
      if (loop && cur.landed) return [{ pos: loop.center, label: 'LOOP STATION', color: '#66e0ff' }];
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
      if (loop) return false;   // (your carrier is coming)
      if (scanning() && ctx.eject.rescuers().length) { adriftT = 0; return false; }   // (a ship of yours can still fetch you: the scan is not lost)
      adriftT += dt; return adriftT >= C.adriftSeconds; },
    view(camera) { if (view && stage.visible) view(camera); },
  };
  ctx.oratorio = api;
  return api;
}
