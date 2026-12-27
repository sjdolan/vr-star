// ---------------------------------------------------------------------------
// tutorial.js - the short flying lesson (title screen > TUTORIAL). A mission script like the ones in objectives.js (type 'tutorial'),
// flown alone, in Rhythm mode, on an open map. You cannot be hurt. The steps, each one waiting until you have done it:
//   listen (just hear the beat) > fire on the beat > steer through rings > boost through a ring > slide through rings on the thrusters >
//   shoot rocks > jam the guns on purpose (two misses) > drift: engine off, turn round and shoot the rock behind you > reverse >
//   shoot down one easy fighter (which pulls the drift trick on you once) > eject, and be fetched by a friend (ship/eject.js).
// The words are on a big card above the crosshair, with the controls of whatever you are playing on. Numbers in CONFIG.tutorial.
//
//   createTutorial(ctx, ship, kit): kit = the parts it borrows from objectives.js. Returns { start, update, end, aims }.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { bindings, pressWords } from '../input/bindings.js';

const DEG = Math.PI / 180;

export function createTutorial(ctx, ship, kit) {
  const T = CONFIG.tutorial;
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), q = new THREE.Quaternion();

  // ---------------- the card ----------------
  const W = 1024, H = 300;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const dist = CONFIG.weapons.convergence;
  const card = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true }));
  const cw = 2 * dist * Math.tan(T.cardDeg / 2 * DEG);
  card.scale.set(cw, cw * H / W, 1); card.position.set(0, dist * Math.tan(T.cardUpDeg * DEG), -dist);
  card.renderOrder = 1004; card.visible = false;
  ship.add(card);
  let key = '';
  function write(title, lines, count) {
    const k = [title, ...lines, count].join('|');
    if (k === key) return;
    key = k;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(8,6,28,0.72)'; g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 26); g.fill();
    g.strokeStyle = '#5dff8a'; g.lineWidth = 4; g.stroke();
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillStyle = '#5dff8a'; g.font = 'bold 52px system-ui, "Segoe UI", sans-serif'; g.fillText(title, 36, 56);
    if (count) { g.textAlign = 'right'; g.fillStyle = '#ffffff'; g.fillText(count, W - 36, 56); g.textAlign = 'left'; }
    g.fillStyle = '#ffffff';
    lines.forEach((ln, i) => {
      let px = 42; do g.font = `${px}px system-ui, "Segoe UI", sans-serif`; while (g.measureText(ln).width > W - 72 && --px > 24);
      g.fillText(ln, 36, 132 + i * 60);
    });
    tex.needsUpdate = true;
  }

  // What to call the controls: the headset's, or the keyboard's and the Xbox pad's.
  function words() {
    if (!ctx.controls.vr) {
      const say = (a) => bindings.say('pad', a), other = bindings.option('pad', 'swap') ? 'right' : 'left', steer = other === 'left' ? 'right' : 'left';
      return { fire: `Press F (pad: ${say('fire')})`, steer: `Arrow keys steer, W is faster (pad: ${steer} and ${other} stick).`, boost: `Hold Space (pad: ${say('boost')})`, target: `T picks a target (pad: ${say('target')}).`,
        side: `Hold L or J (pad: ${say('slideR')} or ${say('slideL')}).`, lift: `Hold I or K (pad: ${say('slideU')} or ${say('slideD')}).`, eject: ['Hold Backspace for a second', '(pad: hold LB and RB together).'], drift: `V (pad: ${say('drift')})`, back: `Hold S (pad: ${other} stick back)` };
    }
    const id = bindings.vr, say = (a) => bindings.say(id, a), swap = bindings.option(id, 'swap');
    const w = { fire: pressWords(id, 'fire'), boost: `Hold the ${say('boost')}`.replace(/the ([ABXY])$/, '$1'), target: `${pressWords(id, 'target')} for a target.`, drift: say('drift'),
      eject: ['Reach for the striped handle between your knees,', 'squeeze the grip and pull it up.'] };
    if (id === 'hands') {
      const S = swap ? 'Right' : 'Left';
      return { ...w, steer: 'Hold the triggers to grip the stick and the throttle.', side: `${S} thumbstick: right or left.`, lift: `${S} thumbstick: forward is up, back is down.`, back: 'Pull the throttle back past the click' };
    }
    return { ...w, steer: swap ? 'Left stick steers, right stick up is faster.' : 'Right stick steers, left stick up is faster.', side: `${pressWords(id, 'slideR')}, or the ${say('slideL')}.`.replace(/the ([ABXY])\.$/, '$1.'),
      lift: `Hold ${say('slideU')} for up, ${say('slideD')} for down.`, back: `Pull the ${swap ? 'right' : 'left'} stick back` };
  }

  let cur = null, step = 0, t = 0, n = 0, doneT = 0, rings = [], marker = null, prev = new THREE.Vector3(), jammed = false;
  const live = () => cur && !cur.over;
  ctx.entities.on('fire', (e) => { if (live() && e.heavy && STEPS[step].id === 'fire') n++; });
  ctx.entities.on('playerReturned', (e) => { if (live() && e.pickup) fetched = true; });
  ctx.entities.on('rhythmMiss', (e) => { if (live() && e.bar) jammed = true; });

  // a point `ahead` metres on, turned `yaw` / `pitch` degrees off the way you are facing now
  function spot(ahead, yaw, pitch, out) {
    for (let k = 0; k < 12; k++) {
      const s = k % 2 ? -1 : 1, f = 1 - k * 0.05;   // (something in the way: try the other side, a little nearer)
      q.setFromEuler(new THREE.Euler(pitch * DEG, -yaw * s * DEG, 0, 'YXZ')).premultiply(ctx.ship.quaternion);
      out.set(0, 0, -ahead * f).applyQuaternion(q).add(ctx.ship.position);
      if (kit.clearSpot(out, T.ringRadius + 40) && ctx.solids.segmentHit(ctx.ship.position, out, null) < 0) break;
    }
    return out;
  }
  function putRing(ahead, yaw, pitch) {
    const r = kit.makeRing(T.ringRadius, 0xff5cf0, 3);
    r.pos = spot(ahead, yaw, pitch, new THREE.Vector3());
    r.group.position.copy(r.pos); r.group.lookAt(ctx.ship.position);
    r.normal = r.pos.clone().sub(ctx.ship.position).normalize();
    kit.group().add(r.group); rings = [r]; used = 0; prev.copy(ctx.ship.position);
  }
  // Through the ring, or past it: a miss puts a new one in front of you.
  function ringStep(next) {
    const r = rings[0]; if (!r) { next(); return; }
    const id = STEPS[step].id, ctl = ctx.controls;
    if (id === 'slide' ? Math.abs(ctl.thrustX) > 0.3 || Math.abs(ctl.thrustY) > 0.3 : ctx.flight.state.boosting) used += dtNow;
    r.pulse(kit.pulse(), 1); marker.position.copy(r.pos); kit.markerScale(marker);
    const a = tmp.copy(prev).sub(r.pos).dot(r.normal), b = tmp2.copy(ctx.ship.position).sub(r.pos).dot(r.normal);
    if (a < 0 && b >= 0) {
      const off = tmp.copy(prev).lerp(ctx.ship.position, a / (a - b)).distanceTo(r.pos);
      const need = (id === 'boost' && used < T.boostSeconds) || (id === 'slide' && used < T.slideSeconds);   // (the boost may run out just before the ring)
      kit.group().remove(r.group); rings = [];
      if (off <= r.radius + 8 && !need) { n++; ctx.audio.select(); }
      else if (off <= r.radius + 8) hint = id === 'slide' ? 'Through, but slide into this one.' : 'Through, but hold the boost this time.';
      else hint = 'Just missed. Here is another.';
    } else if (r.pos.distanceTo(ctx.ship.position) > T.ringLost) { kit.group().remove(r.group); rings = []; hint = 'Here is a nearer one.'; }
    prev.copy(ctx.ship.position);
  }
  let hint = '', used = 0;   // (seconds of boost or thrusters since this ring appeared)

  // The drift step: a gold rock behind you, to be shot with the engine off. Shot any other way, or left too far behind: here is another.
  let rock = null, shotIt = false;
  function putRock() { spot(T.driftRock, 180, 0, tmp2); kit.addOre(tmp2.clone(), T.rockRadius); rock = cur.ore[cur.ore.length - 1]; }
  function driftStep() {
    const F = ctx.flight.state;
    if (shotIt) return;
    if (rock.dead) { if (F.drift || F.realigning) { shotIt = true; ctx.audio.select(); } else { hint = 'Good shot, but do it with the engine off.'; putRock(); } }
    else if (rock.position.distanceTo(ctx.ship.position) > T.driftLost) { rock.hit(1e6); hint = 'Too far away. Here is a nearer one.'; putRock(); }
  }
  // The reverse step: fly backwards for a moment, then ahead again.
  let backT = 0;
  // The fight: the trainer cuts its engine and shoots back, once, so you see what the drift is for.
  let shown = false;
  function trainerStep() {
    if (shown || t < T.trickAfter) return;
    const f = ctx.fighters.all.find((s) => s.active && !s.dead && !s.held && s.team !== ctx.player.team);
    if (f && f.startTrick && f.position.distanceTo(ctx.ship.position) < T.trickRange) { shown = true; t = T.trickAfter; f.startTrick('circle', ctx.player); }
  }

  // The ejector seat: out, HELP ME, and into the ship of the friend who comes.
  let fetched = false;
  function ejectLines() {
    const J = ctx.eject;
    if (fetched) return ['You fly their ship now. Your old one is lost.', 'In the campaign only a ship of your own can', 'fetch you, so keep a spare one.'];
    if (!ctx.player.adrift) return ['Ship about to blow up? Get out!', ...words().eject];
    if (J.phase === 'bang' || J.phase === 'drop') return ['Your ship drops away and blows up below you.', ctx.renderer.xr.isPresenting ? 'Look down!' : ''];
    if (J.want === 'help') return ['Your friend drops everything and comes.', 'Look for the green ring.'];
    return ['You are out, with air for ' + CONFIG.eject.oxygen + ' seconds.', 'Nobody shoots at you here.', 'Choose HELP ME on the panel below.'];
  }

  const STEPS = [
    { id: 'listen', title: 'LISTEN', lines: () => ['Feel the beat. The ring around your sight', 'closes on it every time.'], done: () => t > T.listenSeconds },
    { id: 'fire', title: 'FIRE ON THE BEAT', lines: () => [`${words().fire} as the ring closes.`, 'The closer to the beat, the harder you hit.'], count: () => `${Math.min(n, T.shots)}/${T.shots}`, done: () => n >= T.shots },
    { id: 'steer', title: 'STEER', lines: () => ['Fly through the pink rings.', hint || words().steer], count: () => `${n}/${T.rings.length}`,
      update: () => ringStep(() => { if (n < T.rings.length) putRing(...T.rings[n]); }), done: () => n >= T.rings.length },
    { id: 'boost', title: 'BOOST', lines: () => [`${words().boost} and go through the ring.`, hint || 'Boost runs out, then refills by itself.'],
      update: () => ringStep(() => { if (n < 1) putRing(...T.boostRing); }), done: () => n >= 1 },
    { id: 'slide', title: 'SLIDE', lines: () => ['Thrusters push you without turning.', 'Keep your nose straight and slide into the ring.', hint || (n < 1 ? words().side : words().lift)], count: () => `${n}/${T.slideRings.length}`,
      update: () => ringStep(() => { if (n < T.slideRings.length) putRing(...T.slideRings[n]); }), done: () => n >= T.slideRings.length },
    { id: 'rocks', title: 'SHOOT THE GOLD ROCKS', lines: () => ['Put your sight on one and fire on the beat.', words().target], count: () => `${T.rocks.length - rocksLeft()}/${T.rocks.length}`,
      start: () => { for (const [ahead, yaw, pitch] of T.rocks) kit.addOre(spot(ahead, yaw, pitch, new THREE.Vector3()), T.rockRadius); }, done: () => rocksLeft() === 0 },
    { id: 'jam', title: 'DO NOT MASH', lines: () => (jammed ? ['Jammed! Four red dots: wait for the next bar,', 'then the guns work again.'] : ['Two misses in a row jam your guns until the next bar.', 'Try it: fire twice, quickly.']),
      start: () => { jammed = false; }, done: () => (jammed && (doneT += dtNow) > T.jamReadSeconds) || t > T.jamSkipSeconds },
    { id: 'drift', title: 'DRIFT', lines: () => (shotIt ? ['Got it! That is how you shake off a chaser.', `Press ${words().drift} again to switch the engine back on.`]
      : ctx.flight.state.drift ? ['You are still flying the same way.', 'Now turn round and shoot the rock behind you.', hint]
        : [`Press ${words().drift} to cut the engine. You keep flying`, 'the same way while your nose turns freely.', hint]),
      start: () => { shotIt = false; putRock(); }, update: driftStep, done: () => shotIt && !ctx.flight.state.drift },
    { id: 'reverse', title: 'REVERSE', lines: () => (backT > T.reverseSeconds ? ['Now push it forward again.', 'Boost pushes the way your throttle is set.'] : [`${words().back} to fly backwards.`, 'It stops at zero, then beeps: keep pulling.', 'Use it to make a chaser overshoot.']),
      start: () => { backT = 0; }, update: () => { if (ctx.controls.throttle < -0.1 && ctx.flight.state.speed < -10) backT += dtNow; }, done: () => backT > T.reverseSeconds && ctx.controls.throttle > 0.15 },
    { id: 'fight', title: 'YOUR FIRST FIGHT', lines: () => (shown && t < T.trickAfter + 7 ? ['It cut its engine and turned to shoot you!', 'Slide to dodge. You can drift like that too.'] : ['Shoot it down. It moves, so aim for the', 'small yellow marker in front of it.']),
      start: () => { shown = false; kit.release('drill'); }, update: trainerStep, done: () => t > 1 && kit.foesLeft() === 0 },
    { id: 'eject', title: 'EJECT', lines: ejectLines, start: () => { fetched = false; kit.release('friend'); }, done: () => fetched && (doneT += dtNow) > T.fetchedReadSeconds },
  ];
  const rocksLeft = () => (cur.ore || []).filter((o) => !o.dead).length;
  let dtNow = 0;
  function go(i) { step = i; t = 0; n = 0; doneT = 0; hint = ''; rings.forEach((r) => kit.group().remove(r.group)); rings = []; const S = STEPS[i]; if (S && S.start) S.start(); }

  return {
    get step() { return cur ? STEPS[step].id : null; },
    goTo(id) { go(STEPS.findIndex((S) => S.id === id)); },   // (for the tests)
    start(c) { cur = c; cur.ore = []; marker = kit.makeMarker('#ff5cf0'); marker.visible = false; kit.group().add(marker); key = ''; go(0); },
    update(dt) {
      dtNow = dt; t += dt;
      ctx.player.protect = Math.max(ctx.player.protect || 0, 0.5);   // nothing can hurt you here
      const S = STEPS[step];
      if (S.update) S.update();
      marker.visible = marker.visible && rings.length > 0;
      if (S.done()) {
        if (step + 1 < STEPS.length) { ctx.audio.select(); go(step + 1); }
        else {
          try { localStorage.setItem('vrstar.tutorialDone', '1'); } catch (e) { /* fine */ }
          write('WELL FLOWN', ['That is all you need.', 'Next stop: the campaign.'], ''); card.visible = true;
          return kit.finish('win');
        }
      }
      const N = STEPS[step];
      write(`${step + 1}. ${N.title}`, N.lines(), N.count ? N.count() : '');
      card.visible = !(ctx.eject && (ctx.eject.pull > 0.05 || ['pickup', 'boarding'].includes(ctx.eject.phase)));   // (not over the seat's own warning, nor over the ship that pulls up in front of you)
      card.renderOrder = ctx.player.adrift ? 5001 : 1004;      // (out in space only what is drawn on top of everything stays visible: eject.js draw)
    },
    end() { cur = null; rings = []; rock = null; card.visible = false; },
    aims() { const r = rings[0]; if (cur && STEPS[step].id === 'drift' && rock && !rock.dead) return [{ pos: rock.position, label: 'ROCK', color: '#ffd34a' }]; return r ? [{ pos: r.pos, label: 'RING', color: '#ff5cf0' }] : []; },
  };
}
