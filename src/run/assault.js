// ---------------------------------------------------------------------------
// assault.js - the HARDPOINTS mission (design doc phase 8b; a script of run/objectives.js: type 'assault'): crack a station open.
//
//   1 GENERATORS   three shield generators and two gun batteries are bolted to the station's hull. The rest of it is sealed (blue cages).
//   2 WEAK POINTS  the shield is down: two reactor vents open, and more fighters come (script.waves).
//   3 THE CORE     in the station with tunnels it hangs in the middle, and only you go in after it (fighter.inner); on any other
//                  station it is one more part of the hull. A PERFECT shot does more: `perfectCore` x its damage on top.
//   4 GET OUT      the station blows up after `escapeTime` seconds. Win = be `escapeFar` m away from its middle (`escapeFarOpen` if the core
//                  was outside), or live through the blast, which leaves you `blastLeaves` of your hull.
//
// Every part is a ship of the fighter pool that does not fly (CONFIG.classes.list[..].fixed): so your guns, bombs, turrets, the wingmen, the
// radar and the target panel all work on it. fighter.mount pins it to its place on the hull; the places are found by looking at the station
// from outside (findSites), so any station will do.
//   const assault = createAssault(ctx, helpers of the director);   assault.start(cur, s), .update(dt, s), .aims(), .end()
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { FOOT } from '../enemies/stationParts.js';

const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((a) => new THREE.Vector3(...a));
const MOUTH = 420;   // metres from the middle of the tunnel station to the end of a tunnel

