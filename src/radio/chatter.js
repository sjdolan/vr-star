// ---------------------------------------------------------------------------
// chatter.js - your WINGMEN on the radio: short messages in a fight (every AI pilot on your team, in the campaign and in skirmish).
// Most are useful (somebody is behind you, a wingman is in trouble, one enemy left), some are only good company.
// They share the display and the voices with the enemy aces (event 'radio': ship/hud.js, radio.js) and always give way to them.
// The one they never leave out: enemies arriving (event 'foesArrive'), how many and from where.
// How often: CONFIG.radio.chatter.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const LINES = {
  hello: ['On your wing.', 'Right beside you.', 'Ready when the beat is.'],
  kill: ['Got one!', 'Scratch one.', 'That one is off the beat.'],
  praise: ['Good shot!', 'Right on the beat!', 'Nice one!'],
  tail: ['Behind you!', 'Watch your six!', 'One on your tail!'],
  you: ['You are smoking. Fall back!', 'Your hull is bad. Get clear!'],
  hurt: ['I am hit. Pulling back.', 'Taking a beating here!'],
  down: ['I am hit! Punching out!', 'That is me done. Finish it!'],
  last: ['One left.', 'Last one. Make it count.'],
};
const ARRIVE = ['Heads up! # @!', 'Contacts! # @!', 'Here they come! # @!'];
const NUMBERS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
const URGENT = ['tail', 'you', 'down'];

export const callSign = (s) => s.name.replace(/^[A-Z]{1,2}\d /, '').replace(/^YOUR ([A-Z]{1,2}\d )?/, '');

