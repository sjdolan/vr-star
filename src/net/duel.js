// ---------------------------------------------------------------------------
// duel.js - two players on two machines: ctx.duel. One against one, or side by side against the AI (setup.mode 'coop': coop.js has the AI's part).
// The screen for it is duelScreen.js, the line between the machines link.js.
//
// Each machine flies its OWN ship and is the only one that knows its shields, hull and lives. It tells the other where the ship is (30 times a
// second), every bolt it fires, and when it goes down. Here the other ship is one of the AI's ships with f.remote set: it is moved by that news.
//   - Hits (one against one): the machine that fired decides. Your bolt touches their ship on your screen -> it tells them -> they take the damage.
//     Their bolts on your screen are pictures only (ship/player.js ignores them until the word comes).
//   - The arena: the host sends a seed, both build the same one (world/random.js). `sameArena` compares the two.
//   - The beat: the clocks are compared all the time; the host names the moment of the first beat, and each machine starts its own copy of the
//     song so that it is heard then. A shot is judged on the machine that fired it, so a slow line never spoils anybody's timing.
//   - A CAMPAIGN (campaign.js): the one who shows the code is the OWNER of a campaign and picks the missions, but the one who joins has the clock and
//     the AI: so there the owner is the `guest` below, and the one who typed the code is the host.
//   - The host picks the arena, song and lives, starts the match and calls the result.
//
// ctx.duel = { on (a match is being loaded or flown), holding (waiting for the first beat), guest, phase, role, ... } `role`: null | 'owner' | 'wing' (in a campaign); `phase`: off | calling | lobby | match
// Messages: { k: 'hello' | 'me' | 'setup' | 'start' | 'ready' | 'go' | 's' shot | 'h' hit | 'down' | 'over' | 'quit' | 'full' | 'hold' a pause | 'sync' where the song is, after one | 'ping' | 'pong' | 'p' position | 'cross' crossfire's own news }
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { MAPS } from '../maps.js';
import { createLink } from './link.js';
import { createCoop } from './coop.js';
import { createCampaign } from './campaign.js';

const PROTOCOL = 4;   // raise it when the messages or the arena builder change: two different versions then refuse each other
const WHY = {
  nobody: 'No game with that code. Check it with the host.', service: 'Cannot reach the meeting service. Is this machine online?',
  blocked: 'Found no way through to the other machine. Try both on the same Wi-Fi.', browser: 'This browser cannot connect to another player.',
  gone: 'The other player has gone.', silent: 'Lost the connection to the other player.', full: 'That game already has two players.', version: 'The two games are different versions. Reload the page on both.',
};
const r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4;
const vec = (v, r = r2) => [r(v.x), r(v.y), r(v.z)];