export function createAssault(ctx, H) {
  const v = new THREE.Vector3(), n = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  let cur = null, seals = null;

  // Flat, open spots on the station's hull: { pos, normal } in the station's own space.
  function findSites(st, count, ok) {
    const out = [], PL = ctx.planet, R = st.boundR + 40;
    for (let k = 0; k < 1500 && out.length < count; k++) {
      v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
      a.copy(st.center).addScaledVector(v, R); b.copy(st.center).addScaledVector(t1.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5), 160);
      const u = ctx.solids.segmentHit(a, b, n);
      if (u < 0) continue;
      const p = a.clone().lerp(b, u), nn = n.clone().normalize();
      if (nn.dot(v) < 0.2 || (PL && PL.altitude(p) < PL.entryAlt + 200)) continue;
      if (ctx.solids.blocked(a.copy(p).addScaledVector(nn, 26), 17)) continue;               // room above it
      if (ctx.solids.segmentHit(a.copy(p).addScaledVector(nn, 20), b.copy(p).addScaledVector(nn, 260), null) >= 0) continue;   // and open sky
      t1.crossVectors(nn, Math.abs(nn.y) < 0.9 ? UP : AXES[0]).normalize(); t2.crossVectors(nn, t1);
      let flat = true;
      for (const [x, y] of [[9, 0], [-9, 0], [0, 9], [0, -9]]) {
        const q = p.clone().addScaledVector(t1, x).addScaledVector(t2, y);
        if (ctx.solids.segmentHit(a.copy(q).addScaledVector(nn, 5), b.copy(q).addScaledVector(nn, -7), null) < 0) { flat = false; break; }
      }
      const site = { pos: p.sub(st.center).applyQuaternion(st.invQuat), normal: nn.applyQuaternion(st.invQuat) };
      if (flat && ok(site, out, k)) out.push(site);
    }
    return out;
  }
  // The station is drawn (and solid) at its copy nearest to you
  const middle = () => (cur.t > 0.2 && cur.st.mesh ? cur.st.mesh.position : cur.st.center);
  function pin(f, site) {
    const lift = f.cls === 'stcore' && !site.inner ? 17 : FOOT[f.cls], q = new THREE.Quaternion().setFromUnitVectors(UP, site.normal), pos = site.pos.clone().addScaledVector(site.normal, lift);
    f.noRecall = true; f.inner = !!site.inner;
    f.mount = (s) => { if (!cur) return; s.position.copy(pos).applyQuaternion(cur.st.quat).add(middle()); s.quaternion.copy(cur.st.quat).multiply(q); };
    f.mount(f);
  }
  const parts = (role) => ctx.fighters.all.filter((f) => f.active && f.role === role && !f.held), left = (role) => parts(role).filter((f) => !f.dead && !f.out);
  const far = (o, list, d) => list.every((x) => x.pos.distanceTo(o.pos) > d);

  function start(c, s) {
    cur = c; cur.st = ctx.hulks.hulks[0]; cur.stage = 'gens'; cur.boom = 0;
    const inside = CONFIG.station.kind === 'tunnels', relax = (d, k) => d * Math.max(0.15, 1 - k / 1000);
    const gens = parts('gen'), guns = parts('gun');
    const gs = findSites(cur.st, gens.length, (x, got, k) => far(x, got, relax(s.apart, k)));
    const rest = findSites(cur.st, inside ? 2 : 3, (x, got, k) => far(x, [...gs, ...got], relax(s.apart * 0.6, k)));
    const bs = findSites(cur.st, guns.length, (x, got, k) => far(x, [...gs, ...rest], 45) && far(x, got, relax(s.apart, k)) && !far(x, gs, s.gunNear + k * 0.4));   // each battery covers a generator
    cur.vents = rest.slice(0, 2); cur.core = inside ? { pos: new THREE.Vector3(), normal: UP.clone(), inner: true } : rest[2] || rest[0];
    cur.inside = inside;
    gens.forEach((f, i) => pin(f, gs[i] || gs[0])); guns.forEach((f, i) => pin(f, bs[i] || bs[0]));
    cur.waves = s.waves.map((w) => ({ ...w, fired: false }));
    // what is still sealed: a blue cage over each vent and the core
    seals = new THREE.Group(); ctx.scene.add(seals);
    const geo = new THREE.IcosahedronGeometry(1, 1), mat = new THREE.MeshBasicMaterial({ color: 0x5ab8ff, wireframe: true, transparent: true, opacity: 0.55, toneMapped: false, fog: false });
    for (const [site, r, kind] of [...cur.vents.map((x) => [x, 19, 'vent']), [cur.core, 25, 'core']]) { const m = new THREE.Mesh(geo, mat); m.scale.setScalar(r); m.userData = { site, kind }; seals.add(m); }
    H.say('KNOCK OUT THE GENERATORS', '#b98cff', 4);
  }
  function open(group, role, sites) {
    H.releaseGroup(group, 'behind', '');
    parts(role).forEach((f, i) => pin(f, sites[i] || sites[0]));
    for (const m of [...seals.children]) if (m.userData.kind === role) seals.remove(m);
  }
  const flash = (p, k) => ctx.explosions.spawn(p, k);

  function update(dt, s) {
    const mid = middle(), pos = ctx.ship.position, d = pos.distanceTo(mid);
    for (const m of seals.children) { m.position.copy(m.userData.site.pos).applyQuaternion(cur.st.quat).add(mid); m.rotation.y += dt * 0.3; }
    for (const f of ctx.fighters.all) if (f.active && !f.held) f.noRecall = true;
    // pay for every part that goes, whoever got it
    for (const f of ctx.fighters.all) if (f.active && f.mount && f.dead && !f.paid) { f.paid = true; H.award(f.role === 'core' ? s.corePay : s.perPart, f.name); }
    const gens = left('gen').length, vents = left('vent').length, guns = left('gun').length, gunTxt = guns ? `  |  ${guns} batter${guns > 1 ? 'ies' : 'y'}` : '';
    if (cur.stage === 'gens') {
      if (!gens) {
        cur.stage = 'vents'; open('vents', 'vent', cur.vents);
        for (const w of cur.waves) { w.fired = true; H.releaseGroup(w.group, w.from, w.msg); }
        return;
      }
      return H.drawPanel('HARDPOINTS', [`GENERATORS  ${parts('gen').length - gens}/${parts('gen').length}`, ''], 'its shield seals the weak points' + gunTxt);
    }
    if (cur.stage === 'vents') {
      if (!vents) { cur.stage = 'core'; open('core', 'core', [cur.core]); H.say(cur.inside ? 'FLY IN: HIT THE CORE' : 'THE CORE IS OPEN', '#ff9a3a', 4); return; }
      return H.drawPanel('HARDPOINTS', [`WEAK POINTS  ${2 - vents}/2`, ''], 'hit the open vents' + gunTxt);
    }
    if (cur.stage === 'core') {
      const c = left('core')[0];
      if (!c) {
        cur.stage = 'out'; cur.out = s.escapeTime; cur.pop = 0; flash(mid, 5); H.say('GET OUT OF THERE!', '#ff5a4a', 4);
        for (const f of ctx.fighters.all) if (f.active && f.mount && !f.dead) f.hit(99999, f.position, {});   // its last guns go dark
      } else return H.drawPanel('HARDPOINTS', [`CORE ${Math.max(1, Math.round(100 * c.defenses.hullFraction))}%`, ''], (cur.inside && d > 160 ? 'fly in through a tunnel' : 'PERFECT shots hit it harder') + gunTxt);
    }
    // it is going up: explosions run over the hull, faster and faster
    cur.out -= dt; cur.pop -= dt;
    const need = cur.inside ? s.escapeFar : s.escapeFarOpen;
    if (cur.pop <= 0) { cur.pop = 0.15 + 0.5 * cur.out / s.escapeTime; const x = cur.vents.concat(cur.core)[Math.floor(Math.random() * 3)]; v.copy(x.pos).applyQuaternion(cur.st.quat).add(mid).add(a.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(180)); flash(v, 1.5 + Math.random() * 2); }
    if (d >= need || cur.out <= 0) {
      for (let i = 0; i < 6; i++) flash(v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(300).add(mid), 7);
      if (d < need && !ctx.player.dead) { const D = ctx.player.defenses; D.shield = 0; D.hull = Math.max(1, Math.min(D.hull, D.maxHull * s.blastLeaves)); ctx.player.shake = 1; }
      H.say(d >= need ? 'STATION DESTROYED' : 'CAUGHT IN THE BLAST', d >= need ? '#5dff8a' : '#ff9a3a', 4);
      return H.finish('win', '', d >= need ? 'Out in time' : 'Caught in the blast');
    }
    H.drawPanel('GET OUT!', [H.clock(cur.out), `${Math.round(need - d)} m to go`], cur.inside && d < MOUTH ? 'out through any tunnel' : 'fly away from it');
  }
  ctx.entities.on('hit', (e) => { if (cur && cur.script.type === 'assault' && e.perfect && e.target && e.target.role === 'core' && !e.target.dead) e.target.hit(e.damage * cur.script.perfectCore, e.point, { source: ctx.player }); });

  // the tunnel mouth nearest to where you are
  function mouth() {
    let best = null, bd = Infinity;
    for (const x of AXES) { const p = v.copy(x).multiplyScalar(MOUTH).applyQuaternion(cur.st.quat).add(middle()), d = p.distanceTo(ctx.ship.position); if (d < bd && !(ctx.planet && ctx.planet.altitude(p) < ctx.planet.entryAlt + 60)) { bd = d; best = p.clone(); } }
    return best;
  }
  return {
    start, update,
    aims() {
      if (!cur || !cur.st) return [];
      const role = { gens: 'gen', vents: 'vent', core: 'core' }[cur.stage], P = ctx.ship.position, d = P.distanceTo(middle());
      if (!role) return cur.inside && d < MOUTH ? [{ pos: mouth(), label: 'WAY OUT', color: '#5dff8a' }] : [];
      if (role === 'core' && cur.inside && d > MOUTH - 40) return [{ pos: mouth(), label: 'WAY IN', color: '#5dff8a' }];
      const f = left(role).sort((x, y) => x.position.distanceTo(P) - y.position.distanceTo(P))[0];
      return f ? [{ pos: f.position, label: { gen: 'GENERATOR', vent: 'WEAK POINT', core: 'CORE' }[role], color: '#ff8a5a', ship: f }] : [];
    },
    end() {
      if (seals) { ctx.scene.remove(seals); if (seals.children[0]) { seals.children[0].geometry.dispose(); seals.children[0].material.dispose(); } seals = null; }
      for (const f of ctx.fighters.all) { f.mount = null; f.inner = false; f.paid = false; }
      cur = null;
    },
  };
}
