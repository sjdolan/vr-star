// ---------------------------------------------------------------------------
// objectives.js - the mission "director" for campaign missions that are more than a straight dogfight (design doc phase 3).
//
//   ctx.objective = { active, begin(spec), end() }   launchScreen calls begin(spec) right after a mission launches, end() when the menu returns.
//   spec.script = { type, ... } (CONFIG.run.missions[kind].script, see config.js):
//     'duel'   an elite ace: named, tougher; normal last-one-standing rules
//     'waves'  reinforcements arrive on a timer (or after the first kill): AMBUSH (win = clear them all), HOLD THE LINE (win = survive
//              the clock with your corvette alive). The late ships are lobby slots with opts.hold = group name (run/missions.js).
//     'run'    ASTEROID RUN: fly through a dense belt of solid rocks to a beacon while hunters chase you
//     'rings'  RING TIME TRIAL: rings pulse on the beat; pass them all against the clock. Fire ON the beat just after a ring = a short speed boost.
//     'mine'   TIMED MINING: shoot as many ore rocks as you can before the clock runs out (credits per rock)
//   The director ends the mission with ctx.match.conclude('win' | 'lose'): the campaign then pays the node's bonus and what you earned.
//   Credits from the script go through ctx.run.award(amount). A death still ends the run (the usual rule).
// Draws its own small panel (top left of your view): the goal, the clock, a hint arrow and short toasts.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { rockGeometry } from '../world/space.js';
import { createSphereField } from '../world/sphereField.js';

const DEG = Math.PI / 180;
const rand = (a, b) => a + Math.random() * (b - a);
const ACE_NAMES = ['CRESCENDO', 'STACCATO', 'FALSETTO', 'VIBRATO', 'SYNCOPE', 'ARPEGGIO'];

