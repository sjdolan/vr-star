// ---------------------------------------------------------------------------
// crossfire.js - CROSSFIRE: you fly into the middle of a battle between the Authority and the Syndicate, and decide who wins it.
//
//   Both fleets are equally strong (CONFIG.run.missions.crossfire.foes, `side` 1 and 2), so without you it can go either way.
//   You start neutral: nobody aims at you (ctx.player.unseen; a stray bolt can still hit you), and both leaders ask for your help. Hit the ships
//   of one side twice and you have joined the other (one stray hit is forgiven, and forgotten after a while).
//   The side you turned on then calls in more fighters (hold 'x1' / 'x2'), so that your flying decides it and not the numbers.
//   Each side also has a reserve (hold 'r1' / 'r2'): one comes in for every ship it loses.
//   The end: one side is gone. Yours won = pay by your share of the damage (more if you joined the side that was losing); yours lost, or you
//   never chose = no upgrade, and the campaign goes on. Standing with both changes (run.js reads ctx.match.result.sided).
//   Two players (src/net/campaign.js): always on the same side. The hits of both count together, and one more fighter comes in against you.
//   The machine with the AI decides everything here and tells the other one: { k: 'cross', a: 'hit' (the other way round) | 'join' | 'in' a ship arrives }.
// objectives.js starts it, calls update() every frame, and draws the arrows from aims().
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const SIDES = [1, 2];
const TALK = {
  authority: {
    speaker: 'AUTHORITY COMMAND', voice: 'maestro', color: '#ffb02a',
    ask: 'Unknown pilot: these smugglers are breaking the law. Help us end this, on time.',
    thanks: 'Noted, pilot. You are under Authority command. Keep the tempo.', wrong: 'You fire on the Authority? Then you go down with them.',
    won: 'Order is restored. The Authority remembers who kept time.', lost: 'We are beaten. All units, withdraw.', left: 'You did nothing, pilot. That is noted too.',
  },
  syndicate: {
    speaker: 'SYNDICATE BOSS', voice: 'cat', color: '#9dff3a',
    ask: 'Hey, kid! Swat these clock-watchers for us and there is money in it.',
    thanks: 'Ha! I knew you had rhythm, kid. Go get them!', wrong: 'Bad choice, kid. Boys, we have one more to swat.',
    won: 'Beautiful! The Fat Cat will hear about you, kid.', lost: 'That is it, we are done. Scatter!', left: 'Thanks for nothing, kid.',
  },
};

