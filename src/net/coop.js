// ---------------------------------------------------------------------------
// coop.js - two players side by side against the AI: ctx.duel.coop. A mode of the two-player screen; duel.js keeps the line, the beat and the two players' own ships.
//
// The HOST's machine flies every AI ship, friend and enemy. The guest's machine does no AI work: there the same ships (same places in ctx.fighters.all,
// 0 = the other player) have f.remote set and are moved by the host's news, CONFIG.net.aiHz times a second.
//   - Your bolt on an AI ship: your machine sees the hit; the host takes it off that ship and says when it goes down.
//   - An AI bolt on a player: that player's own machine decides (the host sends every bolt the AI fires).
//   - AI against AI: the host decides; on the guest's screen it is a picture.
//   - Shot down: you take over a wingman, with the damage it has. The host picks one for each player (so never the same one for both);
//     none left = you watch. All enemies down = won; nobody of yours left = lost. The host calls it.
//
// Messages (host -> guest unless noted): { k: 'w' where every AI ship is (fast) | 'as' an AI's bolt | 'dead' an AI ship went down | 'ah' guest -> host: my bolt hit AI ship i
//   | 'jump' both ways: I am in wingman i's ship now | 'out' both ways: I have no ship left }
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const HOST = 100, GUEST = 101, NONE = -1;   // the players, where a ship's number (its place in ctx.fighters.all) is wanted
const NOBODY = {};                          // a killer who is not a ship here
const n1 = (v) => Math.round(v * 10), n4 = (v) => Math.round(v * 1e4);

