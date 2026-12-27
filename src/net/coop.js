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
// The same in another player's CAMPAIGN (src/net/campaign.js; `owner` below = this is the machine of the player whose campaign it is, always the guest here):
//   the mission and its pilots come from there; the second player takes over fighters only; the owner jumps with the TELEPORTER as ever (run/fleet.js),
//   and into the second player's ship if it is the last one ('yield'). Somebody who watches gets the next wingman who turns up.
//
// Messages (host -> guest unless noted): { k: 'w' where every AI ship is (fast) | 'as' an AI's bolt | 'dead' an AI ship went down | 'ah' guest -> host: my bolt hit AI ship i
//   | 'sh' both ways: a shell or bomb | 'jump' both ways: I am in wingman i's ship now | 'yield' owner -> second player: I took yours | 'out' both ways: I have no ship left }
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { aiTune } from '../run/items.js';

const HOST = 100, GUEST = 101, NONE = -1;   // the players, where a ship's number (its place in ctx.fighters.all) is wanted
const NOBODY = {};                          // a killer who is not a ship here
const n1 = (v) => Math.round(v * 10), n4 = (v) => Math.round(v * 1e4);

// io = { send, sendFast, now() the host's clock (ms), posAt() when the ships were last moved, matchId(), foe() the other player's ship, follow(f, news, dt), finish(outcome) }
export function createCoop(ctx, io) {
  const N = CONFIG.net;
  let on = false, guest = false, camp = false, news = new Map(), seq = 0, seen = 0, sendT = 0, judge = 0;
  let pick = { host: NONE, guest: NONE };   // the wingman kept for each player who is down
  const v = new THREE.Vector3(), from = new THREE.Vector3(), dir = new THREE.Vector3(), inherit = new THREE.Vector3();

  const all = () => ctx.fighters.all, ai = () => all().filter((f, i) => i > 0 && f.active);
  const wingmen = () => ai().filter((f) => f.team === ctx.player.team && !f.dead && !f.out && (!camp || ctx.run.matesCanFly(f.cls)));
  const owner = () => camp && guest;
  const code = (s) => (!s ? NONE : s === ctx.player ? (guest ? GUEST : HOST) : s === io.foe() ? (guest ? HOST : GUEST) : all().indexOf(s));
  const ship = (c) => (c === NONE ? null : c === (guest ? GUEST : HOST) ? ctx.player : c >= HOST ? io.foe() : all()[c] || null);
  const mine = () => (guest ? pick.guest : pick.host), theirs = () => (guest ? pick.host : pick.guest);

  // An AI ship on the guest's machine
  const puppet = (i) => ({
    ai: true,
    hit(damage, point, extra) {
      if (!extra.bolt && extra.source !== ctx.player) return;   // (rocks, bumps, other AI's bolts: the host sees to those)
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
      const f = all()[i]; if (!f) continue;
      f.target = ship(t);
      if (f.active && f.dead && !f.out && m.n > (f.downAt || 0)) { const q = news.get(i).q; from.fromArray(news.get(i).p); f.deployAt(from, dir.set(0, 0, -100).applyQuaternion(f.quaternion.fromArray(q)).add(from)); f.quaternion.fromArray(q); }   // (back on its next life)
    }
  }
  function leaves(f) { f.vanish(); f.out = true; ctx.ships = ctx.ships.filter((s) => s !== f); }

  // ---- taking over a wingman (match.js asks ctx.teleport when you are down, as in the campaign) ----
  const fleet = ctx.teleport;
  ctx.teleport = {
    active: () => (on && !owner()) || fleet.active(),
    canJump: () => (on && !owner() ? !!ship(mine()) && !ship(mine()).dead : fleet.canJump()),
    jump() {
      if (!on) return fleet.jump();
      if (owner()) {
        const tp = fleet.jump(); if (!tp) return null;
        const f = tp.from, own = f === io.foe(), msg = { i: all().indexOf(f), cls: f.cls, faction: f.faction, items: (f.slot && f.slot.items) || null };
        if (own) { f.slipAway(); ctx.ships.push(f); f.downAt = Infinity; } else leaves(f);
        f.runTag = null; io.send({ k: own ? 'yield' : 'jump', ...msg });
        return tp;
      }
      const i = mine(), f = ship(i); if (!f || f.dead) return null;
      const tp = { placed: true, ship: f.cls, label: CONFIG.factions.collective.names[f.cls] || CONFIG.classes.list[f.cls].label, hull: f.hull / f.maxHull };
      ctx.ship.position.copy(f.position); ctx.ship.quaternion.copy(f.quaternion);
      const items = camp ? (f.slot && f.slot.items) || {} : null;
      leaves(f); if (camp) ctx.items.restore();
      ctx.classes.apply(tp.ship, f.faction); if (camp) ctx.items.apply(items);
      if (!guest) pick.host = NONE;
      io.send({ k: 'jump', i, cls: tp.ship, faction: f.faction, items });
      return tp;
    },
    arrived(tp) { if (!on || owner()) { fleet.arrived(tp); return; } const d = ctx.player.defenses; d.hull = Math.max(1, d.maxHull * tp.hull); },
  };
  // The other player goes on in another ship
  function moves(m) {
    const foe = io.foe(), f = all()[m.i];
    if (camp) { foe.tune = aiTune(m.items); foe.faction = m.faction || null; foe.slot = { ...foe.slot, items: m.items }; if (f && f !== foe) { foe.runTag = f.runTag; f.runTag = null; } }
    foe.out = false; foe.useClass(m.cls);
  }
  // Who keeps which wingman (the host)
  function share() {
    const free = (not) => wingmen().filter((f) => all().indexOf(f) !== not).sort((a, b) => b.hull - a.hull)[0];
    const keep = (now, down, not) => { if (!down) return NONE; const f = ship(now); if (f && !f.dead && now !== NONE) return now; const g = free(not); return g ? all().indexOf(g) : NONE; };
    const foe = io.foe();
    if (camp) {   // (the owner comes first, and has only their own ships to jump to; the second player leaves those for last)
      const down = foe.dead && !foe.out, me = ctx.player.dead, now = ship(pick.guest), had = ship(pick.host), own = (f) => (f.runTag || '').startsWith('ship:');
      if (!down) pick.guest = NONE;
      else if (!now || now.dead || now.out) { const f = ai().filter((x) => own(x) && !x.dead && !x.out).sort((a, b) => a.position.distanceTo(foe.position) - b.position.distanceTo(foe.position))[0]; pick.guest = f ? all().indexOf(f) : NONE; }
      if (!me) pick.host = NONE;
      else if (!had || had.dead || had.out || pick.host === pick.guest) { const f = wingmen().filter((x) => all().indexOf(x) !== pick.guest).sort((a, b) => own(a) - own(b) || b.hull - a.hull)[0]; pick.host = f ? all().indexOf(f) : NONE; }
      return;
    }
    pick.host = keep(pick.host, ctx.player.dead && !ctx.player.out, pick.guest);
    pick.guest = keep(pick.guest, foe.dead && !foe.out, pick.host);
  }

  ctx.entities.on('spectate', () => { if (on) io.send({ k: 'out' }); });
  const down = (e) => { if (on && !guest && e.enemy !== io.foe()) io.send({ k: 'dead', i: all().indexOf(e.enemy), by: code(e.killer), l: e.enemy.lives, n: seq }); };
  ctx.entities.on('enemyDestroyed', down); ctx.entities.on('allyDestroyed', down);

  // the host: this AI ship is on the field, tell the guest about every bolt it fires
  function adopt(f) {
    const i = all().indexOf(f);
    f.onShot = (o, d, u, dmg, z) => io.send({ k: 'as', i, t: Math.round(io.now()), o: [n1(o.x), n1(o.y), n1(o.z)], d: [n4(d.x), n4(d.y), n4(d.z)], v: [n1(u.x), n1(u.y), n1(u.z)], g: Math.round(dmg * 1000) / 1000, z });
  }

  const api = {
    get on() { return on; },
    code, ship, puppet,
    get kept() { return on ? ship(pick.host) : null; },   // (the wingman kept for the host's player)
    // the pilots of a match: both players, then the AI, in the same order on both machines (s = the host's start message)
    slots(s, me, other, isGuest) {
      const slot = (kind, i, team) => ({ on: true, ship: kind, team, pilot: i % 2 ? 'hunter' : 'ace', lives: 1, remote: isGuest ? puppet(2 + i + (team === 2 ? s.wingmen : 0) - 1) : null });
      const pilots = [{ ...me, team: 1, lives: 1 + s.wingmen }, { ...other, team: 1, lives: 1 + s.wingmen }];
      for (let i = 0; i < s.wingmen; i++) pilots.push(slot(N.coop.wings[i % N.coop.wings.length], i, 1));
      for (let i = 0; i < s.foes; i++) pilots.push(slot(N.coop.foes[i % N.coop.foes.length], i, 2));
      return pilots;
    },
    begin(isGuest, campaign = false) {   // (the ships are on the field)
      on = true; guest = isGuest; camp = campaign; news = new Map(); seq = seen = sendT = judge = 0; pick = { host: NONE, guest: NONE };
      for (const f of all()) f.downAt = 0;
      ctx.turretGuns.onShell = (kind, o, d, u, dmg, who) => {   // (a shell of ours, or of an AI ship we fly)
        if (who && (guest || who.remote)) return;
        io.send({ k: 'sh', i: who ? all().indexOf(who) : code(ctx.player), kind, t: Math.round(io.now()), o: [n1(o.x), n1(o.y), n1(o.z)], d: [n4(d.x), n4(d.y), n4(d.z)], v: [n1(u.x), n1(u.y), n1(u.z)], g: who ? Math.round(dmg * 1000) / 1000 : 0 });
      };
      if (guest) return;
      for (const f of ai()) adopt(f);
    },
    adopt,
    end() { on = camp = false; ctx.turretGuns.onShell = null; for (const f of all()) f.onShot = null; },
    // news the moment it lands
    fast(m) { if (on && guest) read(m); },
    // everything else, on the next frame; false = not one of ours
    handle(m) {
      if (!on) return ['as', 'sh', 'dead', 'ah', 'jump', 'yield', 'out'].includes(m.k);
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
        case 'sh': {
          const who = ship(m.i), late = Math.max(0, (io.now() - m.t) / 1000), speed = m.kind === 'bomb' ? CONFIG.bomb.speed : CONFIG.turretGuns[m.kind].speed; if (!who || who === ctx.player || late > 1) return true;
          dir.fromArray(m.d).normalize(); inherit.fromArray(m.v).divideScalar(10);
          ctx.turretGuns.show(m.kind, from.fromArray(m.o).divideScalar(10).addScaledVector(dir, speed * late).addScaledVector(inherit, late), dir, inherit, m.g, who);
          return true;
        }
        case 'ah': if (f && f.active && !f.dead) f.hit(m.d, v.fromArray(m.at).divideScalar(10).add(f.position).clone(), { source: io.foe(), bolt: true }); return true;
        case 'dead': if (f) { if (camp) f.lives = m.l + 1; f.downAt = m.n; f.blowUp(ship(m.by) || NOBODY); } return true;
        case 'jump': moves(m); if (f && f.active) leaves(f); if (!guest) pick.guest = NONE; return true;
        case 'yield': moves({ ...m, i: NONE }); io.yielded(); return true;
        case 'out': io.foe().out = true; return true;
        default: return false;
      }
    },
    update(dt, over) {
      const p = ctx.player;
      if (!guest) share();
      if (!guest && camp && !over && p.spectator && ship(pick.host)) ctx.match.rejoin();
      if (!p.dead && !owner()) p.lives = 1 + wingmen().filter((f) => all().indexOf(f) !== theirs()).length;   // (what the cockpit shows: the ships you have left)
      if (guest) return;
      sendT -= dt;
      if (sendT <= 0) { sendT = Math.max(sendT + 1 / N.aiHz, 0); io.sendFast({ k: 'w', m: io.matchId(), n: ++seq, t: Math.round(io.posAt() * 10) / 10, keep: [pick.host, pick.guest], s: ai().filter((f) => !f.dead).map(encode) }); }
      const foes = ai().some((f) => f.team !== p.team && !f.out), ours = camp || !p.out || !io.foe().out || wingmen().length > 0;   // (a campaign is lost when its owner is out: their machine says so)
      if (over || (foes && ours) || (ctx.objective && ctx.objective.judges)) {   // (judges: the mission calls its own end, run/crossfire.js)
        judge = 0; return; }
      judge += dt; if (judge > N.judgeSeconds) io.finish(foes ? 'lose' : 'win');
    },
  };
  return api;
}
