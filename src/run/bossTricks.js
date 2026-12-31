// ---------------------------------------------------------------------------
// bossTricks.js - each boss's own TRICK: something to solve before the battleship is easy prey.
//
//   THE FAT CAT   one of his escorts carries a JAMMER: while it flies, your boost does not light. Shoot it down and the boost is back.
//                 His second Scat swarm brings another one.
//
//   IL MAESTRO    his battleship fires on the count: its guns go quiet for a bar, you hear and see 2, 3, 4, and on beat 1 they all fire at you
//                 (or, if you are far off, at whoever it is after). Then they reload for the rest of the bar and the ship takes extra damage.
//                 It hangs on ship.volley, which weapons/turrets.js and enemies/fighter.js (hit) read. No music = no volley.
//
//   THE PRECENTOR's battleship, the Magnificat: the three Descant aces sing its shield up (role 'singer', a beam from each to the ship). Every one you
//                 shoot down weakens it, and only when nobody sings can the hull be hurt. Your fleet goes for the singers first (objectives.js plan).
//                 It is defenses.floor (ship/defenses.js) on the battleship.
//
//   AT THE CORE   the Precentor steals the music: the song, the ring round your crosshair and the vibration stop for four bars, and only the cockpit
//                 lights still pulse. A few PERFECTs bring it all back early and stun the flagship (ship.volley again, with its guns empty).
//                 It goes on until the flagship is down, also without the Precentor: he often falls early.
//
//   ctx.bossTricks = { jammed, singers(), jammers(), begin(script, bosses), hint(), update(dt) }
//     begin    objectives.js, as a boss fight begins (after the hail); script.trick = 'volley' (Il Maestro), 'choir' (the Magnificat) or 'silence' (the Core)
//     hint     a line for the mission panel, or ''
//     update   main.js, every frame, BEFORE the ship moves: sets flight.state.boostJammed (ship/flight.js, and the autopilot in enemies/fighter.js)
// A jammer is a ship with role 'jammer' (missions.js gives it to an escort that is still against you, for each group in the mission's `jammers`).
// Numbers: CONFIG.run.bossTricks. Events: 'jam' { on }, 'jamPress' {} (you tried to boost all the same), 'volley' { step 0..4 }, 'singerDown' { left }, 'silence' { on, won }.
// An easier mix on the mixing deck makes it gentler: a weaker jammer, and no second one.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const NOBODY = [];