export function createChatter(ctx) {
  const C = CONFIG.radio.chatter, v = new THREE.Vector3(), said = {};
  let coming = null, quiet = 0, clock = 0, hello = 0, most = 0, waits = {}, hurt = new Set(), mine = false;

  // who can speak: a pilot of yours who is flying (not a freighter, and not part of a station)
  const canTalk = (s) => s && s !== ctx.player && s.team === ctx.player.team && s.active && !s.held && !(s.remote && !s.remote.ai) && !s.route && !s.mount && s.cls !== 'freighter';
  const mates = () => ctx.ships.filter((s) => canTalk(s) && !s.dead && !s.out);
  const playing = () => C.on && ctx.game && ctx.game.state === 'playing' && ctx.match && ctx.match.active && !ctx.match.over && !ctx.player.dead && !(ctx.bossHail && ctx.bossHail.active);

  function say(kind, who) {
    if (!playing() || !who || quiet > (URGENT.includes(kind) ? C.gap - C.urgentGap : 0)) return false;
    const list = LINES[kind]; said[kind] = ((said[kind] === undefined ? Math.floor(Math.random() * list.length) : said[kind]) + 1) % list.length;   // (in turn: never the same one twice running)
    mine = true; ctx.entities.emit('radio', { speaker: callSign(who), text: list[said[kind]], color: '#7dff9a', voice: 'wing', seconds: C.seconds }); mine = false;
    quiet = C.gap; return true;
  }
  // Where a group is, as seen from your seat: one word for the lot, or 'all around us' when they come from everywhere.
  function whereFrom(foes) {
    const q = ctx.ship.getWorldQuaternion(new THREE.Quaternion()).invert(), sum = new THREE.Vector3();
    for (const f of foes) sum.add(v.copy(f.position).sub(ctx.ship.position).normalize());
    sum.multiplyScalar(1 / foes.length).applyQuaternion(q);
    if (sum.length() < 0.6) return 'all around us';
    const { x, y, z } = sum.normalize();
    if (z < -0.8) return 'dead ahead';
    if (z > 0.75) return 'behind us';
    return Math.abs(x) >= Math.abs(y) ? (x < 0 ? 'on the left' : 'on the right') : y > 0 ? 'above us' : 'below us';
  }
  // Enemies arriving: always said, by the nearest wingman. All of them gone? Then by whoever is left on your side (the freighter's crew).
  function callArrival() {
    const up = coming.filter((f) => !f.dead && !f.out), who = near() || ctx.ships.find((s) => s !== ctx.player && s.team === ctx.player.team && !s.dead && !s.out && !s.mount);
    coming = null;
    if (!up.length || !who) return;
    const k = said.arrive = ((said.arrive === undefined ? Math.floor(Math.random() * ARRIVE.length) : said.arrive) + 1) % ARRIVE.length;
    const text = ARRIVE[k].replace('#', NUMBERS[up.length] || 'A swarm').replace('@', whereFrom(up));
    mine = true; ctx.entities.emit('radio', { speaker: callSign(who), text, color: '#7dff9a', voice: 'wing', seconds: C.seconds }); mine = false;
    quiet = C.gap;
  }
  const near = () => mates().sort((a, b) => a.position.distanceTo(ctx.ship.position) - b.position.distanceTo(ctx.ship.position))[0];

  ctx.entities.on('radio', () => { if (!mine) quiet = C.gap; });   // (an ace is speaking)
  ctx.entities.on('foesArrive', (e) => { coming = [...(coming || []), ...e.foes]; });
  ctx.entities.on('matchStart', () => { coming = null; quiet = 0; clock = 0; hello = C.hello; most = 0; waits = {}; hurt = new Set(); });
  ctx.entities.on('enemyDestroyed', (e) => {
    if (e.byPlayer) { if (Math.random() < C.praiseChance) say('praise', near()); } else if (canTalk(e.killer) && !e.killer.dead && Math.random() < C.killChance) say('kill', e.killer);
  });
  ctx.entities.on('shipOut', (e) => { if (canTalk(e.ship) && !(ctx.run && ctx.run.mission && ctx.run.mission.limped === e.ship.runTag)) say('down', e.ship); });

  // the enemy who is after you, close, and out of your sight
  function onTail() {
    if (ctx.player.hitAge > 2.5) return null;
    return ctx.ships.find((s) => {
      if (s === ctx.player || s.team === ctx.player.team || s.dead || s.mount || s.target !== ctx.player) return false;
      const d = v.copy(s.position).sub(ctx.ship.position).length(); if (d > C.tailRange) return false;
      return v.applyQuaternion(ctx.ship.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize().z > -Math.cos(C.tailDeg * Math.PI / 180);
    });
  }
  return {
    name: 'chatter',
    get quiet() { return quiet; },
    update(dt) {
      if (quiet > 0) quiet -= dt;
      if (!playing()) return;
      if (coming && quiet <= C.gap - C.arriveWait) callArrival();
      for (const k of Object.keys(waits)) waits[k] -= dt;
      if (hello > 0 && (hello -= dt) <= 0) { const m = mates(); if (m.length) say('hello', m[Math.floor(Math.random() * m.length)]); }
      if ((clock -= dt) > 0) return;
      clock = 0.4;
      const may = (k, every) => { if ((waits[k] || 0) > 0) return false; waits[k] = every; return true; }, ask = (k, who, every) => { if (who && (waits[k] || 0) <= 0 && say(k, who)) may(k, every); };
      if (onTail()) ask('tail', near(), C.tailEvery);
      if (ctx.player.defenses.hullFraction < C.lowHull) ask('you', near(), C.hurtEvery);
      for (const s of mates()) if (!hurt.has(s) && s.defenses.hullFraction < C.lowHull && say('hurt', s)) hurt.add(s);
      const foes = ctx.fighters.all.filter((f) => f.active && f.team !== ctx.player.team && !f.out && !f.mount), up = foes.length;
      const more = ctx.fighters.all.some((f) => f.held && f.held.slot.team !== ctx.player.team);   // (another wave is on its way)
      if (up === 1 && most > 2 && !more && !waits.last) { if (say('last', near())) waits.last = Infinity; }
      most = Math.max(most, up);
    },
  };
}