export function createObjectives(ctx, { scene, ship }) {
  const O = CONFIG.run.objectives;
  const api = { active: false, get state() { return cur; }, begin, end, update };
  ctx.objective = api;
  let cur = null;          // the running mission: { script, t, ... }
  let group = null;        // everything the mission added to the scene
  let ownSolids = null;    // an extra solids provider we added (asteroid run)
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3(), tmpQ = new THREE.Quaternion();

  // ---------------- the panel ----------------
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 192;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  const dist = CONFIG.weapons.convergence;
  const panel = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true }));
  const pw = dist * Math.tan(17 * DEG);
  panel.scale.set(pw, pw * 0.375, 1);
  panel.position.set(-dist * Math.tan(14 * DEG), dist * Math.tan(11 * DEG), -dist);
  panel.renderOrder = 1004; panel.visible = false;
  ship.add(panel);
  let toast = null, toastT = 0, panelKey = '';
  const say = (text, color = '#ffd34a', seconds = 3) => { toast = { text, color }; toastT = seconds; panelKey = ''; };
  api.say = say;
  function drawPanel(title, lines, hint) {
    const key = title + '|' + lines.join('|') + '|' + hint + '|' + (toastT > 0 ? toast.text : '');
    if (key === panelKey) return;
    panelKey = key;
    g.clearRect(0, 0, 512, 192);
    g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillStyle = '#35e0ff'; g.font = 'bold 30px system-ui, sans-serif'; g.fillText(title, 10, 24);
    g.fillStyle = '#ffffff'; g.font = 'bold 42px system-ui, sans-serif';
    lines.forEach((ln, i) => g.fillText(ln, 10, 68 + i * 46));
    if (hint) { g.fillStyle = '#9fd8ee'; g.font = 'bold 28px system-ui, sans-serif'; g.fillText(hint, 10, 160); }
    if (toastT > 0) { g.fillStyle = toast.color; g.font = 'bold 34px system-ui, sans-serif'; g.fillText(toast.text, 10, 184); }
    tex.needsUpdate = true;
  }
  const clock = (s) => { s = Math.max(0, s); return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };

  // ---------------- helpers ----------------
  const playerTeam = () => ctx.player.team;
  const enemies = () => (ctx.ships || []).filter((s) => s !== ctx.player && !s.out && s.team !== playerTeam());
  const pendingFoes = () => ctx.fighters.all.filter((f) => f.held && f.held.slot.team !== playerTeam());
  const safeAlt = () => (ctx.planet ? ctx.planet.entryAlt + CONFIG.planet.aiMargin + O.altMargin : -Infinity);
  const altOk = (p) => !ctx.planet || ctx.planet.altitude(p) >= safeAlt();
  const clearSpot = (p, r) => altOk(p) && !(ctx.solids && ctx.solids.blocked(p, r));
  const win = () => ctx.match && ctx.match.conclude('win', '');
  function beatPhase() {   // 0..1 since the last beat (0 when the music is not running)
    const c = ctx.rhythm && ctx.rhythm.started ? ctx.rhythm.clock() : null;
    if (!c || !c.started) return 0;
    const p = (c.m - c.t0) / c.spb; return p - Math.floor(p);
  }
  const pulseOf = () => Math.exp(-beatPhase() * 5);
  const award = (n, why) => { if (ctx.run && ctx.run.award) ctx.run.award(n, why); };

  // ---------------- begin / end ----------------
  // ---------------- mission roles for the AI (CONFIG.run.missions[kind].roles; tuning in CONFIG.ai.escort) ----------------
  //   escort: 'ally' | 'foe'   that side's fighters guard their side's ward (its capital ship, else its bomber) and stay with it
  //   focus:  'ally' | 'foe'   that side's fighters go for the OTHER side's ward first
  //   hold:   true             the escort side's ward holds its starting post instead of chasing the fight across the map
  let roles = null;
  const sideOf = (f) => (f.team === playerTeam() ? 'ally' : 'foe');
  function wardOf(side) {
    const ships = ctx.fighters.all.filter((f) => f.active && sideOf(f) === side);
    const L = (f) => CONFIG.classes.list[f.cls] || {};
    return ships.find((f) => f.cls === 'corvette' || L(f).capital) || ships.find((f) => L(f).bomb) || null;
  }
  function assignRole(f) {
    if (!roles || !f.active) return;
    f.guard = null; f.focus = null;
    const side = sideOf(f), ward = roles.wards[side];
    if (f === ward) { if (roles.hold && roles.escort === side) f.guard = roles.post; return; }
    if (roles.escort === side && ward) f.guard = ward;
    if (roles.focus === side) f.focus = roles.wards[side === 'ally' ? 'foe' : 'ally'];
  }
  function applyRoles(r) {
    roles = null;
    if (!r) return;
    roles = { ...r, wards: { ally: wardOf('ally'), foe: wardOf('foe') } }; planClock = 0;
    const w = roles.escort && roles.wards[roles.escort];
    roles.post = w ? { position: w.position.clone(), anchor: true } : null;
    for (const f of ctx.fighters.all) assignRole(f);
  }
  api.roles = () => roles;

  // ---- the attackers' plan: go for the objective (the other side's ward) or tie up an escort? ----
  // Every `every` seconds each attacker scores the ward and each defender (CONFIG.ai.escort.plan) and the squad is shared out:
  //   the ward scores higher the weaker its shields and hull are; a defender scores higher when it is on MY tail (or attacking a
  //   squad mate), when it is close, when it is hurt, and when it sits by the ward (it will intercept anyone going in).
  //   An attacker that is badly hurt keeps away from a capital ship's turrets. Not everyone goes for one escort: past `perEscort`
  //   on one defender the rest go for the ward, and at least one attacker always keeps the pressure on the ward.
  // The pick goes into f.focus (fighter.js chooseTarget favours it; it still hits back at whoever is on its tail).
  let planClock = 0;
  const frac = (d) => (d.shield + d.hull) / Math.max(1, d.maxShield + d.maxHull);
  const aimAt = (s) => (s === ctx.player ? ctx.targeting && ctx.targeting.selected : s.target);
  function plan(dt) {
    if (!roles || !roles.focus) return;
    planClock -= dt;
    if (planClock > 0) return;
    const P = CONFIG.ai.escort.plan;
    planClock = P.every;
    const side = roles.focus, other = side === 'ally' ? 'foe' : 'ally', ward = roles.wards[other];
    const live = (f) => f && !f.dead && !f.out;
    const attackers = ctx.fighters.all.filter((f) => f.active && live(f) && !f.held && sideOf(f) === side && f !== roles.wards[side]);
    if (!attackers.length) return;
    if (!live(ward)) { for (const a of attackers) { a.focus = null; a.plan = null; } return; }
    const defenders = ctx.ships.filter((s) => live(s) && s !== ward && (s === ctx.player ? side === 'foe' : !s.held && sideOf(s) === other));
    const wardScore = P.ward + P.wardShieldsDown * (1 - ward.defenses.shieldFraction) + P.wardHurt * (1 - ward.defenses.hullFraction);
    const opts = [];
    for (const a of attackers) {
      const hurt = frac(a.defenses);
      const dW = a.position.distanceTo(ward.position);
      let uw = wardScore - P.perKm * dW / 1000 - (hurt < P.hurtBelow ? P.hurtAvoidWard : 0) + (a.focus === ward ? P.keep : 0);
      opts.push({ a, t: ward, u: uw });
      for (const e of defenders) {
        const d = a.position.distanceTo(e.position), at = aimAt(e);
        let u = P.escort - P.perKm * d / 1000 + P.hurtTarget * (1 - frac(e.defenses));
        if (at === a && d < P.threatRange) u += P.onMe;                                   // it is on my tail: deal with it
        else if (at && attackers.includes(at) && at.position.distanceTo(e.position) < P.threatRange) u += P.onMate;   // it is on a squad mate
        if (e.position.distanceTo(ward.position) < P.screenRange) u += P.screen;          // it guards the way in
        if (a.focus === e) u += P.keep;
        opts.push({ a, t: e, u });
      }
    }
    // share out: best scores first, each attacker once, at most perEscort on one defender
    opts.sort((x, y) => y.u - x.u);
    const pick = new Map(), onE = new Map();
    for (const o of opts) {
      if (pick.has(o.a)) continue;
      if (o.t !== ward && (onE.get(o.t) || 0) >= P.perEscort) continue;
      pick.set(o.a, o); if (o.t !== ward) onE.set(o.t, (onE.get(o.t) || 0) + 1);
    }
    // keep at least one on the objective (the one it suits best), unless everyone is in a fight for its life
    if (attackers.length >= 2 && ![...pick.values()].some((o) => o.t === ward)) {
      let best = null;
      for (const o of opts) if (o.t === ward && (!best || o.u > best.u) && !(pick.get(o.a).u - o.u > P.onMe * 0.8)) best = o;
      if (best) pick.set(best.a, best);
    }
    for (const [a, o] of pick) { a.focus = o.t; a.plan = o.t === ward ? 'objective' : 'escort'; }
  }

  function begin(spec) {
    cleanup(true);
    applyRoles(spec && spec.roles);
    if (!spec || !spec.script) return;
    const s = spec.script;
    cur = { script: s, spec, t: 0, over: false, done: false };
    group = new THREE.Group(); scene.add(group);
    api.active = true;
    if (ctx.match) ctx.match.scripted = !['duel', 'strike'].includes(s.type);   // (a duel or a strike is a plain last-one-standing fight)
    // threat budget: a share of shields + hull for flagged ships (a crippled destroyer in sector 1; an ace is tougher)
    for (const f of ctx.fighters.all) if (f.active && f.scale) scaleShip(f, f.scale);
    ({ duel: startDuel, strike: startStrike, waves: startWaves, run: startRun, rings: startRings, mine: startMine })[s.type](s);
  }
  function end() { cleanup(false); }
  function cleanup(keepLobby) {
    if (roles && !keepLobby) { for (const f of ctx.fighters.all) { f.guard = null; f.focus = null; f.plan = null; } roles = null; }
    if (!cur && !group) return;
    if (group) { scene.remove(group); group.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); }); group = null; }
    if (ownSolids) { const i = ctx.solids.providers.indexOf(ownSolids); if (i >= 0) ctx.solids.providers.splice(i, 1); ownSolids = null; }
    if (cur && cur.ore) for (const o of cur.ore) { const i = ctx.targets.indexOf(o); if (i >= 0) ctx.targets.splice(i, 1); }
    if (!keepLobby) for (const f of ctx.fighters.all) { f.held = null; f.scale = 0; }
    cur = null; api.active = false; panel.visible = false;
    if (ctx.match) ctx.match.scripted = false;
  }
  function scaleShip(f, k) {
    const d = f.defenses;
    d.maxShield *= k; d.maxHull *= k; d.shield = d.maxShield; d.hull = d.maxHull;
  }
  ctx.entities.on('menuOpen', () => end());

  // ---------------- DUEL (elite ace) ----------------
  function startDuel() {
    const f = enemies().find((s) => s.kind === 'foe');
    cur.name = ACE_NAMES[Math.floor(Math.random() * ACE_NAMES.length)];
    if (f) { f.name = `ACE ${cur.name}`; }
    say(`ACE ${cur.name}`, '#ff9a3a', 4);
  }

  // ---------------- STRIKE (a destroyer, weakened by the sector's threat budget) ----------------
  function startStrike() { cur.target = ctx.fighters.all.find((f) => f.active && f.team !== playerTeam() && CONFIG.classes.list[f.cls].capital) || null; say('DESTROY THE DESTROYER', '#ff8a3a', 4); }
  function updateStrike() {
    const t = cur.target, n = enemies().length;
    drawPanel('DESTROYER STRIKE', [t && !t.out ? `${t.name} ${Math.round(100 * (t.defenses.hull + t.defenses.shield) / (t.defenses.maxHull + t.defenses.maxShield))}%` : 'DESTROYER DOWN', ''], `${n} hostile${n === 1 ? '' : 's'} left`);
  }

  // ---------------- WAVES (ambush, hold the line) ----------------
  function startWaves(s) {
    cur.waves = s.waves.map((w) => ({ ...w, fired: false }));
    cur.kills = 0;
    cur.guard = s.guard ? ctx.fighters.all.find((f) => f.active && f.kind === 'ally' && f.cls === 'corvette') || null : null;
    cur.timeLeft = s.time || 0;
    say(s.intro || '', '#ffd34a', 4);
  }
  ctx.entities.on('enemyDestroyed', () => { if (cur) cur.kills = (cur.kills || 0) + 1; });
  function releaseGroup(name, from, msg) {
    const fs = ctx.fighters.all.filter((f) => f.held && f.held.group === name);
    const cen = from === 'guard' && cur.guard ? cur.guard.position : ctx.ship.position;
    const back = tmp.set(0, 0, 1).applyQuaternion(ctx.ship.quaternion);
    fs.forEach((f, i) => {
      const h = f.held; f.held = null;
      f.configure(h.slot); f.startLives = h.lives; f.lives = h.lives || CONFIG.run.enemyLives; f.out = false;
      if (h.scale) scaleShip(f, h.scale);
      let pos = new THREE.Vector3();
      for (let k = 0; k < 20; k++) {
        if (from === 'behind') pos.copy(cen).addScaledVector(back, O.ambushDistance * rand(0.9, 1.2)).add(tmp2.set(rand(-1, 1), rand(-0.6, 0.6), rand(-1, 1)).multiplyScalar(140 + i * 80));
        else pos.copy(cen).add(tmp2.set(rand(-1, 1), rand(-0.5, 0.5), rand(-1, 1)).normalize().multiplyScalar(O.waveDistance * rand(0.9, 1.2)));
        if (clearSpot(pos, 60)) break;
      }
      if (!ctx.ships.includes(f)) ctx.ships.push(f);
      f.deployAt(pos, cen);
      assignRole(f);
    });
    if (msg) say(msg, '#ff5a4a', 3.5);
    if (fs.length && ctx.rhythm && ctx.rhythm.say) ctx.rhythm.say('', '#ff5a4a');
  }
  function updateWaves(dt, s) {
    for (const w of cur.waves) {
      if (w.fired) continue;
      const byTime = w.at !== undefined && cur.t >= w.at, byKill = w.afterKills !== undefined && cur.kills >= w.afterKills;
      if (byTime || byKill) { w.fired = true; releaseGroup(w.group, w.from || 'behind', w.msg); }
    }
    if (s.win === 'time') {
      cur.timeLeft -= dt;
      if (cur.guard && (cur.guard.out || (cur.guard.dead && !cur.guard.lives))) { say('CORVETTE LOST', '#ff5a4a', 3); return finish('lose'); }
      if (cur.timeLeft <= 0) { say('LINE HELD', '#5dff8a', 3); return finish('win'); }
      const alive = enemies().filter((e) => !e.dead).length;
      drawPanel('HOLD THE LINE', [clock(cur.timeLeft), cur.guard ? `CORVETTE ${Math.round(100 * cur.guard.defenses.hullFraction)}%` : ''], `${alive} hostile${alive === 1 ? '' : 's'} on scope`);
    } else {
      const left = enemies().length + pendingFoes().length;
      if (left === 0) return finish('win');
      const waiting = cur.waves.some((w) => !w.fired);
      drawPanel(s.title || 'AMBUSH', [`${left} hostile${left === 1 ? '' : 's'}`], waiting ? 'stay sharp: more may come' : '');
    }
  }
  function finish(outcome) { if (cur.over) return; cur.over = true; if (ctx.match) ctx.match.conclude(outcome, ''); }

  // ---------------- ASTEROID RUN ----------------
  // Three beacons in a chain. The first lies BEYOND the hunters (head for where they are, and go a good way past them); the next two bend away from there.
  function startRun(s) {
    const start = ctx.ship.position.clone();
    const foes = enemies().map((e) => e.position.clone());
    const foeCen = foes.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, foes.length));
    const toFoes = foes.length ? foeCen.clone().sub(start) : tmp.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion).clone().multiplyScalar(s.distance);
    const foeDist = toFoes.length(), base = toFoes.clone().normalize();
    const leg1 = Math.max(s.distance, foeDist + s.pastFoes);
    const okLeg = (from, d, len) => { const e = from.clone().addScaledVector(d, len); return altOk(e) && altOk(from.clone().addScaledVector(d, len / 2)) && clearSpot(e, 200); };
    let dir = null;
    for (let k = 0; k < 40 && !dir; k++) {
      const d = k === 0 ? base.clone() : base.clone().add(new THREE.Vector3(rand(-1, 1), rand(-0.5, 0.5), rand(-1, 1)).multiplyScalar(0.05 * k)).normalize();   // small tilts if the straight line is no good
      if (okLeg(start, d, leg1) && altOk(start.clone().addScaledVector(d, foeDist))) dir = d;
    }
    dir = dir || base;
    const pts = [start, start.clone().addScaledVector(dir, leg1)], dirs = [dir];
    for (let b = 1; b < s.beacons; b++) {   // the later beacons: bend 40-70 degrees away, alternating sides
      const from = pts[pts.length - 1], prev = dirs[dirs.length - 1], side = b % 2 ? 1 : -1;
      let nd = null;
      for (let k = 0; k < 60 && !nd; k++) {
        const yaw = side * rand(40, 70) * DEG * (k > 30 ? -1 : 1), pitch = rand(-18, 18) * DEG;
        const d = prev.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).applyAxisAngle(new THREE.Vector3().crossVectors(prev, new THREE.Vector3(0, 1, 0)).normalize(), pitch).normalize();
        if (okLeg(from, d, s.legLater)) nd = d;
      }
      nd = nd || prev.clone();
      dirs.push(nd); pts.push(from.clone().addScaledVector(nd, s.legLater));
    }
    cur.start = start; cur.beacons = []; cur.nextB = 0;
    // the belt: solid rocks scattered along every leg, never closer to each other than a ship can slip through
    const segs = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const dv = pts[i + 1].clone().sub(pts[i]), len = dv.length(), dn = dv.clone().normalize();
      const a1 = new THREE.Vector3().crossVectors(dn, new THREE.Vector3(0, 1, 0)); if (a1.lengthSq() < 0.01) a1.set(1, 0, 0); a1.normalize();
      segs.push({ from: pts[i], dn, len, a1, a2: new THREE.Vector3().crossVectors(dn, a1).normalize() });
    }
    const total = segs.reduce((a, x) => a + x.len, 0), rocks = [];
    for (let tries = 0; tries < s.rocks * 40 && rocks.length < s.rocks; tries++) {
      let pick = Math.random() * total, sg = segs[0];
      for (const x of segs) { if (pick < x.len) { sg = x; break; } pick -= x.len; }
      const u = rand(i0(sg, s.beltStart), sg.len - s.beltEnd), rr = Math.sqrt(Math.random()) * s.beltRadius, ang = rand(0, 6.283);
      const pos = sg.from.clone().addScaledVector(sg.dn, u).addScaledVector(sg.a1, Math.cos(ang) * rr).addScaledVector(sg.a2, Math.sin(ang) * rr);
      const scale = rand(s.rockMin, s.rockMax), radius = scale * CONFIG.asteroids.solidRadius;
      if (!clearSpot(pos, radius + 25) || !altOk(pos) || foes.some((f) => f.distanceTo(pos) < radius + 160) || pts.slice(1).some((q) => q.distanceTo(pos) < radius + s.goalRadius * 3)) continue;   // never on a hunter's start or a beacon
      if (rocks.some((r) => r.pos.distanceTo(pos) < r.radius + radius + s.gap)) continue;
      rocks.push({ pos, scale, radius, quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6))) });
    }
    const ice = CONFIG.asteroids.style === 'ice';
    const geo = rockGeometry(ice);
    const mat = ice ? new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 70, specular: 0x8fb4d0, emissive: 0x15304a }) : new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, rocks.length)); mesh.frustumCulled = false;
    const dummy = new THREE.Object3D(), col = new THREE.Color(), A = CONFIG.asteroids;
    rocks.forEach((r, i) => { dummy.position.copy(r.pos); dummy.quaternion.copy(r.quat); dummy.scale.setScalar(r.scale); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); mesh.setColorAt(i, col.setHSL(A.color[0], A.color[1], A.color[2] + Math.random() * A.color[3])); });
    group.add(mesh);
    ownSolids = createSphereField(rocks, 1e8, CONFIG.asteroids.damageScale);
    ctx.solids.providers.push(ownSolids);
    cur.rockCount = rocks.length;
    for (let i = 1; i < pts.length; i++) {
      const bc = makeRing(s.goalRadius, 0x5dff8a, 4);
      bc.group.position.copy(pts[i]); bc.group.lookAt(pts[i - 1]); bc.pos = pts[i];
      group.add(bc.group); cur.beacons.push(bc);
    }
    cur.goal = pts[pts.length - 1];
    cur.marker = makeMarker('#5dff8a'); group.add(cur.marker);
    say(`REACH ${s.beacons} BEACONS`, '#5dff8a', 4);
  }
  const i0 = (sg, v) => (sg.from === ctx.objective.state.start ? v : 120);   // (the first leg starts clear of you; later legs just past the beacon)
  function updateRun(dt, s) {
    const B = cur.beacons, p = ctx.ship.position;
    const nb = B[cur.nextB], d = p.distanceTo(nb.pos), pulse = pulseOf();
    B.forEach((bc, i) => { bc.setColor(i === cur.nextB ? 0x5dff8a : 0x35e0ff); bc.pulse(i === cur.nextB ? pulse : 0.2, i === cur.nextB ? 1 : 0.4); bc.mat.opacity = i < cur.nextB ? 0.15 : 1; });
    cur.marker.position.copy(nb.pos); markerScale(cur.marker);
    if (d < s.goalRadius * 1.6) {
      cur.nextB++;
      if (cur.nextB >= B.length) { say('ALL BEACONS!', '#5dff8a', 3); return finish('win'); }
      say(`BEACON ${cur.nextB}/${B.length}`, '#5dff8a', 2);
      return;
    }
    const n = enemies().length;
    drawPanel('ASTEROID RUN', [`BEACON ${cur.nextB + 1}/${B.length}`, `${(d / 1000).toFixed(2)} km`], `${n} hunter${n === 1 ? '' : 's'} chasing  |  ${aimHint(nb.pos)}`);
  }

  // ---------------- rings & markers (shared) ----------------
  function makeRing(radius, color, thick = 1.6) {
    const gr = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false, fog: false, transparent: true });
    const torus = new THREE.Mesh(new THREE.TorusGeometry(radius, thick, 10, 56), mat);
    const discMat = new THREE.MeshBasicMaterial({ color, toneMapped: false, fog: false, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), discMat);
    gr.add(torus, disc);
    const base = new THREE.Color(color), white = new THREE.Color(0xffffff), c = new THREE.Color();
    return {
      group: gr, radius, mat, discMat,
      // pulse 0..1 (1 on the beat): brighter and a touch fatter
      pulse(p, strength) { c.copy(base).lerp(white, p * 0.7 * strength); mat.color.copy(c); discMat.opacity = (0.07 + 0.16 * p) * strength; torus.scale.setScalar(1 + 0.025 * p * strength); },
      setColor(hex) { base.set(hex); },
    };
  }
  const markerTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.strokeStyle = '#fff'; x.lineWidth = 6; x.beginPath(); x.moveTo(32, 6); x.lineTo(58, 32); x.lineTo(32, 58); x.lineTo(6, 32); x.closePath(); x.stroke(); return new THREE.CanvasTexture(c); })();
  function makeMarker(color) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTex, color, depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true }));
    sp.renderOrder = 997; return sp;
  }
  function markerScale(sp) { const d = sp.position.distanceTo(ctx.ship.position); sp.visible = d > 60; sp.scale.setScalar(d * Math.tan(2.2 * DEG)); }
  // "turn left / up" style hint for something off to the side
  function aimHint(p) {
    tmp3.copy(p).sub(ctx.ship.position); tmpQ.copy(ctx.ship.quaternion).invert(); tmp3.applyQuaternion(tmpQ);
    const yaw = Math.atan2(tmp3.x, -tmp3.z) / DEG, pitch = Math.atan2(tmp3.y, Math.hypot(tmp3.x, tmp3.z)) / DEG;
    if (Math.abs(yaw) < 12 && Math.abs(pitch) < 12) return 'dead ahead';
    return `${Math.abs(yaw) >= 12 ? (yaw > 0 ? 'right' : 'left') : ''} ${Math.abs(pitch) >= 12 ? (pitch > 0 ? 'up' : 'down') : ''}`.trim();
  }

  // ---------------- RING TIME TRIAL ----------------
  function startRings(s) {
    const P = ctx.ship.position;
    let pos = P.clone(), dir = tmp.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion).clone();
    const rings = [];
    let pathLen = 0;
    // a dip into the planet's upper atmosphere: a few rings inside the ATMOSPHERIC ENTRY zone but above the burn zone (planet maps only)
    const PL = ctx.planet && CONFIG.planet.kind === 'planet' ? CONFIG.planet : null;
    const dipFrom = Math.floor(s.count * 0.55), dipAlt = PL ? PL.entryAlt - 80 : 0;
    const upV = new THREE.Vector3();
    const ringAltOk = (q) => !ctx.planet || ctx.planet.altitude(q) >= (PL ? PL.entryAlt + 120 : safeAlt());
    for (let i = 0; i < s.count; i++) {
      const dip = !!PL && i >= dipFrom && i < dipFrom + (s.dipRings || 0);
      const radius = s.radiusStart + (s.radiusEnd - s.radiusStart) * (s.count > 1 ? i / (s.count - 1) : 0);
      let best = null, bestScore = -1;
      for (let k = 0; k < 60; k++) {
        const leg = rand(s.legMin, s.legMax), spread = (k < 24 ? 55 : 120) * DEG;
        tmp2.set(rand(-1, 1), rand(-0.6, 0.6), rand(-1, 1)).normalize();
        const d = dir.clone().multiplyScalar(2.2).add(tmp2.multiplyScalar(spread / 1.2)).normalize();
        const cand = pos.clone().addScaledVector(d, leg);
        if (dip) { ctx.planet.up(cand, upV); cand.addScaledVector(upV, dipAlt - ctx.planet.altitude(cand)); }   // drop to the dip height
        if (dip ? (ctx.solids.blocked(cand, radius + 30) || ctx.planet.altitude(cand) < PL.damageAlt + 100) : (!ringAltOk(cand) || ctx.solids.blocked(cand, radius + 30))) continue;
        if (ctx.planet && ctx.planet.altitude(pos.clone().lerp(cand, 0.5)) < (PL ? PL.damageAlt + 80 : -Infinity)) continue;   // the way there stays out of the burn zone
        if (ctx.solids.segmentHit(pos, cand, null) >= 0) continue;
        if (rings.some((r) => r.pos.distanceTo(cand) < s.minGap)) continue;
        // tight gaps: spots with rock, hull or station close by score best
        const near = ctx.solids.blocked(cand, radius + 110) ? 1 : 0, nearer = ctx.solids.blocked(cand, radius + 50) ? 1 : 0;
        const score = (near * 0.6 + nearer * 1) * (s.nearBias || 1) + Math.random() * 0.8;   // tight gaps: spots with rock, hull or station close by win
        if (score > bestScore) { bestScore = score; best = { cand, d }; }
      }
      if (!best) { const d = dir.clone(); best = { cand: pos.clone().addScaledVector(d, 450), d }; }
      const ring = makeRing(radius, 0x35e0ff);
      ring.pos = best.cand; ring.index = i; ring.state = 'wait'; ring.fade = 0; ring.dip = dip;
      ring.normal = best.cand.clone().sub(pos).normalize();
      ring.group.position.copy(ring.pos); ring.group.lookAt(ring.pos.clone().add(ring.normal));
      pathLen += pos.distanceTo(best.cand);
      group.add(ring.group);
      rings.push(ring);
      dir = best.d.clone(); pos = best.cand;
    }
    cur.rings = rings; cur.next = 0; cur.passed = 0; cur.prev = P.clone();
    cur.par = pathLen / s.parSpeed + s.startAllow; cur.limit = cur.par * s.limitMul;
    cur.boostWindow = 0; cur.boostUsed = true; cur.boosts = 0;
    cur.marker = makeMarker('#ff5cf0'); group.add(cur.marker);
    say('FLY THE RINGS', '#35e0ff', 4);
  }
  ctx.entities.on('fire', (e) => {
    if (!cur || cur.script.type !== 'rings' || !e.heavy || cur.boostWindow <= 0 || cur.boostUsed) return;
    cur.boostUsed = true; cur.boosts++;
    const fl = ctx.flight.state, S = cur.script;
    tmp.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion);
    fl.impulse.addScaledVector(tmp, e.perfect ? S.boostPerfect : S.boost);
    say(e.perfect ? 'PERFECT BOOST!' : 'BOOST!', '#ff5cf0', 1.6);
  });
  function updateRings(dt, s) {
    const R = cur.rings, pos = ctx.ship.position;
    cur.boostWindow -= dt;
    const pulse = pulseOf();
    for (const r of R) {
      if (r.state === 'done') { r.fade -= dt; r.mat.opacity = Math.max(0, r.fade / 2); r.discMat.opacity = 0; r.group.visible = r.fade > 0; continue; }
      const isNext = r.index === cur.next;
      r.setColor(isNext ? 0xff5cf0 : r.dip ? 0xff9a3a : 0x35e0ff);
      r.pulse(isNext ? pulse : pulse * 0.4, isNext ? 1 : 0.5);
      r.mat.opacity = isNext ? 1 : 0.55;
    }
    const nx = R[cur.next];
    if (nx) {
      cur.marker.position.copy(nx.pos); markerScale(cur.marker);
      // did we cross its plane inside the ring this frame?
      const sp = tmp.copy(cur.prev).sub(nx.pos).dot(nx.normal), sc = tmp2.copy(pos).sub(nx.pos).dot(nx.normal);
      if ((sp < 0) !== (sc < 0)) {
        const u = sp / (sp - sc);
        tmp3.copy(cur.prev).lerp(pos, u).sub(nx.pos);
        if (tmp3.length() <= nx.radius + 6) {
          nx.state = 'done'; nx.fade = 2; cur.next++; cur.passed++;
          cur.boostWindow = s.boostWindow; cur.boostUsed = false;
          award(s.perRing, 'ring');
          say(nx.dip && !R[cur.next - 2 >= 0 ? cur.next - 2 : 0].dip ? 'ATMOSPHERE DIP' : `RING ${cur.passed}/${R.length}`, nx.dip ? '#ff9a3a' : '#35e0ff', 1.2);
        } else if (tmp3.length() <= nx.radius * 3) say('MISSED: come round', '#ff9a3a', 1.5);
      }
    }
    cur.prev.copy(pos);
    const left = cur.limit - cur.t;
    if (cur.next >= R.length) {
      const medal = cur.t <= cur.par ? ['GOLD', s.gold] : cur.t <= cur.par * s.silverMul ? ['SILVER', s.silver] : ['BRONZE', s.bronze];
      award(medal[1], medal[0]);
      say(`${medal[0]}  ${clock(cur.t)}`, '#ffd34a', 4);
      return finish('win');
    }
    if (left <= 0) { say('TIME UP', '#ff9a3a', 3); return finish('win'); }
    drawPanel('RING TRIAL', [`${cur.passed}/${R.length}  ${clock(left)}`, ''], `${Math.round(nx.pos.distanceTo(pos))} m: ${aimHint(nx.pos)}` + (cur.boostWindow > 0 && !cur.boostUsed ? '  FIRE ON THE BEAT!' : `   par ${clock(cur.par)}`));
  }

  // ---------------- TIMED MINING ----------------
  function startMine(s) {
    const c0 = ctx.ship.position.clone().addScaledVector(tmp.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion), s.centreAhead);
    const ice = CONFIG.asteroids.style === 'ice';
    const geo = rockGeometry(ice);
    const ore = [];
    for (let tries = 0; tries < s.count * 40 && ore.length < s.count; tries++) {
      const p = c0.clone().add(tmp2.set(rand(-1, 1), rand(-0.7, 0.7), rand(-1, 1)).normalize().multiplyScalar(rand(s.minDist, s.maxDist)));
      const r = rand(s.rockMin, s.rockMax);
      if (!clearSpot(p, r + 30) || ore.some((o) => o.position.distanceTo(p) < o.radius + r + 60)) continue;
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xffc860, emissive: 0x5a3a08 });
      const mesh = new THREE.Mesh(geo, mat); mesh.position.copy(p); mesh.scale.setScalar(r / CONFIG.asteroids.solidRadius);
      mesh.quaternion.setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)));
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTex, color: 0xffd34a, depthTest: true, depthWrite: false, toneMapped: false, fog: false, transparent: true, blending: THREE.AdditiveBlending }));
      glow.position.copy(p); glow.scale.setScalar(r * 3.2);
      group.add(mesh, glow);
      const rock = {
        ore: true, name: 'ORE', position: mesh.position, radius: r * 1.05, dead: false, maxHealth: Math.round(r * s.hpPerMetre), health: Math.round(r * s.hpPerMetre),
        velocity: new THREE.Vector3(), mesh, glow, value: Math.round(r * s.valuePerMetre), lastPerfect: false, spin: new THREE.Vector3(rand(-0.3, 0.3), rand(-0.3, 0.3), rand(-0.3, 0.3)),
        setSelected() {},
        hit(dmg) { if (rock.dead) return; rock.health -= dmg; mat.emissive.setScalar(0.7); setTimeout(() => mat.emissive.set(0x5a3a08), 90); if (rock.health <= 0) crack(rock); },
      };
      ore.push(rock); ctx.targets.push(rock);
    }
    cur.ore = ore; cur.mined = 0; cur.gain = 0; cur.timeLeft = s.time; cur.total = ore.length;
    say('MINE THE ORE', '#ffd34a', 4);
  }
  ctx.entities.on('hit', (e) => { if (e.target && e.target.ore) e.target.lastPerfect = !!e.perfect; });
  function crack(rock) {
    rock.dead = true; rock.mesh.visible = false; rock.glow.visible = false;
    ctx.explosions.spawn(rock.position, 0.9 + rock.radius / 40);
    const v = Math.round(rock.value * (rock.lastPerfect ? cur.script.perfectMult : 1));
    cur.mined++; cur.gain += v; award(v, 'ore');
    say(`+${v}${rock.lastPerfect ? ' PERFECT' : ''}`, '#ffd34a', 1.2);
    const i = ctx.targets.indexOf(rock); if (i >= 0) ctx.targets.splice(i, 1);
  }
  function updateMine(dt, s) {
    cur.timeLeft -= dt;
    const p = pulseOf();
    for (const o of cur.ore) {
      if (o.dead) continue;
      o.mesh.rotation.x += o.spin.x * dt; o.mesh.rotation.y += o.spin.y * dt;
      o.glow.material.opacity = 0.35 + 0.5 * p;
    }
    const left = cur.ore.filter((o) => !o.dead);
    if (!left.length) { award(s.clearBonus, 'clear'); say('FIELD CLEARED', '#5dff8a', 3); return finish('win'); }
    if (cur.timeLeft <= 0) { say('TIME UP', '#ff9a3a', 3); return finish('win'); }
    let near = null, nd = 1e9;
    for (const o of left) { const d = o.position.distanceTo(ctx.ship.position); if (d < nd) { nd = d; near = o; } }
    drawPanel('MINING', [clock(cur.timeLeft), `${cur.mined}/${cur.total}   \u00a2${cur.gain}`], near ? `nearest ${Math.round(nd)} m: ${aimHint(near.position)}` : '');
  }

  // ---------------- per frame ----------------
  function update(dt) {
    if (roles && ctx.game && ctx.game.state === 'playing' && ctx.match && ctx.match.active && !ctx.match.over) plan(dt);
    if (!cur || !ctx.game || ctx.game.state !== 'playing' || !ctx.match || !ctx.match.active) { panel.visible = false; return; }
    if (cur.over) { panel.visible = false; return; }
    cur.t += dt;
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) panelKey = ''; }
    panel.visible = true;
    const s = cur.script;
    ({ duel: updateDuel, strike: updateStrike, waves: updateWaves, run: updateRun, rings: updateRings, mine: updateMine })[s.type](dt, s);
  }
  function updateDuel() {
    const n = enemies().length;
    drawPanel('ELITE DUEL', [cur.name ? `ACE ${cur.name}` : 'ACE', ''], n ? '' : '');
  }
  return api;
}