// H = helpers of objectives.js
export function createCrossfire(ctx, H) {
  const mid = new THREE.Vector3(), v = new THREE.Vector3();
  let cur = null, s = null;
  const teamOf = (n) => 'team' + n, other = (n) => 3 - n;
  const F = (n) => CONFIG.factions[s.sides[n - 1]], talk = (n) => TALK[s.sides[n - 1]];
  const human = (f) => !!f.remote && !f.remote.ai, mate = () => ctx.fighters.all.find((f) => f.active && human(f)) || null;   // (the other player's ship)
  const two = () => !!(ctx.duel && ctx.duel.on), follows = () => two() && ctx.duel.guest;   // follows = the other machine decides
  const tell = (m) => { if (two()) ctx.duel.tell({ k: 'cross', ...m }); };
  const ships = (n) => ctx.fighters.all.filter((f) => f.active && f.team === teamOf(n) && !human(f));
  const up = (n) => ships(n).filter((f) => !f.out && !(f.dead && !f.lives));
  const waiting = (n) => ctx.fighters.all.filter((f) => f.held && (f.held.group === 'r' + n || (cur.side === other(n) && f.held.group === 'x' + n)));
  const left = (n) => up(n).length + waiting(n).length;
  // What a side still has in shields and hull, its reserve included
  const strength = (n) => up(n).reduce((a, f) => a + f.shield + f.hull, 0) + waiting(n).length * (CONFIG.defenses.maxShield + CONFIG.defenses.maxHull);
  const radio = (n, line) => { const t = talk(n); ctx.entities.emit('radio', { speaker: t.speaker, text: t[line], color: t.color, voice: t.voice, seconds: 5.5 }); };

  // Everybody's bracket and bolts: each side its own colour while you are neutral, then green for friends and red for foes
  function paint(n) { for (const f of ships(n)) f.setSide(cur.side ? cur.side === n : null, F(n).badge); }

  function call(group, n) {
    const f = ctx.fighters.all.find((x) => x.held && x.held.group === group);
    if (!f) return;
    cur.arrive = { dir: cur.home[n], mid: centre() };
    H.releaseGroup(group, 'home', '', 1, [f]);
    paint(n);
    if (two()) { ctx.duel.coop.adopt(f); tell({ a: 'in', i: ctx.fighters.all.indexOf(f), n, p: f.position.toArray().map(Math.round) }); }
  }
  // (the machine that follows: that ship is here now)
  function arrived({ i, n, p }) {
    const f = ctx.fighters.all[i], h = f && f.held; if (!h) return;
    f.held = null; f.configure(h.slot); f.startLives = f.lives = h.lives || 1; f.out = false; f.downAt = 0;
    if (!ctx.ships.includes(f)) ctx.ships.push(f);
    f.deployAt(new THREE.Vector3().fromArray(p), centre()); paint(n);
  }
  function centre() {   // the middle of the fight
    const all = [...up(1), ...up(2)];
    if (!all.length) return cur.mid;
    mid.set(0, 0, 0); for (const f of all) mid.addScaledVector(f.position, 1 / all.length);
    return cur.mid.copy(mid);
  }

  function join(n, behind = strength(n) < strength(other(n)) * s.behindAt) {
    const foe = other(n), pal = mate();
    cur.side = n; cur.behind = behind;
    if (!follows()) tell({ a: 'join', n, behind });
    cur.before = damage();   // (what you did before you chose does not count)
    ctx.player.team = teamOf(n); ctx.player.unseen = false; if (pal) { pal.team = teamOf(n); pal.unseen = false; }
    for (const f of ctx.fighters.all) if (f.held && f.held.group === 'x' + n) f.held = null;
    paint(n); paint(foe);
    H.say(`YOU JOINED THE ${F(n).short}`, '#7dff9a', 4);
    radio(n, 'thanks');
    cur.later.push({ at: cur.t + 6.5, run: () => radio(foe, 'wrong') }, { at: cur.t + s.extraAfter, run: () => { H.say(`${F(foe).short} CALLS FOR HELP`, '#ff5a4a', 3.5); cur.extra = true; } });
  }
  // Your share (both of yours, if you are two) of all the damage done to a side's ships by the other side and you
  function damage() {
    let you = 0, all = 0;
    if (cur.side) for (const f of ships(other(cur.side))) if (f.dmgBy) for (const [who, x] of f.dmgBy) { if (!who) continue; all += x; if (who === ctx.player || human(who)) you += x; }
    return { you, all };
  }
  function pay() {
    const d = damage(), all = d.all - cur.before.all, part = all > 0 ? Math.max(0, d.you - cur.before.you) / all : 0;
    const credits = Math.round(s.pay * (s.basePay + (1 - s.basePay) * Math.min(1, part / s.fullShare[two() ? 1 : 0])) * (cur.behind ? s.behindPay : 1));
    return { pay: credits, detail: `Pay ${credits}: ${two() ? 'the two of you' : 'you'} did ${Math.round(100 * part)}% of the damage${cur.behind ? ', and you joined the losing side' : ''}` };
  }
  function done(outcome, why = '') {
    const more = { why, ...(outcome === 'win' ? pay() : {}), sided: cur.side ? { faction: s.sides[cur.side - 1], other: s.sides[other(cur.side) - 1] } : null };
    if (two()) { cur.over = true; ctx.duel.conclude(outcome, more); return; }   // (the owner's machine pays: net/duel.js finish)
    if (more.pay) H.award(more.pay, 'crossfire');
    H.finish(outcome, why, more.detail || '');
    if (ctx.match.result) ctx.match.result.sided = more.sided;
  }

  // A hit of yours. The bolts of one trigger pull count as one.
  ctx.entities.on('hit', ({ target }) => {
    if (!cur || cur.over || cur.side || !target || !target.team) return;
    const n = SIDES.find((k) => target.team === teamOf(k)); if (n) { if (follows()) tell({ a: 'hit', n }); count(n); }
  });
  function count(n) {
    if (cur.t - cur.lastHit[n] < s.sameShot) return;
    cur.hits[n] = cur.t - cur.lastHit[n] > s.forget ? 1 : cur.hits[n] + 1; cur.lastHit[n] = cur.t;
    if (cur.hits[n] >= s.hitsToJoin) { if (!follows()) join(other(n)); }
    else H.say(`YOU HIT THE ${F(n).short}`, '#ffd34a', 3);
  }

  return {
    receive(m) {   // (from the other player's machine)
      if (!cur || cur.over) return;
      if (m.a === 'join') { if (!cur.side) join(m.n, m.behind); } else if (m.a === 'in') arrived(m); else if (m.a === 'hit' && !cur.side) count(m.n);
    },
    start(state, script) {
      cur = state; s = script;
      Object.assign(cur, { side: 0, sent: [0, 0, 0], hits: [0, 0, 0], lastHit: [0, -Infinity, -Infinity], later: [], behind: false, mid: new THREE.Vector3(), home: [] });
      ctx.player.unseen = true; ctx.crowd = s.mostOnYou;
      centre();
      for (const n of SIDES) {
        const list = ships(n), h = cur.home[n] = new THREE.Vector3();
        for (const f of list) h.addScaledVector(v.copy(f.position).sub(cur.mid), 1 / Math.max(1, list.length));
        if (h.lengthSq() < 1) h.set(n === 1 ? 1 : -1, 0, 0); h.normalize();
        paint(n);
      }
      cur.later.push({ at: s.callAt[0], run: () => { if (!cur.side) radio(1, 'ask'); } }, { at: s.callAt[1], run: () => { if (!cur.side) radio(2, 'ask'); } });
      H.say('PICK A SIDE', '#ffd34a', 5);
    },
    update() {
      const side = cur.side;
      for (const x of cur.later.filter((e) => cur.t >= e.at)) { cur.later.splice(cur.later.indexOf(x), 1); x.run(); }
      for (const f of ctx.fighters.all) if (f.active && !f.noRecall) f.noRecall = true;   // the battle is where it is: nobody is brought to you
      if (!cur.side) { ctx.player.unseen = true; const pal = mate(); if (pal) pal.unseen = true; }
      if (!follows()) for (const n of SIDES) if (ships(n).filter((f) => f.out).length > cur.sent[n]) { cur.sent[n]++; call('r' + n, n); }
      if (!follows() && side && cur.extra && ctx.ships.filter((x) => !x.out).length < CONFIG.run.maxShips + (two() ? s.roomForTwo : 0)) call('x' + other(side), other(side));   // (one a frame, while there is room in the sky)
      const L = [0, left(1), left(2)];
      if (!follows()) {
        if (side && !L[other(side)]) { radio(side, 'won'); H.say(`THE ${F(side).short} WINS`, '#5dff8a', 4); return done('win'); }
        if (side && !L[side] && L[other(side)] > s.aloneAgainst) { radio(side, 'lost'); H.say(`THE ${F(side).short} IS BEATEN`, '#ff9a3a', 4); return done('fail', `The ${F(side).short} fleet is gone`); }
        if (!side && (!L[1] || !L[2])) { const w = L[1] ? 1 : 2; radio(w, 'left'); return done('fail', 'You stayed out of it'); }
      }
      const line = (n) => `${F(n).short} ${L[n]}`;
      if (side) H.drawPanel('CROSSFIRE', [`${line(side)}  (YOU)`, line(other(side))], cur.behind ? 'losing side: better pay' : '');
      else H.drawPanel('CROSSFIRE', [line(1), line(2)], cur.hits.some((h, n) => h && cur.t - cur.lastHit[n] < s.forget) ? 'hit again to join in' : 'shoot to pick a side');
    },
    // Neutral: where each side's gunboat is. Then: the enemy's.
    aims() {
      const boat = (n) => up(n).find((f) => (CONFIG.classes.list[f.cls] || {}).capital && !f.dead);
      const arrow = (n, label, color) => { const f = boat(n) || (cur.side ? null : up(n)[0]); return f ? [{ pos: f.position, label, color, ship: f }] : []; };
      return cur.side ? arrow(other(cur.side), 'GUNBOAT', '#ff8a5a') : SIDES.flatMap((n) => arrow(n, F(n).short, talk(n).color));
    },
    end() { if (cur) { ctx.crowd = 0; ctx.player.unseen = false; for (const f of ctx.fighters.all) f.unseen = false; } cur = null; },
  };
}
