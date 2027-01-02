// ---------------------------------------------------------------------------
// garage.js - SHIP AND PILOT: the ship your next campaign starts in, its colours and its name, and what you wear (from the Patchbay).
//
//   ctx.openGarage()   shows it; ctx.game.state is 'garage' meanwhile. Back: the Patchbay.
//   Across the top the three ships (only those your rank has opened: run/career.js) and the pilot. On the left what you are changing, a real model in front of the panel,
//   turning; on the right its colours. SIT INSIDE puts you in that cockpit (deck/flightDeck.js tryOn), with the colours on a strip beyond the glass.
//   Left / right along a row of colours puts them on at once; up / down goes to the next row. Enter / A / trigger or a click chooses. Esc / B goes back.
// What can be chosen, and where it is kept: ship/style.js. How it gets on a model: ship/paint.js.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG, shipMarker } from '../config.js';
import { drain } from '../steps.js';
import { createMenuPanel } from '../ui/menuPanel.js';
import { createNameBoard } from '../ui/nameBoard.js';
import { fontsReady } from '../ui/comic.js';
import { shipLabel } from './fleet.js';
import { buildShipModel } from '../enemies/buildShip.js';
import { builtIn } from '../enemies/collectiveModels.js';
import { COCKPIT_PALETTE_NAMES, COCKPIT_PALETTE_LABELS, cockpitSwatch, schemeOf } from '../ship/textures.js';
import { STYLED, SHIP_NAME_MAX, cleanShipName, OUTSIDE, PILOT, style, pick, ownLabel } from '../ship/style.js';
import { wear } from '../ship/paint.js';

const W = 1280, H = 960, W2 = 1280, H2 = 330, X = 620, RW = 620;
const STAGE = { x: 40, y: 236, w: 550, h: 560 };
const GREEN = '#5dff8a', CYAN = '#35e0ff', DIM = '#7fb6d6', VIOLET = '#b59bff', GOLD = '#ffe27a', PINK = '#ff8af0';
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