// io = { send, sendFast, now() the host's clock (ms), posAt() when the ships were last moved, matchId(), foe() the other player's ship, follow(f, news, dt), finish(outcome) }
export function createCoop(ctx, io) {
  const N = CONFIG.net;
  let on = false, guest = false, news = new Map(), seq = 0, seen = 0, sendT = 0, judge = 0;
  let pick = { host: NONE, guest: NONE };   // the wingman kept for each player who is down
  const v = new THREE.Vector3(), from = new THREE.Vector3(), dir = new THREE.Vector3(), inherit = new THREE.Vector3();

  const all = () => ctx.fighters.all, ai = () => all().filter((f, i) => i > 0 && f.active);
  const wingmen = () => ai().filter((f) => f.team === ctx.player.team && !f.dead && !f.out);
  const code = (s) => (!s ? NONE : s === ctx.player ? (guest ? GUEST : HOST) : s === io.foe() ? (guest ? HOST : GUEST) : all().indexOf(s));
  const ship = (c) => (c === NONE ? null : c === (guest ? GUEST : HOST) ? ctx.player : c >= HOST ? io.foe() : all()[c] || null);
  const mine = () => (guest ? pick.guest : pick.host), theirs = () => (guest ? pick.host : pick.guest);

  // An AI ship on the guest's machine
  const puppet = (i) => ({
    ai: true,
    hit(damage, point, extra) {
      if (!extra.bolt) return;   // (rocks, bumps, other AI's bolts: the host sees to those)
      const f = all()[i];
      io.send({ k: 'ah', i, d: Math.round(damage * 100) / 100, at: [n1(point.x - f.position.x), n1(point.y - f.position.y), n1(point.z - f.position.z)] });
      f.flash(f.shield <= 0);
    },
    fly(dt) { const n = news.get(i); if (n) io.follow(all()[i], n, dt); },
  });
  function encode(f) {
    const p = f.position, q = f.quaternion, u = ctx.duel.holding ? v.set(0, 0, 0) : f.velocity;   // (nobody moves before the first beat)
    return [all().indexOf(f), n1(p.x), n1(p.y), n1(p.z), n4(q.x), n4(q.y), n4(q.z), n4(q.w), n1(u.x), n1(u.y), n1(u.z), n1(f.shield), n1(f.hull), code(f.target)];
  }
  function read(m) {
    if (m.n <= seen) return;
    seen = m.n; [pick.host, pick.guest] = m.keep;
    for (const a of m.s) {
      const [i, x, y, z, qx, qy, qz, qw, ux, uy, uz, s, h, t] = a;
      news.set(i, { t: m.t, p: [x / 10, y / 10, z / 10], q: [qx / 1e4, qy / 1e4, qz / 1e4, qw / 1e4], v: [ux / 10, uy / 10, uz / 10], s: s / 10, h: h / 10 });
      const f = all()[i]; if (f) f.target = ship(t);
    }
  }
  function leaves(f) { f.vanish(); f.out = true; ctx.ships = ctx.ships.filter((s) => s !== f); }

  // ---- taking over a wingman (match.js asks ctx.teleport when you are down, as in the campaign) ----
  const fleet = ctx.teleport;
  ctx.teleport = {
    active: () => on || fleet.active(),
    canJump: () => (on ? !!ship(mine()) && !ship(mine()).dead : fleet.canJump()),
    jump() {
      if (!on) return fleet.jump();
      const i = mine(), f = ship(i); if (!f || f.dead) return null;
      const tp = { placed: true, ship: f.cls, label: CONFIG.factions.collective.names[f.cls] || CONFIG.classes.list[f.cls].label, hull: f.hull / f.maxHull };
      ctx.ship.position.copy(f.position); ctx.ship.quaternion.copy(f.quaternion);
      leaves(f); ctx.classes.apply(tp.ship);
      if (!guest) pick.host = NONE;
      io.send({ k: 'jump', i, cls: tp.ship });
      return tp;
    },
    arrived(tp) { if (!on) { fleet.arrived(tp); return; } const d = ctx.player.defenses; d.hull = Math.max(1, d.maxHull * tp.hull); },
  };
  // Who keeps which wingman (the host)
  function share() {
    const free = (not) => wingmen().filter((f) => all().indexOf(f) !== not).sort((a, b) => b.hull - a.hull)[0];
    const keep = (now, down, not) => { if (!down) return NONE; const f = ship(now); if (f && !f.dead && now !== NONE) return now; const g = free(not); return g ? all().indexOf(g) : NONE; };
    const foe = io.foe();
    pick.host = keep(pick.host, ctx.player.dead && !ctx.player.out, pick.guest);
    pick.guest = keep(pick.guest, foe.dead && !foe.out, pick.host);
  }

  ctx.entities.on('spectate', () => { if (on) io.send({ k: 'out' }); });
  const down = (e) => { if (on && !guest && e.enemy !== io.foe()) io.send({ k: 'dead', i: all().indexOf(e.enemy), by: code(e.killer) }); };
  ctx.entities.on('enemyDestroyed', down); ctx.entities.on('allyDestroyed', down);

  const api = {
    get on() { return on; },
    code, ship,
    // the pilots of a match: both players, then the AI, in the same order on both machines (s = the host's start message)
    slots(s, me, other, isGuest) {
      const slot = (kind, i, team) => ({ on: true, ship: kind, team, pilot: i % 2 ? 'hunter' : 'ace', lives: 1, remote: isGuest ? puppet(2 + i + (team === 2 ? s.wingmen : 0) - 1) : null });
      const pilots = [{ ...me, team: 1, lives: 1 + s.wingmen }, { ...other, team: 1, lives: 1 + s.wingmen }];
      for (let i = 0; i < s.wingmen; i++) pilots.push(slot(N.coop.wings[i % N.coop.wings.length], i, 1));
      for (let i = 0; i < s.foes; i++) pilots.push(slot(N.coop.foes[i % N.coop.foes.length], i, 2));
      return pilots;
    },
    begin(isGuest) {   // (the ships are on the field)
      on = true; guest = isGuest; news = new Map(); seq = seen = sendT = judge = 0; pick = { host: NONE, guest: NONE };
      if (guest) return;
      for (const f of ai()) {
        const i = all().indexOf(f);
        f.onShot = (o, d, u, dmg, z) => io.send({ k: 'as', i, t: Math.round(io.now()), o: [n1(o.x), n1(o.y), n1(o.z)], d: [n4(d.x), n4(d.y), n4(d.z)], v: [n1(u.x), n1(u.y), n1(u.z)], g: Math.round(dmg * 1000) / 1000, z });
      }
    },
    end() { on = false; for (const f of all()) f.onShot = null; },
    // news the moment it lands
    fast(m) { if (on && guest) read(m); },
    // everything else, on the next frame; false = not one of ours
    handle(m) {
      if (!on) return ['as', 'dead', 'ah', 'jump', 'out'].includes(m.k);
      const f = all()[m.i];
      switch (m.k) {
        case 'as': {
          const late = Math.max(0, (io.now() - m.t) / 1000); if (!f || f.dead || late > CONFIG.enemy.boltLife) return true;
          dir.fromArray(m.d).normalize(); inherit.fromArray(m.v).divideScalar(10);
          from.fromArray(m.o).divideScalar(10).addScaledVector(dir, CONFIG.enemy.boltSpeed * late).addScaledVector(inherit, late);
          f.showBolt(from, dir, inherit, m.z, m.g);
          ctx.entities.emit('enemyFire', { position: f.position, distance: f.position.distanceTo(ctx.ship.position), ally: f.team === ctx.player.team });
          return true;
        }
        case 'ah': if (f && f.active && !f.dead) f.hit(m.d, v.fromArray(m.at).divideScalar(10).add(f.position).clone(), { source: io.foe(), bolt: true }); return true;
        case 'dead': if (f) f.blowUp(ship(m.by) || NOBODY); return true;
        case 'jump': if (f && f.active) leaves(f); if (!guest) pick.guest = NONE; io.foe().useClass(m.cls); return true;
        case 'out': io.foe().out = true; return true;
        default: return false;
      }
    },
    update(dt, over) {
      const p = ctx.player;
      if (!guest) share();
      if (!p.dead) p.lives = 1 + wingmen().filter((f) => all().indexOf(f) !== theirs()).length;   // (what the cockpit shows: the ships you have left)
      if (guest) return;
      sendT -= dt;
      if (sendT <= 0) { sendT = Math.max(sendT + 1 / N.aiHz, 0); io.sendFast({ k: 'w', m: io.matchId(), n: ++seq, t: Math.round(io.posAt() * 10) / 10, keep: [pick.host, pick.guest], s: ai().filter((f) => !f.dead).map(encode) }); }
      const foes = ai().some((f) => f.team !== p.team && !f.out), ours = !p.out || !io.foe().out || wingmen().length > 0;
      if (over || (foes && ours)) { judge = 0; return; }
      judge += dt; if (judge > N.judgeSeconds) io.finish(foes ? 'lose' : 'win');
    },
  };
  return api;
}
