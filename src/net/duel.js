// ---------------------------------------------------------------------------
// duel.js - one against one with another player: ctx.duel. The screen for it is duelScreen.js, the line between the machines link.js.
//
// Each machine flies its OWN ship and is the only one that knows its shields, hull and lives. It tells the other where the ship is (30 times a
// second), every bolt it fires, and when it goes down. Here the other ship is one of the AI's ships with f.remote set: it is moved by that news.
//   - Hits: the machine that fired decides. Your bolt touches their ship on your screen -> it tells them -> they take the damage.
//     Their bolts on your screen are pictures only (ship/player.js ignores them until the word comes).
//   - The arena: the host sends a seed, both build the same one (world/random.js). `sameArena` compares the two.
//   - The beat: the clocks are compared all the time; the host names the moment of the first beat, and each machine starts its own copy of the
//     song so that it is heard then. A shot is judged on the machine that fired it, so a slow line never spoils anybody's timing.
//   - The host picks the arena, song and lives, starts the match and calls the result.
//
// ctx.duel = { on (a match is being loaded or flown), holding (waiting for the first beat), guest, phase, ... } `phase`: off | calling | lobby | match
// Messages: { k: 'hello' | 'me' | 'setup' | 'start' | 'ready' | 'go' | 's' shot | 'h' hit | 'down' | 'over' | 'quit' | 'full' | 'ping' | 'pong' | 'p' position }
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { MAPS } from '../maps.js';
import { createLink } from './link.js';