export function createBossTricks(ctx, { scene }) {
  const J = CONFIG.run.bossTricks.jammer, V = CONFIG.run.bossTricks.volley, S = CONFIG.run.bossTricks.choir, Q = CONFIG.run.bossTricks.silence, col = new THREE.Color(J.color);
  const up = (f) => f.active && f.role === 'jammer' && !f.held && !f.dead && !f.out;
  const list = [];
  const gentle = () => !!ctx.mix && ctx.mix.xp('campaign') < 1;
  let pressed = false, told = 0, seen = 0;

  // the jammer's mark: rings that spread from it on every beat, so you can tell it from the others
  const geo = new THREE.RingGeometry(0.9, 1, 40);
  const rings = Array.from({ length: J.rings }, () => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending }));
    m.visible = false; m.name = 'jammerRing'; scene.add(m); return m;
  });

  const api = {
    jammed: false,
    jammers: () => list,
    singers: () => (choir ? choir.live : NOBODY),
    hint: () => (quiet && quiet.word ? quiet.word : choir && choir.live.length ? `SHIELD HELD BY ${choir.live.length} SINGER${choir.live.length === 1 ? '' : 'S'}` : vol && vol.near ? { count: 'VOLLEY COMING: DODGE ON 1', fire: 'DODGE!', reload: 'GUNS EMPTY: HIT IT NOW' }[vol.ship.volley.phase] || '' : ''),
    begin(script = {}, bosses = []) {
      stopVolley(); stopChoir(); stopQuiet();
      if (script.trick === 'silence' && bosses[1]) quiet = { ship: bosses[0], leader: bosses[1], ...Q, ...(gentle() ? Q.gentle : {}), at: null, phase: 'song', left: 0, word: '', times: 0 };
      if (script.trick === 'choir' && bosses[0]) {
        const all = ctx.fighters.all.filter((f) => f.active && !f.held && f.role === 'singer').slice(0, gentle() ? S.gentle : 3);
        if (all.length) { choir = { ship: bosses[0], all, live: all.slice(), told: 0 }; bosses[0].noPay = true; hold(); ctx.entities.emit('radio', { speaker: 'THE PRECENTOR', text: S.call, color: S.color, voice: 'precentor' }); }
      }
      if (script.trick === 'volley' && bosses[0]) {
        const g = gentle() ? V.gentle : V;
        vol = { ship: bosses[0], free: g.free, from: null, beat: null, near: false, told: false };
        vol.ship.volley = { phase: 'free', n: 0, target: null, mult: g.mult, heavy: g.heavy, size: V.size, exposed: V.exposed };
      }
      if (!gentle()) return;
      for (const f of ctx.fighters.all) {
        if (f.held && f.held.slot.role === 'jammer') { f.held.slot = { ...f.held.slot, role: undefined, name: J.plainName }; continue; }
        if (up(f)) { const d = f.defenses; d.hull = d.maxHull *= J.gentle; d.shield = d.maxShield *= J.gentle; }
      }
    },
    update(dt) {
      const on = ctx.game && ctx.game.state === 'playing' && ctx.match && ctx.match.active && !ctx.match.over && !ctx.truce && ctx.fighters;
      list.length = 0;
      if (on) for (const f of ctx.fighters.all) if (up(f) && f.team !== ctx.player.team) list.push(f);
      const was = api.jammed, st = ctx.flight.state;
      api.jammed = st.boostJammed = list.length > 0;
      told -= dt;
      if (api.jammed && list.length > seen) { warn(!was); ctx.entities.emit('jam', { on: true }); }
      else if (was && !api.jammed && on) { ctx.rhythm.say('BOOST IS BACK', '#7dff9a', 'jammer destroyed'); ctx.entities.emit('jam', { on: false }); }
      seen = list.length;
      const press = !!ctx.controls.boost && !ctx.player.dead;
      if (api.jammed && press && !pressed && told <= 0) { told = J.tellEvery; ctx.rhythm.say('BOOST JAMMED', J.color, 'shoot down the JAMMER'); ctx.entities.emit('jamPress', {}); }
      pressed = press;
      draw();
      volley(on);
      sing(dt);
      silence(on);
    },
  };
  function warn(first) {
    ctx.rhythm.say('BOOST JAMMED', J.color, 'shoot down the JAMMER'); told = J.tellEvery;
    ctx.entities.emit('radio', { speaker: 'THE FAT CAT', text: first ? J.taunt : J.again, color: '#9dff3a', voice: 'cat' });
  }
  function draw() {
    const c = ctx.rhythm.clock(), beat = c.started ? Math.max(0, (c.m - c.t0) / c.spb) : ctx.elapsed * 2, each = Math.max(1, Math.floor(rings.length / Math.max(1, list.length)));
    rings.forEach((m, i) => {
      const f = list[Math.floor(i / each)];
      m.visible = !!f && !f.jumping;
      if (!m.visible) return;
      const k = (beat / each + (i % each) / each) % 1, far = f.position.distanceTo(ctx.ship.position);
      m.position.copy(f.position); m.quaternion.copy(ctx.ship.quaternion);
      m.scale.setScalar(Math.max(J.size, far * J.sizeFar) * (0.35 + 0.65 * k)); m.material.opacity = J.glow * (1 - k);
    });
  }
  // ---------------- the volley ----------------
  let vol = null;
  const card = createCount(ctx, V, scene);
  function stopVolley() { if (vol) vol.ship.volley = null; vol = null; card.show(null); }
  function volley(on) {
    if (!vol) return;
    const s = vol.ship, c = ctx.rhythm.clock();
    if (!ctx.match || !ctx.match.active || ctx.match.over || s.dead || s.out || !s.active || !s.volley) return stopVolley();
    if (!on || !c.started) { s.volley.phase = 'free'; vol.from = null; card.show(null); return; }
    const at = (c.m - c.t0) / c.spb, beat = Math.floor(at);
    if (vol.from === null) vol.from = Math.ceil(at / 4) * 4;                  // (from the next bar line)
    const n = beat - vol.from, round = vol.free * 4 + 8, k = ((n % round) + round) % round - vol.free * 4;   // k: 0..3 = the bar that counts, 4..7 = fire and reload
    const you = ctx.player, here = !you.dead && !you.adrift, far = s.position.distanceTo(ctx.ship.position);
    vol.near = here && far < V.near;
    s.volley.phase = n < 0 || k < 0 ? 'free' : k < 4 ? 'count' : (at - (beat - (k - 4))) * c.spb < V.fireSeconds ? 'fire' : 'reload';
    s.volley.target = here && far < CONFIG.turrets.range ? you : s.target;
    if (beat !== vol.beat) {
      vol.beat = beat;
      if (n >= 0 && k >= 0 && k <= 4) {
        s.volley.n = Math.floor(n / round) + 1;
        if (vol.near) {
          ctx.entities.emit('volley', { step: k });
          if (!vol.told) { vol.told = true; ctx.entities.emit('radio', { speaker: 'IL MAESTRO', text: V.call, color: V.color, voice: 'maestro' }); }
        }
      }
    }
    card.show(!vol.near || s.volley.phase === 'free' ? null : k > 0 && k < 4 ? String(k + 1) : k === 0 ? 'GET READY' : k === 4 ? 'DODGE!' : 'HIT IT NOW', at - beat, s);
  }
  // ---------------- the choir ----------------
  let choir = null;
  const glowing = (o) => new THREE.MeshBasicMaterial({ color: S.color, transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending, ...o });
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2);
  const beams = [0, 1, 2].map(() => { const m = new THREE.Mesh(beamGeo, glowing({ side: THREE.DoubleSide, forceSinglePass: true })); m.name = 'choirBeam'; m.visible = false; m.frustumCulled = false; scene.add(m); return m; });
  const bubble = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), glowing()); bubble.name = 'choirShield'; bubble.visible = false; scene.add(bubble);
  function hold() { const d = choir.ship.defenses; d.floor = d.maxShield * choir.live.length / choir.all.length; d.shield = Math.max(d.shield, Math.min(d.floor, d.maxShield)); }
  function stopChoir() {
    if (choir) { choir.ship.defenses.floor = 0; choir.ship.noPay = false; } choir = null;
    bubble.visible = false; for (const m of beams) m.visible = false;
  }
  function sing(dt) {
    if (!choir) return;
    const s = choir.ship;
    if (!ctx.match || !ctx.match.active || ctx.match.over || s.dead || s.out || !s.active) return stopChoir();
    choir.told -= dt;
    const before = choir.live.length; choir.live = choir.live.filter((f) => f.active && !f.dead && !f.out);
    const left = choir.live.length;
    if (left < before) {
      ctx.entities.emit('singerDown', { left });
      if (!left) { stopChoir(); ctx.rhythm.say('THE SHIELD IS OPEN', '#7dff9a', 'now sink the MAGNIFICAT'); ctx.entities.emit('radio', { speaker: 'THE PRECENTOR', text: S.last, color: S.color, voice: 'precentor' }); return; }
      hold(); ctx.rhythm.say('VOICE SILENCED', S.color, `${left} still sing${left === 1 ? 's' : ''}`);
    }
    // the beams beat with the music
    const c = ctx.rhythm.clock(), at = c.started ? (c.m - c.t0) / c.spb : ctx.elapsed * 2, pulse = Math.exp(-(at - Math.floor(at)) * 4);
    beams.forEach((m, i) => {
      const f = choir.live[i]; m.visible = !!f && !f.jumping;
      if (!m.visible) return;
      const far = f.position.distanceTo(s.position), w = S.beam * (0.6 + 0.6 * pulse);
      m.position.copy(f.position).add(s.position).multiplyScalar(0.5); m.lookAt(s.position); m.scale.set(w, w, Math.max(1, far)); m.material.opacity = S.glow * (0.35 + 0.65 * pulse);
    });
    bubble.visible = true; bubble.position.copy(s.position); bubble.scale.setScalar(s.radius * 2.4); bubble.material.opacity = 0.05 * left * (0.6 + 0.4 * pulse);
  }
  // You hit the held shield: say why nothing happens
  ctx.entities.on('hit', (e) => {
    if (!choir || e.target !== choir.ship || choir.told > 0 || choir.ship.defenses.shield > choir.ship.defenses.floor + 0.01) return;
    choir.told = S.tellEvery; ctx.rhythm.say('THE SHIELD HOLDS', S.color, 'shoot down the SINGERS');
  });
  // ---------------- the stolen music ----------------
  let quiet = null;
  const say = (text) => !quiet.leader.dead && ctx.entities.emit('radio', { speaker: 'THE PRECENTOR', text, color: Q.color, voice: 'precentor' });
  function giveBack() { ctx.rhythm.mute(false); ctx.rhythm.blindfold(false); }
  function stopQuiet() { if (quiet) { giveBack(); quiet.ship.volley = null; card.show(null); } quiet = null; }
  function silence(on) {
    if (!quiet) return;
    const c = ctx.rhythm.clock(), me = ctx.player, live = (f) => f.active && !f.dead && !f.out;
    if (!ctx.match || !ctx.match.active || ctx.match.over || !live(quiet.ship)) return stopQuiet();
    if (!on || !c.started) return;
    const beat = (c.m - c.t0) / c.spb, line = Math.ceil(beat / 4) * 4;   // (everything starts on a bar line)
    if (quiet.at === null) quiet.at = line + quiet.first * 4;
    if (quiet.phase === 'silent' && (me.dead || me.adrift)) return song(line, false);
    if (beat >= quiet.at) {
      if (quiet.phase === 'silent') return song(line, false);
      if (quiet.phase === 'stun') { quiet.ship.volley = null; quiet.phase = 'song'; quiet.at = line + quiet.every * 4; }
      else if (me.dead || me.adrift) quiet.at = line + 4;
      else {
        quiet.phase = 'silent'; quiet.at = Math.floor(beat / 4) * 4 + quiet.bars * 4; quiet.left = quiet.need;
        ctx.rhythm.mute(true); ctx.rhythm.blindfold(!quiet.ring); ctx.entities.emit('silence', { on: true });
        if (!quiet.times++) say(Q.call);
      }
    }
    quiet.word = quiet.phase === 'silent' ? `${quiet.left} PERFECT${quiet.left === 1 ? '' : 'S'}` : quiet.phase === 'stun' ? 'STUNNED!' : '';
    const early = quiet.phase === 'silent' && quiet.left === quiet.need && beat < quiet.at - quiet.bars * 4 + 4;
    card.show(early ? 'KEEP THE BEAT' : quiet.word || null, 1, quiet.ship);   // (it does not pulse: that would give the beat away)
  }
  function song(line, won) {   // the music is back: won = you brought it back
    giveBack(); quiet.word = ''; card.show(null); ctx.entities.emit('silence', { on: false, won });
    const s = quiet.ship;
    if (won && !s.dead) { s.volley = { phase: 'reload', n: 0, target: null, mult: 1, heavy: 1, size: 1, exposed: Q.exposed }; quiet.phase = 'stun'; quiet.at = line + Q.stun * 4; }
    else { quiet.phase = 'song'; quiet.at = line + quiet.every * 4; }
    if (won ? !quiet.wonOnce : !quiet.lostOnce && !ctx.player.dead) { quiet[won ? 'wonOnce' : 'lostOnce'] = true; say(won ? Q.back : Q.over); }
  }
  ctx.entities.on('rhythmShot', ({ grade, half }) => {
    if (!quiet || quiet.phase !== 'silent' || grade !== 'perfect' || half) return;
    if (--quiet.left > 0) return;
    const c = ctx.rhythm.clock(); song(Math.ceil((c.m - c.t0) / c.spb / 4) * 4, true);
  });
  ctx.bossTricks = api;
  return api;
}