export function createGarage({ ship, camera, element, ctx, audio, run, fade }) {
  const game = ctx.game, C = CONFIG.run.career, needs = (what) => C.ranks.find((r) => r.unlocks.includes(what));
  let page = 'main', tab = 'talon', sel = 'tab:talon', key = '', up = false, note = null, going = null;   // page: 'main' | 'name' | 'inside'; going = { to, t }: the picture goes dark on the way in or out of a cockpit

  // ---- what you can choose ----
  const open = (cls) => run.career.starters.includes(cls);
  // a row of colours: { id, label, now, list: [{ id, label, colors, locked }], set }
  const outside = (k, label) => ({ id: k, label, now: style.ship(tab)[k], set: (v) => style.setShip(tab, k, v), list: OUTSIDE[k].map((o) => ({ ...o, colors: o.color ? o.colors : [hex(k === 'hull' ? builtIn(tab).hull : builtIn(tab).dark)] })) });
  const inside = () => ({ id: 'cockpit', label: 'COCKPIT', now: schemeOf(style.ship(tab).cockpit), set: (v) => style.setShip(tab, 'cockpit', v), list: COCKPIT_PALETTE_NAMES.map((id) => ({ id, label: id === 'default' ? 'AS BUILT' : COCKPIT_PALETTE_LABELS[id], colors: [cockpitSwatch(id, tab)], locked: !run.career.has('paint:' + id) && needs('paint:' + id) })) });
  const wearing = (k, label) => ({ id: k, label, now: style.pilot[k], set: (v) => style.setPilot(k, v), list: PILOT[k] });
  const LIGHTS = 'STRIPES AND LIGHTS';
  const swatchRows = () => (page === 'inside' ? [inside(), outside('lights', LIGHTS)] : tab === 'pilot'
    ? [{ id: 'body', label: 'BODY', now: ctx.body.mode, set: (v) => { ctx.body.mode = v; }, list: [{ id: 'male', label: 'MALE' }, { id: 'female', label: 'FEMALE' }] }, wearing('cut', 'SUIT'), wearing('suit', 'MAIN COLOUR'), wearing('second', 'SECOND COLOUR'), wearing('piping', 'STRIPES'), wearing('gloves', 'GLOVES AND BOOTS'), wearing('helmet', 'HELMET'), wearing('visor', 'VISOR')]
    : [outside('hull', 'OUTSIDE'), outside('trim', 'DARK PARTS'), outside('lights', LIGHTS), inside()]);

  // every button: rows of { id, r, do, ... }; a colour also has `row` and `opt`
  function rows() {
    if (page === 'name') { const all = board.items(), out = []; for (const b of all) { const l = out[out.length - 1]; if (l && l[0].r.y === b.r.y) l.push(b); else out.push([b]); } return out; }
    const cells = (q, x, y, w, h) => { const n = q.list.length, gap = q.list[0].colors ? 8 : 10, cw = Math.min(q.list[0].colors ? 74 : 300, (w - (n - 1) * gap) / n); return q.list.map((o, i) => ({ id: `${q.id}:${o.id}`, row: q, opt: o, r: { x: x + i * (cw + gap), y, w: cw, h }, do: () => take(q, o) })); };
    if (page === 'inside') {
      const [a, b] = swatchRows();
      return [cells(a, 40, 104, 840, 56), cells(b, 40, 222, 840, 56), [{ id: 'out', label: 'STEP OUT', col: GREEN, r: { x: 940, y: 104, w: 300, h: 174 }, do: () => go(false) }]];
    }
    const cw = (W - 80 - 3 * 18) / 4, tabs = [...STYLED, 'pilot'].map((t, i) => ({ id: 'tab:' + t, tab: t, r: { x: 40 + i * (cw + 18), y: 110, w: cw, h: 100 }, do: () => turnTo(t) }));
    const list = swatchRows(), pilot = tab === 'pilot', y0 = pilot ? 272 : 356, step = pilot ? 68 : 110, h = pilot ? 40 : 62;
    const body = list.map((q, i) => cells(q, X, y0 + i * step, RW, h));
    const low = pilot ? [{ id: 'reset', label: 'STANDARD SUIT', col: DIM, do: () => style.resetPilot() }] : [{ id: 'sit', label: 'SIT INSIDE', col: VIOLET, do: () => go(true) }, { id: 'reset', label: 'AS BUILT', col: DIM, do: () => style.resetShip(tab) }];
    low.push({ id: 'done', label: 'DONE', col: GREEN, do: leave });
    const lw = (W - 80 - (low.length - 1) * 18) / low.length; low.forEach((b, i) => { b.r = { x: 40 + i * (lw + 18), y: 822, w: lw, h: 66 }; });
    return [tabs, ...(pilot ? [] : [[{ id: 'name', label: `NAME: ${ownLabel(tab)}`, sub: style.ship(tab).name ? 'press to change it' : 'press to give it a name of your own', col: CYAN, r: { x: X, y: 238, w: RW, h: 76 }, do: () => { page = 'name'; board.open(style.ship(tab).name || shipLabel(tab).replace(shipMarker(tab) + ' ', '')); sel = 'kA'; } }]]), ...body, low];
  }
  const all = () => rows().flat(), current = () => all().find((b) => b.id === sel) || all()[0];

  // ---- what they do ----
  function take(q, o) { if (o.locked) { note = { text: `${o.label} comes with the rank ${o.locked.name}, at ${o.locked.xp} XP.`, col: GOLD }; return; } q.set(o.id); }
  function turnTo(t) {
    if (t !== 'pilot' && !open(t)) { const r = needs('ship:' + t); note = { text: `The ${shipLabel(t)} opens at ${r.xp} XP, with the rank ${r.name}. You have ${run.career.xp}.`, col: GOLD }; return; }
    tab = t; if (t !== 'pilot') run.career.setStarter(t);
  }
  function hide() { P.mesh.visible = P2.mesh.visible = stage.visible = false; up = false; page = 'main'; going = null; fade.set(0); if (ctx.flightDeck) ctx.flightDeck.tryOn(null); }
  function leave() { hide(); ctx.openPatchbay('ship'); }
  function go(into) { going = { into, t: 0, done: false }; fade.go({ alpha: 1, color: 0x000000, seconds: 0.25 }); }
  function press(b) { audio.start(); audio.select(); note = null; sel = b.id; key = ''; b.do(); }
  function choose(id) { if (id === sel) return; sel = id; note = null; audio.select(); }

  // ---- the panels ----
  const at = (Q, p) => all().find((b) => Q.inR(b.r, p));
  const make = (o, mine) => { const Q = createMenuPanel({ ship, camera, element, ...o, isOpen: () => game.state === 'garage' && !going && mine(), onClick: (p) => { const b = at(Q, p); if (b) press(b); }, onHover: (p) => { const b = at(Q, p); if (b) choose(b.id); } }); return Q; };
  const P = make({ W, H }, () => page !== 'inside'), P2 = make({ W: W2, H: H2, widthDeg: 54, fov: 74 }, () => page === 'inside');
  const board = createNameBoard({ W, x: 40, max: SHIP_NAME_MAX, active: () => game.state === 'garage' && page === 'name', rearm: () => P.rearm(), changed: () => { key = ''; },
    onDone: (typed) => { const n = cleanShipName(typed); style.setShip(tab, 'name', shipLabel(tab) === `${shipMarker(tab)} ${n}` ? '' : n); page = 'main'; sel = 'name'; key = ''; } });

  function swatch(Q, b, on) {
    const { g } = Q, { x, y, w, h } = b.r, chosen = b.opt.id === b.row.now;
    if (!b.opt.colors) { Q.button(b.r, b.opt.label, '', on, chosen ? GREEN : null); if (chosen) { g.strokeStyle = '#1fae4a'; g.lineWidth = 5; g.strokeRect(x + 5, y + 5, w - 10, h - 10); } return; }
    g.fillStyle = '#0d0716'; g.fillRect(x + 4, y + 4, w, h);
    b.opt.colors.forEach((c, i, l) => { g.fillStyle = c; g.fillRect(x, y + h * i / l.length, w, h / l.length + 1); });
    g.lineJoin = 'miter'; g.strokeStyle = '#0d0716'; g.lineWidth = 4; g.strokeRect(x, y, w, h);
    if (b.opt.locked) { g.fillStyle = 'rgba(13,7,22,0.6)'; g.fillRect(x, y, w, h); const cx = x + w / 2, cy = y + h / 2; g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy - 3, 7, Math.PI, 0); g.stroke(); g.fillStyle = '#fff'; g.fillRect(cx - 10, cy - 3, 20, 14); }
    if (chosen) { g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.strokeRect(x + 5, y + 5, w - 10, h - 10); g.strokeStyle = '#0d0716'; g.lineWidth = 2; g.strokeRect(x + 8, y + 8, w - 16, h - 16); }
    if (on) { g.strokeStyle = '#ffe93b'; g.lineWidth = 7; g.strokeRect(x - 3, y - 3, w + 6, h + 6); }
  }
  // the name of a row, and of the colour you are on (or have)
  function named(Q, cells, cur, px, lift) {
    const q = cells[0].row, on = cells.find((b) => b === cur), o = on ? on.opt : q.list.find((x) => x.id === q.now), x = cells[0].r.x, y = cells[0].r.y - lift, w = Q.S.title(q.label, x, y, px, '#ffffff', 'left');
    if (o && o.colors) Q.text(o.label, x + w + 16, y + 1, px * 0.72, on ? '#ffe93b' : '#9fd8ee', 'left', 'normal');
  }
  function draw() {
    const list = rows(), cur = current(), Q = page === 'inside' ? P2 : P, { S, g, text } = Q;
    const k = JSON.stringify([page, tab, cur.id, note, style.ship(tab), style.pilot, board.name, board.fresh, ctx.body.mode, run.career.starter, run.career.xp]); if (k === key) return; key = k;
    S.page('hangar');
    if (page === 'inside') {
      S.panel(20, 20, 890, 290, CYAN);
      S.heading(ownLabel(tab), W2 - 190, 58, 40, 'center', 320, 'white');
      for (const l of list) { if (l[0].row) { named(Q, l, cur, 30, 28); l.forEach((b) => b !== cur && swatch(Q, b, false)); if (l.includes(cur)) swatch(Q, cur, true); } else Q.button(l[0].r, l[0].label, '', l[0] === cur, l[0].col); }
      if (note) S.note(note.text, 465, 296, 20); Q.flush(); return;
    }
    if (page === 'name') {
      S.heading(`NAME YOUR ${shipMarker(tab)}`, 44, 60, 78, 'left', 640, 'pink'); S.note(`It stays ${shipMarker(tab)}: the rest is up to you`, W - 36, 62, 20, 'right', 520); board.draw(Q);
      S.title(shipMarker(tab), 70, 204, 70, '#ffe93b'); list.flat().forEach((b) => Q.button(b.r, b.label, b.sub, b === cur, b.col));
      S.note('Pick the letters, or type them   |   no name: it is called ' + shipLabel(tab) + ' again   |   Esc / B: done', W / 2, 870, 20); Q.flush(); return;
    }
    S.heading('SHIP AND PILOT', 44, 60, 78, 'left', 560, 'pink'); S.note('The ship your next run starts in, and how you both look', W - 36, 62, 20, 'right', 620);
    const s = STAGE; S.panel(s.x, s.y, s.w, s.h, VIOLET); g.save(); g.beginPath(); g.ellipse(s.x + s.w / 2, s.y + s.h * 0.77, s.w * 0.4, s.h * 0.1, 0, 0, 7); g.fillStyle = 'rgba(181,155,255,0.16)'; g.fill(); g.strokeStyle = 'rgba(181,155,255,0.55)'; g.lineWidth = 3; g.stroke(); g.restore();
    S.title(tab === 'pilot' ? ctx.profiles.current.name : ownLabel(tab), s.x + s.w / 2, s.y + 36, 42, '#ffffff', 'center', s.w - 50);
    if (tab === 'pilot') text('In VR you see this suit when you look down. The helmet only shows here.', s.x + s.w / 2, s.y + s.h - 24, S.fit('In VR you see this suit when you look down. The helmet only shows here.', s.w - 40, 18, 'normal'), '#cfe8ff', 'center', 'normal');
    S.panel(X - 16, s.y, RW + 32, s.h, CYAN);
    for (const l of list) {
      if (l[0].row) { named(Q, l, cur, tab === 'pilot' ? 22 : 30, tab === 'pilot' ? 14 : 20); for (const b of l) if (b !== cur) swatch(Q, b, false); if (l.includes(cur)) swatch(Q, cur, true); continue; }
      for (const b of l) {
        if (!b.tab) { Q.button(b.r, b.label, b.sub, b === cur, b.col); continue; }
        const mine = b.tab === 'pilot' || open(b.tab), need = !mine && needs('ship:' + b.tab);
        S.button(b.r, b.tab === 'pilot' ? 'PILOT' : ownLabel(b.tab), { on: b === cur, usable: mine, tint: b.tab === tab ? GREEN : b.tab === 'pilot' ? PINK : VIOLET, px: 48, sub: b.tab === 'pilot' ? 'Your suit and helmet' : need ? `Opens at ${need.xp} XP` : b.tab === run.career.starter ? 'You start in this one' : 'Press to start in it' });
        if (b.tab === tab) { g.fillStyle = '#5dff8a'; g.strokeStyle = '#0d0716'; g.lineWidth = 3; g.beginPath(); const cx = b.r.x + b.r.w / 2; g.moveTo(cx - 20, b.r.y + b.r.h + 2); g.lineTo(cx + 20, b.r.y + b.r.h + 2); g.lineTo(cx, b.r.y + b.r.h + 20); g.closePath(); g.fill(); g.stroke(); }
      }
    }
    S.note(note ? note.text : 'Left / right: try a colour   |   Up / down: next row   |   Enter / A / trigger: choose   |   Esc / B: back   |   or click', W / 2, 918, note ? 24 : 17);
    Q.flush();
  }

  // ---- what you are changing, in front of the panel. Built one at a time the first time you come here ----
  const stage = new THREE.Group(), turn = new THREE.Group(); stage.name = 'garageStage'; stage.visible = false; stage.userData.overlay = true; stage.add(turn); ship.add(stage);
  const shows = {};
  let person = null, helmet = null;
  const jobs = [...STYLED, 'pilot'].map((t) => () => { const o = t === 'pilot' ? pilotModel() : shipModel(t); o.visible = false; turn.add(o); drain(ctx.ink.scanSteps(o)); if (t === 'pilot') dress(); else wear(o, t); shows[t] = o; });
  function fitted(o, reach) { const box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()), k = reach / Math.hypot(s.x, s.z); o.position.sub(c); const g = new THREE.Group(); g.add(o); g.scale.setScalar(k); return g; }   // (its longest way across is 1 when reach = 1)
  const shipModel = (cls) => fitted(buildShipModel(cls, { ally: true, color: CYAN }).root, 1.08);
  function pilotModel() {
    const g = new THREE.Group(), L = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, emissive: 0x1c1d2a, ...o }), add = (geos, mat) => { const m = new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos.map((q) => (q.index ? q.toNonIndexed() : q))) : geos[0], mat); g.add(m); return m; };
    person = ctx.body.portrait(); const skin = L(0xffffff, { vertexColors: true });
    for (const who of ['male', 'female']) person[who].mesh = add([person[who].geo], skin);
    // the helmet: round the place of your eyes
    const shell = (r, ...a) => new THREE.SphereGeometry(r, 28, 18, ...a).scale(0.92, 1.1, 1.1).translate(0, -0.03, 0.075), PI = Math.PI;
    helmet = { shell: add([shell(0.15)], L(0xffffff)), visor: add([shell(0.155, PI * 1.5 - 1.15, 2.3, 1.05, 1.0)], L(0xffffff)), rim: add([shell(0.1525, PI * 1.5 - 1.27, 2.54, 0.95, 1.2)], L(0x22222e)), crest: add([new THREE.TorusGeometry(0.154, 0.009, 6, 24, PI * 1.05).rotateY(-PI / 2).scale(1.8, 1.1, 1.1).translate(0, -0.028, 0.075)], L(0xffffff)),
      ears: add([-1, 1].map((s) => new THREE.CylinderGeometry(0.042, 0.048, 0.03, 16).rotateZ(PI / 2).translate(s * 0.138, -0.02, 0.085)), L(0xffffff)) };
    // a seat, and something to hold
    const box = (x, y, z, w, h, d, rx = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z);
    add([box(0, -0.76, 0.1, 0.44, 0.12, 0.6), box(0, -0.36, 0.46, 0.44, 0.84, 0.1, 0.12), box(0, -0.9, 0.16, 0.24, 0.2, 0.3)], L(0x5a4db4)); add([box(0, 0.06, 0.53, 0.26, 0.16, 0.08, 0.12)], L(0x8f82e6));
    const [l, r] = person.hands; add([new THREE.CylinderGeometry(0.018, 0.022, 0.24, 10).translate(r.x, r.y - 0.06, r.z), new THREE.CylinderGeometry(0.02, 0.02, 0.2, 10).rotateZ(PI / 2).translate(l.x, l.y, l.z)], L(0x2c2963));
    return fitted(g, 0.8);
  }
  function dress() {
    if (!person) return;
    const S = style.pilot, of = (k) => pick(PILOT[k], S[k]).color;
    for (const who of ['male', 'female']) person[who].wear();
    helmet.shell.material.color.set(of('helmet')); helmet.visor.material.color.set(of('visor')); helmet.visor.material.emissive.set(of('visor')).multiplyScalar(0.25); helmet.crest.material.color.set(of('piping')); helmet.ears.material.color.set(of('second'));
  }
  style.on(dress);
  const v = new THREE.Vector3(), eye = new THREE.Vector3();
  function pose(dt, inVR) {
    if (jobs.length) jobs.shift()();
    for (const t in shows) shows[t].visible = t === tab;
    if (person) { const she = ctx.body.mode === 'female'; person.male.mesh.visible = !she; person.female.mesh.visible = she; }
    stage.visible = page === 'main' && !going && !!shows[tab]; if (!stage.visible) return;
    // on the line from your eye to the middle of its frame on the panel, but near enough to stand in front of it (menuPanel.js: the panel counts as 6 m away)
    const m = P.mesh, w = m.scale.x; v.set((STAGE.x + STAGE.w / 2) / W - 0.5, (H / 2 - STAGE.y - STAGE.h * (tab === 'pilot' ? 0.5 : 0.52)) / W, 0).multiplyScalar(w).applyQuaternion(m.quaternion).add(m.position);
    if (inVR) eye.set(0, 0, 0); else eye.copy(camera.position);
    const k = 4.5 / v.distanceTo(eye); stage.position.copy(eye).addScaledVector(v.sub(eye), k); stage.quaternion.copy(m.quaternion);
    stage.scale.setScalar(w * STAGE.w / W * k * 0.93); angle += dt * 0.5; turn.rotation.set(0, 0, 0); turn.rotateX(tab === 'pilot' ? 0.12 : 0.42); turn.rotateY(tab === 'pilot' ? Math.PI + 1.15 * Math.sin(angle) : angle);   // (the pilot turns from side to side: nobody wants to see the back of a chair)
  }
  let angle = Math.PI - 0.7;

  // ---- moving about ----
  function move(dx, dy) {
    const r = rows(), i = Math.max(0, r.findIndex((l) => l.some((b) => b.id === sel))), l = r[i], c = Math.max(0, l.findIndex((b) => b.id === sel));
    if (dx) {
      if (!l[0].row) { if (page === 'inside') return; choose(l[(c + dx + l.length) % l.length].id); return; }
      if (page === 'inside' && c + dx >= l.length) { choose('out'); return; }
      let n = c; do n = (n + dx + l.length) % l.length; while (l[n].opt.locked && n !== c);
      choose(l[n].id); key = ''; l[n].do(); return;
    }
    const to = r[(i + dy + r.length) % r.length], mid = l[c].r.x + l[c].r.w / 2, near = to.reduce((a, b) => (Math.abs(b.r.x + b.r.w / 2 - mid) < Math.abs(a.r.x + a.r.w / 2 - mid) ? b : a));
    choose(((to[0].row && to.find((b) => b.opt.id === b.row.now)) || to.find((b) => b.tab === tab) || near).id);   // (onto the colour it has now)
  }

  fontsReady.then(() => { key = ''; });
  ctx.openGarage = () => {
    game.state = 'garage'; page = 'main'; tab = run.career.starter; sel = 'tab:' + tab; note = going = null; key = ''; up = true; angle = Math.PI - 0.7;
    P.rearm(); P.mesh.visible = true; ctx.entities.emit('menuOpen', {});
  };
  ctx.garage = { mesh: P.mesh, strip: P2.mesh, stage, press: (id) => press(all().find((b) => b.id === id)), get sel() { return current().id; }, get note() { return note; }, get page() { return page; }, get tab() { return tab; }, get ready() { return !jobs.length && !going; }, buttons: () => all().map((b) => ({ id: b.id, label: b.label, rect: b.r })) };   // (for the tests)

  return {
    pointerTargets: [P.pointerTarget, P2.pointerTarget],
    update(dt, inVR) {
      if (game.state !== 'garage') { if (up) hide(); return false; }
      if (going) {   // into the cockpit, or out of it, behind the black
        going.t += dt;
        if (!going.done && going.t > 0.3) {
          going.done = true; page = going.into ? 'inside' : 'main'; sel = going.into ? 'cockpit:' + schemeOf(style.ship(tab).cockpit) : 'sit'; key = '';
          if (ctx.flightDeck) ctx.flightDeck.tryOn(going.into ? tab : null); P.mesh.visible = !going.into; P2.mesh.visible = going.into; P.rearm(); P2.rearm(); fade.go({ alpha: 0, seconds: 0.35 });
        }
        const q = going; if (going.done && going.t > 0.5) going = null; if (!q.done) return true;
      }
      const Q = page === 'inside' ? P2 : P; Q.size(inVR);
      if (!going) {
        const inp = Q.input(ctx.controls, inVR);
        if (inp.back) { audio.select(); if (page === 'inside') go(false); else if (page === 'name') board.done(); else { leave(); return true; } return true; }
        if (inp.x) move(inp.x, 0); else if (inp.y) move(0, inp.y);
        if (inp.ok) { press(current()); if (game.state !== 'garage') return true; }
      }
      draw(); pose(dt, inVR);
      return true;
    },
  };
}