const PROTOCOL = 1;   // raise it when the messages or the arena builder change: two different versions then refuse each other
const WHY = {
  nobody: 'No duel with that code. Check it with the host.', service: 'Cannot reach the meeting service. Is this machine online?',
  blocked: 'Found no way through to the other machine. Try both on the same Wi-Fi.', browser: 'This browser cannot connect to another player.',
  gone: 'The other player has gone.', silent: 'Lost the connection to the other player.', full: 'That duel already has two players.', version: 'The two games are different versions. Reload the page on both.',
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
  };
  let myShip = N.ships.includes(kept.ship) ? kept.ship : N.ships[0];

  let link = null, queue = [], them = null, foe = null, news = null, start = null;
  let heard = 0, pingT = 0, sendT = 0, seq = 0, sentReady = false, theyReady = null, myPrint = null, goAt = Infinity, judge = 0, over = false, checked = false;
  let offset = 0, best = [];   // the other machine's clock minus ours (ms), from the quickest of the last answers

  const now = () => performance.now();
  const hostNow = () => now() + (api.guest ? offset : 0);

  const api = {
    phase: 'off', guest: false, code: null, note: '', wins: [0, 0], ping: 0, sameArena: true, MAP_IDS,
    get on() { return api.phase === 'match'; },
    get holding() { return api.phase === 'match' && now() < goAt; },
    get setup() { return setup; }, get myShip() { return myShip; }, get them() { return them; }, get foe() { return foe; },
    get canStart() { return api.phase === 'lobby' && !api.guest && !!them && them.back; },
    host() { open(false); link.host(); },
    join(code) { open(true); api.code = code; link.join(code); },
    leave() { if (link) { const l = link; link = null; l.close(); } off(''); },
    setShip(id) { myShip = id; keep(); tell(); },
    change(what) { Object.assign(setup, what); keep(); tell(); },
    start() {
      if (!api.canStart) return;
      const track = setup.track >= 0 ? setup.track : Math.floor(Math.random() * ctx.rhythm.tracks.length);
      const s = { k: 'start', seed: Math.floor(Math.random() * 2 ** 31), map: setup.map, track, lives: setup.lives, ships: [myShip, them.ship] };
      link.send(s); begin(s);
    },
    update,
  };
  ctx.duel = api;
  const keep = () => { try { localStorage.setItem('vrstar.duel', JSON.stringify({ ...setup, ship: myShip })); } catch (e) { /* fine */ } };
  const tell = () => { if (link && link.open) link.send({ k: 'me', ship: myShip, back: api.phase === 'lobby', setup: api.guest ? null : setup }); };

  // ---- the connection ----
  function open(guest) {
    api.leave();
    api.guest = guest; api.phase = 'calling'; api.note = ''; api.code = null; api.wins = [0, 0]; api.ping = 0;
    queue = []; best = []; offset = 0; them = null; heard = now();
    const mine = link = createLink({
      onCode: (code) => { if (link === mine) api.code = code; },
      onOpen: () => { if (link !== mine) return; heard = now(); link.send({ k: 'hello', v: PROTOCOL, ship: myShip, setup: guest ? null : setup }); ping(); },
      onMessage: (m) => { if (link === mine) { heard = now(); receive(m); } },
      onClose: (why) => { if (link === mine) { link = null; queue.push({ k: 'lost', why }); } },
    });
  }
  function off(note) { api.phase = 'off'; api.note = note; api.code = null; them = null; }
  function lost(why) {
    if (link) { const l = link; link = null; l.close(); }
    const flying = api.on; api.note = WHY[why] || '';
    if (flying) ctx.openMenu(null);
    off(WHY[why] || '');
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
    queue.push(m);
  }

  // ---- a match ----
  function begin(s) {
    start = s; api.phase = 'match'; api.note = '';
    news = null; seq = 0; sentReady = false; theyReady = null; myPrint = null; goAt = Infinity; judge = 0; over = false; checked = false; api.sameArena = true;
    world.reseed(s.seed);
    const [me, other] = api.guest ? [s.ships[1], s.ships[0]] : s.ships;
    const slot = (ship, team) => ({ on: true, ship, team, pilot: 'ace', lives: s.lives });
    ctx.loadMission({ kind: 'duel', label: 'DUEL', map: s.map, track: s.track, lobby: { ffa: false, slots: [slot(me, 1), { ...slot(other, 2), name: api.guest ? 'PLAYER 1' : 'PLAYER 2', remote: remote() }] } });
  }
  ctx.entities.on('launch', () => {
    if (!api.on) return;
    foe = ctx.fighters.all.find((f) => f.active && f.remote) || null; if (foe) foe.downAt = 0;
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
    const want = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Quaternion();
    return {
      hit(damage, point, extra) {
        if (!extra.bolt || !link || over) return;   // (rocks, mines, gates and bumps: their own machine sees to those)
        link.send({ k: 'h', d: r2(damage), at: vec(want.copy(point).sub(foe.position)) });
        foe.flash(foe.shield <= 0);
      },
      fly(dt) {
        if (!news || news.dead) return;
        const late = (hostNow() - news.t) / 1000, there = late < N.maxGuess;
        v.fromArray(news.v);
        want.fromArray(news.p).addScaledVector(v, Math.max(0, Math.min(N.maxGuess, late)));
        if (!there) v.set(0, 0, 0);
        const pos = foe.position; pos.addScaledVector(v, dt);
        if (pos.distanceToSquared(want) > 60 * 60) pos.copy(want); else pos.lerp(want, 1 - Math.exp(-12 * dt));
        foe.quaternion.slerp(q.fromArray(news.q), 1 - Math.exp(-18 * dt));
        foe.velocity.copy(v); foe.vel.copy(v); foe.speed = v.length();
        foe.defenses.shield = news.s; foe.defenses.hull = news.h;
      },
    };
  }
  lasers.events.onShot = (from, dir, inherit, damage, scale) => { if (api.on && link) link.send({ k: 's', t: Math.round(hostNow()), o: vec(from), d: vec(dir, r4), v: vec(inherit), z: scale }); };
  ctx.entities.on('playerDestroyed', ({ killer }) => { if (api.on && link) link.send({ k: 'down', n: seq, shot: killer === foe }); });
  // Back at the menu: the match was finished, or somebody left it
  ctx.entities.on('menuOpen', () => {
    if (!api.on) return;
    world.reseed(null); label(''); foe = null; start = null;
    if (!over && link) { link.send({ k: 'quit' }); api.note = api.note || 'You left the match.'; }
    api.phase = 'lobby'; tell();
  });
  function finish(outcome) {
    if (over) return;
    over = true; api.wins[0] += outcome === 'win' ? 1 : 0; api.wins[1] += outcome === 'lose' ? 1 : 0;
    api.note = { win: 'You won!', lose: 'The other player won.', draw: 'A draw: you both went down together.' }[outcome];
    ctx.match.conclude(outcome);
  }

  const tmp = new THREE.Vector3(), from = new THREE.Vector3(), dir = new THREE.Vector3(), inherit = new THREE.Vector3();
  function handle(m) {
    switch (m.k) {
      case 'lost': lost(m.why); break;
      case 'full': lost('full'); break;
      case 'hello':
        if (m.v !== PROTOCOL) { lost('version'); break; }
        them = { ship: N.ships.includes(m.ship) ? m.ship : N.ships[0], back: true }; api.phase = 'lobby';
        if (m.setup) them.setup = m.setup;
        break;
      case 'me': if (them) { them.ship = N.ships.includes(m.ship) ? m.ship : them.ship; them.back = m.back; if (m.setup) them.setup = m.setup; } break;
      case 'start': if (api.guest && api.phase === 'lobby' && MAPS[m.map]) begin(m); break;
      case 'ready': theyReady = m.print; break;
      case 'go': goAt = now() + (m.at - hostNow()); ctx.rhythm.startSongAt(goAt); break;
      case 's': {
        if (!foe || foe.dead) break;
        const late = Math.max(0, (hostNow() - m.t) / 1000); if (late > CONFIG.weapons.boltLife) break;
        dir.fromArray(m.d); inherit.fromArray(m.v);
        from.fromArray(m.o).addScaledVector(dir, CONFIG.weapons.boltSpeed * late).addScaledVector(inherit, late);   // (where the bolt has got to by now)
        foe.showBolt(from, dir, inherit, m.z);
        if (now() - (foe.lastBang || 0) > 60) { foe.lastBang = now(); ctx.entities.emit('enemyFire', { position: foe.position, distance: foe.position.distanceTo(ctx.ship.position), ally: false }); }   // (two cannons, one bang)
        break;
      }
      case 'h': if (api.on && !over) ctx.player.hit(m.d, tmp.fromArray(m.at).add(ctx.ship.position).clone(), { source: foe, net: true }); break;
      case 'down': if (foe) { foe.blowUp(m.shot ? ctx.player : null); foe.downAt = m.n; } break;
      case 'over': finish(m.outcome); break;
      case 'quit': if (api.on && !over) { over = true; api.note = 'The other player left the match.'; ctx.openMenu(null); } break;
      default:
    }
  }

  // ---- every frame (not while the match is loading) ----
  function update(dt) {
    const todo = queue; queue = [];
    for (const m of todo) handle(m);
    if (!link || !link.open) return;
    pingT -= dt; if (pingT <= 0) { pingT = best.length < 8 ? 0.15 : N.pingSeconds; ping(); }
    const quiet = (now() - heard) / 1000;
    if (quiet > N.lostAfter) { lost('silent'); return; }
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
      link.sendFast({ k: 'p', m: start.seed, n: ++seq, t: Math.round(hostNow() * 10) / 10, p: vec(ctx.ship.position), q: [r4(q.x), r4(q.y), r4(q.z), r4(q.w)], v: api.holding ? [0, 0, 0] : vec(ctx.flight.state.velocity), s: r2(p.defenses.shield), h: r2(p.defenses.hull), dead: p.dead ? 1 : 0 });
    }
    if (!api.guest && !over && foe && (ctx.player.out || foe.out)) {
      judge += dt;
      if (judge > N.judgeSeconds) {
        const mine = ctx.player.out && foe.out ? 'draw' : foe.out ? 'win' : 'lose';
        link.send({ k: 'over', outcome: { win: 'lose', lose: 'win', draw: 'draw' }[mine] }); finish(mine);
      }
    }
    const left = (goAt - now()) / 1000;
    if (left > 0) label(goAt === Infinity ? 'WAITING FOR THE OTHER PLAYER' : left > 3 ? 'GET READY' : String(Math.ceil(left)));
    else label(!over && news && (hostNow() - news.t) / 1000 > N.waitingAfter ? 'WAITING FOR THE OTHER PLAYER' : !api.sameArena && left > -5 ? 'WARNING: THE ROCKS MAY NOT MATCH' : '');
  }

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