export function createDuel(ctx, { lasers, world }) {
  const N = CONFIG.net, MAP_IDS = Object.keys(MAPS).filter((id) => !MAPS[id].campaign);
  const load = () => { try { return JSON.parse(localStorage.getItem('vrstar.duel')) || {}; } catch (e) { return {}; } };
  const kept = load();
  const setup = {   // the host's choices (the guest sees the host's)
    map: MAP_IDS.includes(kept.map) ? kept.map : 'orbit', track: Number.isInteger(kept.track) && ctx.rhythm.tracks[kept.track] ? kept.track : -1,   // (-1 = a surprise)
    lives: kept.lives >= 1 && kept.lives <= CONFIG.match.livesMax ? kept.lives : N.livesDefault,
    mode: kept.mode === 'coop' ? 'coop' : 'duel', wingmen: kept.wingmen >= 0 && kept.wingmen <= N.coop.wingmenMax ? kept.wingmen : N.coop.wingmen, foes: kept.foes >= N.coop.foesMin && kept.foes <= N.coop.foesMax ? kept.foes : N.coop.foes,
  };
  let myShip = N.ships.includes(kept.ship) ? kept.ship : N.ships[0];

  let link = null, queue = [], them = null, foe = null, news = null, start = null;
  let heard = 0, pingT = 0, sendT = 0, seq = 0, sentReady = false, theyReady = null, myPrint = null, goAt = Infinity, judge = 0, over = false, checked = false;
  let waiting = null;          // the owner's next mission, come while the last one is still fading out here
  let frozen = false, holds = { me: false, them: false }, yielded = false;
  let offset = 0, best = [];   // the other machine's clock minus ours (ms), from the quickest of the last answers

  const fv = new THREE.Vector3(), fw = new THREE.Vector3(), fq = new THREE.Quaternion();
  const now = () => performance.now();
  const hostNow = () => now() + (api.guest ? offset : 0);

  const api = {
    phase: 'off', role: null, guest: false, code: null, note: '', wins: [0, 0], ping: 0, sameArena: true, MAP_IDS,
    get on() { return api.phase === 'match'; },
    get holding() { return api.phase === 'match' && now() < goAt; },
    get setup() { return setup; }, get myShip() { return myShip; }, get them() { return them; }, get foe() { return foe; },   // (the other player's ship, on whichever side)
    get mate() { return coop.on ? foe : null; }, get coop() { return coop; },
    get campaign() { return camp; },
    get lead() { return api.on && api.role === 'wing' && foe && !foe.dead ? foe : null; },   // (whose campaign it is: AI wingmen told to stay with 'me' mean them)
    keeps: (f) => (api.on && api.role === 'owner' ? (f === foe ? 2 : f === coop.kept ? 1 : 0) : 0),   // (run/fleet.js: the ships to teleport into last)
    get frozen() { return frozen; }, get heldBy() { return holds.me ? 'me' : holds.them ? 'them' : null; },
    get canPause() { return api.on && !!api.role && !over && !api.holding; },
    pause, still,
    tell: (m) => { if (api.on && link) link.send(m); },   // (a mission's own news for the other machine: { k: 'cross', ... }, run/crossfire.js)
    conclude: (outcome, more) => { if (link) link.send({ k: 'over', outcome, more }); finish(outcome, more); },   // (a mission that calls its own end: the machine with the AI does)
    get canStart() { return api.phase === 'lobby' && !api.role && !api.guest && !!them && them.back; },
    host() { open(false); link.host(); },
    invite() { open(true, true); link.host(); },   // (to your campaign)
    join(code) { open(true); api.code = code; link.join(code); },
    leave() { if (link) { const l = link; link = null; l.close(); } off(''); },
    setShip(id) { myShip = id; keep(); tell(); },
    change(what) { Object.assign(setup, what); keep(); tell(); },
    start() {
      if (!api.canStart) return;
      const track = setup.track >= 0 ? setup.track : Math.floor(Math.random() * ctx.rhythm.tracks.length);
      const s = { k: 'start', seed: Math.floor(Math.random() * 2 ** 31), map: setup.map, track, lives: setup.lives, mode: setup.mode, wingmen: setup.wingmen, foes: setup.foes, ships: [myShip, them.ship] };
      link.send(s); begin(s);
    },
    update,
  };
  ctx.duel = api;
  const coop = createCoop(ctx, { send: (m) => { if (link) link.send(m); }, sendFast: (m) => { if (link) link.sendFast(m); }, now: hostNow, posAt: () => posAt, matchId: () => start.seed, foe: () => foe, follow,
    yielded: () => { yielded = true; ctx.player.dead = true; ctx.entities.emit('playerDestroyed', { killer: null }); yielded = false; api.news('PLAYER 1 TOOK OVER YOUR SHIP'); },
    finish: (outcome) => { link.send({ k: 'over', outcome }); finish(outcome); } });
  const camp = createCampaign(ctx, { link: () => link, remote: () => remote(), puppet: (i) => coop.puppet(i), begin: (s) => ready(s) });
  const party = { prepare: camp.prepare };
  const keep = () => { try { localStorage.setItem('vrstar.duel', JSON.stringify({ ...setup, ship: myShip })); } catch (e) { /* fine */ } };
  const tell = () => { if (link && link.open) link.send({ k: 'me', ship: myShip, back: api.phase === 'lobby', setup: api.guest ? null : setup }); };

  // ---- the connection ----
  function open(guest, campaign = false) {
    api.leave();
    api.role = campaign ? 'owner' : null; api.guest = guest; api.phase = 'calling'; api.note = ''; api.code = null; api.wins = [0, 0]; api.ping = 0;
    queue = []; best = []; offset = 0; them = null; heard = now();
    const mine = link = createLink({
      onCode: (code) => { if (link === mine) api.code = code; },
      onOpen: () => { if (link !== mine) return; heard = now(); link.send({ k: 'hello', v: PROTOCOL, ship: myShip, setup: guest ? null : setup, camp: api.role === 'owner' ? 1 : 0 }); ping(); },
      onMessage: (m) => { if (link === mine) { heard = now(); receive(m); } },
      onClose: (why) => { if (link === mine) { link = null; queue.push({ k: 'lost', why }); } },
    });
  }
  function off(note) { api.phase = 'off'; api.role = null; waiting = null; ctx.run.party = null; camp.reset(); hold('me', false, true); hold('them', false, true); api.note = note; api.code = null; them = null; }
  function lost(why) {
    if (link) { const l = link; link = null; l.close(); }
    const flying = api.on, scrap = flying && api.role === 'owner' && !over; api.note = WHY[why] || '';
    if (scrap) ctx.run.scrapMission();
    if (flying) ctx.openMenu(null);
    off((WHY[why] || '') + (scrap ? ' That mission counts as never flown.' : ''));
  }
  function ping() { if (link) link.sendFast({ k: 'ping', t: now() }); }
  // Clock news is dealt with the moment it lands (a frame's wait would spoil it); all the rest waits for the next frame.
  function receive(m) {
    if (m.k === 'ping') { link.sendFast({ k: 'pong', t: m.t, u: now() }); return; }
    if (m.k === 'pong') {
      const back = now(), trip = back - m.t;
      best.push({ trip, off: m.u - (m.t + back) / 2 }); if (best.length > 20) best.shift();
      const b = best.reduce((x, y) => (y.trip < x.trip ? y : x)); offset = b.off; api.ping = b.trip;
      return;
    }
    if (m.k === 'p') { if (start && m.m === start.seed && (!news || m.n > news.n)) news = m; return; }   // (m.m: which match it is about)
    if (m.k === 'w') { if (start && m.m === start.seed) coop.fast(m); return; }
    queue.push(m);
  }

  // ---- a match ----
  function ready(s) {
    start = s; api.phase = 'match'; api.note = '';
    news = null; seq = 0; sentReady = false; theyReady = null; myPrint = null; goAt = Infinity; judge = 0; over = false; checked = false; api.sameArena = true;
    world.reseed(s.seed);
    if (s.camp && api.role === 'wing') ctx.mix.lend(s.mix);
  }
  function begin(s) {
    ready(s);
    if (s.camp) { const spec = camp.mission(s); ctx.fighters.ensure(spec.lobby.slots.length - 1); ctx.loadMission(spec); return; }
    const [me, other] = api.guest ? [s.ships[1], s.ships[0]] : s.ships;
    const slot = (ship, team) => ({ on: true, ship, team, pilot: 'ace', lives: s.lives });
    const co = s.mode === 'coop', a = slot(me, 1), b = { ...slot(other, 2), name: api.guest ? 'PLAYER 1' : 'PLAYER 2', remote: remote() };
    const slots = co ? coop.slots(s, a, b, api.guest) : [a, b];
    ctx.fighters.ensure(slots.length - 1);
    ctx.loadMission({ kind: 'duel', label: co ? 'SIDE BY SIDE' : 'DUEL', map: s.map, track: s.track, lobby: { ffa: false, slots } });
  }
  ctx.entities.on('launch', () => {
    if (!api.on) return;
    foe = ctx.fighters.all.find((f) => f.active && f.remote) || null; if (foe) foe.downAt = 0;   // (always the first one)
    if (start.mode === 'coop' || start.camp) coop.begin(api.guest, !!start.camp);
    if (start.camp && api.role === 'wing') camp.hurt(start);
    ctx.match.scripted = true;   // (the host calls the result: verdict below)
    ctx.rhythm.hold();
  });
  // One number for where every rock, wreck, gate and mine is, to half a metre. Two machines with the same arena get the same number.
  function print() {
    let h = 0; const add = (v) => { h = (Math.imul(h, 31) + Math.round(v * 2)) | 0; };
    for (const p of ctx.solids.providers) { const s = p.snapshot(); if (s.pos) s.pos.forEach(add); else for (const o of s.items) (o.pos || o.center).forEach(add); add(s.items ? s.items.length : s.pos.length); }
    return h;
  }

  // The other player's ship, as the fighter that stands in for it sees it (enemies/fighter.js: f.remote)
  function remote() {
    const want = new THREE.Vector3();
    return {
      hit(damage, point, extra) {
        if (!extra.bolt || !link || over) return;   // (rocks, mines, gates and bumps: their own machine sees to those)
        link.send({ k: 'h', d: r2(damage), at: vec(want.copy(point).sub(foe.position)) });
        foe.flash(foe.shield <= 0);
      },
      fly(dt) { if (news && !news.dead) { follow(foe, news, dt); foe.target = coop.on ? coop.ship(news.g) : null; } },
    };
  }
  // Move a ship that another machine flies: to where its last news (p, v, q, at time t) says it must be by now. s, h = its shields and hull.
  function follow(f, n, dt) {
    const late = (hostNow() - n.t) / 1000, there = late < N.maxGuess, pos = f.position;
    fv.fromArray(n.v);
    fw.fromArray(n.p).addScaledVector(fv, Math.max(0, Math.min(N.maxGuess, late)));
    if (!there) fv.set(0, 0, 0);
    pos.addScaledVector(fv, dt);
    if (pos.distanceToSquared(fw) > 60 * 60) pos.copy(fw); else pos.lerp(fw, 1 - Math.exp(-12 * dt));
    f.quaternion.slerp(fq.fromArray(n.q), 1 - Math.exp(-18 * dt));
    f.velocity.copy(fv); f.vel.copy(fv); f.speed = fv.length();
    f.defenses.shield = n.s; f.defenses.hull = n.h;
  }
  lasers.events.onShot = (from, dir, inherit, damage, scale) => { if (api.on && link) link.send({ k: 's', t: Math.round(hostNow()), o: vec(from), d: vec(dir, r4), v: vec(inherit), z: scale }); };
  ctx.entities.on('playerDestroyed', ({ killer }) => { if (api.on && link) link.send({ k: 'down', n: seq, shot: killer === foe, lives: ctx.player.lives, y: yielded ? 1 : 0 }); });
  ctx.entities.on('matchOver', () => { if (api.on && api.role === 'owner' && !over && ctx.player.out && link) { link.send({ k: 'over', outcome: 'lose' }); finish('lose'); } });   // (you are out: so is your campaign)
  ctx.entities.on('hit', (e) => { if (api.on && api.role === 'wing' && link && !e.chord && !(e.target && e.target.noPay)) link.send({ k: 'hp', g: e.grade || (e.heavy ? 'good' : 'plain'), ...(e.pays ? { n: e.pays } : {}), ...(e.shot !== undefined && ctx.rhythm.comboStep ? { c: ctx.rhythm.comboStep } : {}) }); });   // (the owner's purse is paid for it)
  // Back at the menu: the match was finished, or somebody left it
  ctx.entities.on('menuOpen', () => {
    if (!api.on) return;
    world.reseed(null); label(''); told = ''; coop.end(); ctx.mix.lend(null); hold('me', false, true); hold('them', false, true); foe = null; start = null;
    if (!over && link) { link.send({ k: 'quit' }); api.note = api.note || (api.role ? 'You left the fight.' : 'You left the match.'); }
    api.phase = 'lobby'; tell();
  });
  function finish(outcome, more = null) {   // more = { why, detail, sided, pay } from the mission
    if (over) return;
    over = true;
    if (api.role) { 
      api.note = outcome === 'win' ? 'Mission won!' : outcome === 'fail' ? 'That one was lost, but the campaign goes on.' : 'PLAYER 1 is down, and the campaign with them.';
      if (more && more.pay && api.role === 'owner') ctx.run.award(more.pay);
      ctx.match.conclude(outcome, (more && more.why) || ''); if (more && ctx.match.result) Object.assign(ctx.match.result, { detail: more.detail || '', sided: more.sided || null });
      return;
    }
    api.wins[0] += outcome === 'win' ? 1 : 0; api.wins[1] += outcome === 'lose' ? 1 : 0;
    api.note = (coop.on ? { win: 'You won it together!', lose: 'The enemy won: none of you are left.' } : { win: 'You won!', lose: 'The other player won.', draw: 'A draw: you both went down together.' })[outcome];
    ctx.match.conclude(outcome);
  }

  const tmp = new THREE.Vector3(), from = new THREE.Vector3(), dir = new THREE.Vector3(), inherit = new THREE.Vector3();
  function handle(m) {
    if (coop.handle(m) || (api.role && camp.handle(m))) return;
    switch (m.k) {
      case 'lost': lost(m.why); break;
      case 'full': lost('full'); break;
      case 'hello':
        if (m.v !== PROTOCOL) { lost('version'); break; }
        if (m.camp) { api.role = 'wing'; api.guest = false; }
        if (api.role === 'owner') ctx.run.party = party;
        them = { ship: N.ships.includes(m.ship) ? m.ship : N.ships[0], back: true }; api.phase = 'lobby';
        if (m.setup) them.setup = m.setup;
        break;
      case 'me': if (them) { them.ship = N.ships.includes(m.ship) ? m.ship : them.ship; them.back = m.back; if (m.setup) them.setup = m.setup; } break;
      case 'start': if (m.camp) { if (api.role === 'wing' && MAPS[m.map]) waiting = m; break; }
        if (api.guest && api.phase === 'lobby' && MAPS[m.map]) begin(m); break;
      case 'ready': theyReady = m.print; break;
      case 'go': goAt = now() + (m.at - hostNow()); ctx.rhythm.startSongAt(goAt); break;
      case 's': {
        if (!foe || foe.dead) break;
        const late = Math.max(0, (hostNow() - m.t) / 1000); if (late > CONFIG.weapons.boltLife) break;
        dir.fromArray(m.d); inherit.fromArray(m.v);
        from.fromArray(m.o).addScaledVector(dir, CONFIG.weapons.boltSpeed * late).addScaledVector(inherit, late);   // (where the bolt has got to by now)
        foe.showBolt(from, dir, inherit, m.z);
        if (now() - (foe.lastBang || 0) > 60) { foe.lastBang = now(); ctx.entities.emit('enemyFire', { position: foe.position, distance: foe.position.distanceTo(ctx.ship.position), ally: coop.on }); }   // (two cannons, one bang)
        break;
      }
      case 'h': if (api.on && !over) ctx.player.hit(m.d, tmp.fromArray(m.at).add(ctx.ship.position).clone(), { source: foe, net: true }); break;
      case 'down':
        if (!foe) break;
        if (m.y) { foe.lives = m.lives; foe.out = !m.lives; foe.downAt = m.n; break; }   // (you took their ship: it is not lost)
        foe.lives = m.lives + 1; if (api.role === 'owner') ctx.run.shipLost(foe.runTag);
        foe.blowUp(m.shot ? ctx.player : null); foe.downAt = m.n; break;
      case 'hold': plan('them', m.on, m.at); break;
      case 'sync': {
        if (!api.on || frozen || !ctx.rhythm.started) break;
        const ahead = songAt() - (hostNow() - m.t) / 1000 - m.x;
        if (Math.abs(ahead) > N.campaign.offBeat) ctx.rhythm.shift(ahead);
        break;
      }
      case 'over': finish(m.outcome, m.more); break;
      case 'cross': if (api.on && ctx.objective.cross) ctx.objective.cross(m); break;
      case 'quit':
        waiting = null; if (!api.on || over) break;
        if (api.role === 'owner') { ctx.run.scrapMission(); camp.news = 'PLAYER 2 left the fight: it counts as never flown'; }
        over = true; api.note = api.role ? 'PLAYER 1 called it off.' : 'The other player left the match.'; ctx.openMenu(null); break;
      default:
    }
  }

  // ---- every frame (not while the match is loading) ----
  let frameAt = 0, posAt = 0;   // when the ships were last moved: this runs before they are, so where they are now is where the last frame put them
  function update(dt) {
    posAt = frameAt || hostNow(); frameAt = hostNow();
    const todo = queue; queue = [];
    for (const m of todo) handle(m);
    if (!link || !link.open) return;
    pingT -= dt; if (pingT <= 0) { pingT = best.length < 8 ? 0.15 : N.pingSeconds; ping(); }
    const quiet = (now() - heard) / 1000;
    if (quiet > (frozen ? N.campaign.lostPaused : N.lostAfter)) { lost('silent'); return; }
    if (api.role === 'owner') {
      if (['title', 'menu', 'single', 'players', 'settings', 'duel'].includes(ctx.game.state)) { api.leave(); return; }   // (you left your campaign)
      if (them) camp.update();
    }
    if (waiting && api.phase === 'lobby' && ctx.game.state === 'duel') { const s = waiting; waiting = null; begin(s); return; }
    if (!api.on || ctx.game.state !== 'playing') return;

    if (!sentReady) { sentReady = true; myPrint = print(); link.send({ k: 'ready', print: myPrint }); }
    if (theyReady !== null && !checked) { checked = true; api.sameArena = theyReady === myPrint; if (!api.sameArena) console.warn('duel: the two arenas differ', theyReady, myPrint); }
    if (!api.guest && theyReady !== null && goAt === Infinity) { const at = now() + N.leadSeconds * 1000; link.send({ k: 'go', at }); goAt = at; ctx.rhythm.startSongAt(at); }

    // the other ship is back on a new life
    if (foe && foe.dead && !foe.out && news && !news.dead && news.n > (foe.downAt || 0)) {
      dir.set(0, 0, -100).applyQuaternion(foe.quaternion.fromArray(news.q)); from.fromArray(news.p);
      foe.deployAt(from, tmp.copy(from).add(dir)); foe.quaternion.fromArray(news.q);
    }
    sendT -= dt;
    if (sendT <= 0) {
      sendT = Math.max(sendT + 1 / N.sendHz, 0);
      const p = ctx.player, q = ctx.ship.quaternion;
      link.sendFast({ k: 'p', m: start.seed, n: ++seq, t: Math.round(posAt * 10) / 10, p: vec(ctx.ship.position), q: [r4(q.x), r4(q.y), r4(q.z), r4(q.w)], v: api.holding ? [0, 0, 0] : vec(ctx.flight.state.velocity), s: r2(p.defenses.shield), h: r2(p.defenses.hull), dead: p.dead ? 1 : 0, g: coop.on && ctx.targeting ? coop.code(ctx.targeting.selected) : -1 });
    }
    if (coop.on) coop.update(dt, over);
    else if (!api.guest && !over && foe && (ctx.player.out || foe.out)) {
      judge += dt;
      if (judge > N.judgeSeconds) {
        const mine = ctx.player.out && foe.out ? 'draw' : foe.out ? 'win' : 'lose';
        link.send({ k: 'over', outcome: { win: 'lose', lose: 'win', draw: 'draw' }[mine] }); finish(mine);
      }
    }
    const left = (goAt - now()) / 1000;
    if (told && now() < toldTill) label(told);
    else if (left > 0) label(goAt === Infinity ? 'WAITING FOR THE OTHER PLAYER' : left > 3 ? 'GET READY' : String(Math.ceil(left)));
    else label(!over && news && (hostNow() - news.t) / 1000 > N.waitingAfter ? 'WAITING FOR THE OTHER PLAYER' : !api.sameArena && left > -5 ? 'WARNING: THE ROCKS MAY NOT MATCH' : '');
  }

  // ---- a pause in a campaign: both games stand still, from the same moment on ----
  const timers = {};
  function audioRuns(on) { const rig = ctx.audio.rig && ctx.audio.rig(); if (rig) (on ? rig.ac.resume() : rig.ac.suspend()).catch(() => {}); }
  function hold(who, on, quietly = false) {
    if (quietly) { clearTimeout(timers[who]); }
    holds[who] = on; const want = holds.me || holds.them;
    if (want === frozen) return;
    frozen = want; audioRuns(!frozen);
    if (frozen) label('PAUSED');
    clearTimeout(timers.sync); if (!frozen && !quietly && !api.guest) timers.sync = setTimeout(sync, N.campaign.syncMs, 2);
  }
  // Browsers take their time to let the sound go on, and not equally long: the machine with the clock says where its song is, the other follows.
  const songAt = () => { const k = ctx.rhythm.clock(); return k.m - k.t0; };
  function sync(again) {
    if (!api.on || frozen || !link || !ctx.rhythm.started) return;
    link.send({ k: 'sync', t: hostNow(), x: songAt() }); if (again) timers.sync = setTimeout(sync, N.campaign.syncMs * 2, again - 1);
  }
  function plan(who, on, at) { clearTimeout(timers[who]); timers[who] = setTimeout(() => { if (api.on) hold(who, on); }, Math.max(0, at - hostNow())); }
  function pause(on) {   // (your pause menu opened or closed)
    if (!api.on || !link || !api.role) return;
    const at = hostNow() + N.campaign.pauseMs;
    link.send({ k: 'hold', on, at }); plan('me', on, at);
  }
  // Every frame of a pause: only the line is kept alive
  function still(dt) {
    frameAt = 0;
    const todo = queue; queue = []; for (const m of todo) handle(m);
    pingT -= dt; if (link && link.open && pingT <= 0) { pingT = N.pingSeconds; ping(); }
    if (link && (now() - heard) / 1000 > N.campaign.lostPaused) lost('silent');
    if (frozen) label(holds.me ? 'PAUSED' : 'PAUSED BY THE OTHER PLAYER');
  }
  let told = '', toldTill = 0;
  api.news = (text) => { told = text; toldTill = now() + 5000; };

  // ---- a line of words above the crosshair ----
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128;
  const g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv), far = CONFIG.weapons.convergence, wide = far * 0.42;
  tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  sign.scale.set(wide, wide / 8, 1); sign.position.set(0, far * 0.13, -far); sign.renderOrder = 1005; sign.visible = false; ctx.view.add(sign);
  let shown = '';
  function label(text) {
    if (text === shown) return;
    shown = text; sign.visible = !!text; if (!text) return;
    g.clearRect(0, 0, 1024, 128); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.font = `bold ${text.length < 3 ? 110 : 54}px system-ui, sans-serif`; g.strokeStyle = '#0d0716'; g.lineWidth = 12; g.strokeText(text, 512, 66); g.fillStyle = '#ffd34a'; g.fillText(text, 512, 66);
    tex.needsUpdate = true;
  }
  window.addEventListener('pagehide', () => { if (link) link.close(); });
  return api;
}