// The count: big words over your crosshair (they hang on ctx.view like the rest of the HUD), and a glow on the ship that grows with it.
// The pictures are painted once, so a word costs nothing to change.
function createCount(ctx, V, scene) {
  const DEG = Math.PI / 180, dist = CONFIG.weapons.convergence, wide = 2 * dist * Math.tan(V.wideDeg / 2 * DEG), tex = {};
  const paint = (word, color, px) => {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160; const g = cv.getContext('2d');
    g.font = `900 italic ${px}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = 16; g.strokeStyle = '#1a0a08'; g.strokeText(word, 256, 84, 490); g.fillStyle = color; g.fillText(word, 256, 84, 490);
    tex[word] = new THREE.CanvasTexture(cv);
  };
  for (const w of ['2', '3', '4']) paint(w, V.color, 150);
  paint('GET READY', V.color, 76); paint('DODGE!', '#ff5a3a', 120); paint('HIT IT NOW', V.openColor, 76);
  const quiet = CONFIG.run.bossTricks.silence; paint('KEEP THE BEAT', quiet.color, 62); for (const w of ['3 PERFECTS', '2 PERFECTS', '1 PERFECT']) paint(w, quiet.color, 72); paint('STUNNED!', V.openColor, 100);
  const base = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false };
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex['2'], ...base })); sign.name = 'volleyCount'; sign.renderOrder = 1002; sign.visible = false;
  sign.position.set(0, dist * Math.tan(V.upDeg * DEG), -dist); ctx.view.add(sign);
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(0.4, 'rgba(255,255,255,0.35)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), ...base, depthTest: true, blending: THREE.AdditiveBlending })); glow.name = 'volleyGlow'; glow.visible = false; scene.add(glow);
  const size = { 'GET READY': 0.25, 2: 0.45, 3: 0.7, 4: 1, 'DODGE!': 1.4, 'HIT IT NOW': 0.5, 'STUNNED!': 0.8 };
  return {
    show(word, phase = 0, ship = null) {   // phase = 0..1 since the beat
      sign.visible = !!word; glow.visible = !!word && !!size[word];   // (no size = it says nothing about the ship)
      if (!word) return;
      const pop = Math.exp(-phase * 6), k = 1 + 0.25 * pop;
      sign.material.map = tex[word]; sign.scale.set(wide * k, wide * k * 160 / 512, 1);
      glow.position.copy(ship.position); glow.scale.setScalar(ship.radius * 5 * (size[word] || 1)); glow.material.color.set(word === 'HIT IT NOW' || word === 'STUNNED!' ? V.openColor : V.color); glow.material.opacity = 0.35 + 0.5 * pop;
    },
  };
}
