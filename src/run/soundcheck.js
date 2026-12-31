// ---------------------------------------------------------------------------
// soundcheck.js - SOUNDCHECK, the beat contest behind an UNKNOWN SIGNAL (run/events.js); a script of run/objectives.js: type 'sound'.
//
// No enemies, and your ship is parked. A pirate DJ plays a pattern on the beat with three sounds, and you play it back in the bars after it:
//   fire = a laser zap, boost = a deep whoosh, next target = a bright blip (audio.jam). They are your own buttons, whatever they are bound to.
//   - No music: a metronome clicks on every beat. A big 4, 3, 2, 1 counts you in before the DJ plays, and again before your turn.
//   - After round 1 it waits and asks if you want to hear that round again: FIRE = again (as often as you like, the last try counts), BOOST = carry on.
//   - Never more than one button on a beat, and always on the beat. The rests count too: a press on one costs `stray` of a note.
//   - Three lamps under your sight flash with the DJ's sounds, but not in the rounds marked `blind`: those are played by ear.
//   - A round with a sound you have not used yet starts with a short introduction to it (`introBars`).
//   - Timing grades are the usual ones (CONFIG.rhythm: they follow the mixing deck and your upgrades).
//   - At the end: win from `pass`, else a fail (which costs nothing). ctx.run.contest = { score 0..1, flawless } is what events.js pays by.
//
//   const sound = createSoundcheck(ctx, ship, { finish });   sound.start(cur, s), .update(dt, s), .end()
//   sound.hands(controls)   main.js, before anything else reads the controls: takes the three buttons and keeps the ship still
//   makePattern(round, rand) -> [kind | null] per beat; scoreOf(notes, strays, s) -> { score, flawless }   (pure, for the tests)
// s = CONFIG.run.missions.evSound.script.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { nearestBeat, gradeOf } from '../rhythm/judge.js';
import { bindings } from '../input/bindings.js';

export const SOUNDS = [
  { id: 'fire', name: 'FIRE', color: '#ff5cf0', key: 'F' },
  { id: 'boost', name: 'BOOST', color: '#35e0ff', key: 'SPACE' },
  { id: 'target', name: 'TARGET', color: '#ffd34a', key: 'T' },
];
const DEG = Math.PI / 180;

// One round's pattern: `notes` sounds over 4 * bars beats. The first beat always has one (so you hear where it starts), and every sound of the round is in it.
export function makePattern(round, rand = Math.random) {
  const n = 4 * (round.bars || 1), out = Array(n).fill(null), pick = (l) => l.splice(Math.floor(rand() * l.length), 1)[0];
  const free = Array.from({ length: n - 1 }, (_, i) => i + 1), at = [0];
  while (at.length < Math.min(round.notes, n)) at.push(pick(free));
  const pool = SOUNDS.slice(0, round.sounds).map((x) => x.id), kinds = [...pool];
  while (kinds.length < at.length) kinds.push(pool[Math.floor(rand() * pool.length)]);
  for (const i of at) out[i] = pick(kinds);
  return out;
}
// notes = the result of every beat that had a sound: 'perfect' | 'good' | 'fair' | 'wrong' | 'missed'
export function scoreOf(notes, strays, s) {
  const sum = notes.reduce((a, r) => a + (s.points[r] || 0), 0) - strays * s.stray, score = notes.length ? Math.max(0, sum / notes.length) : 0;
  return { score, flawless: !strays && notes.length > 0 && notes.every((r) => s.points[r]) && score >= s.great };
}

export function createSoundcheck(ctx, ship, H) {
  // ---------------- what you see: a card over your sight, three lamps under it ----------------
  const W = 1024, HH = 300, dist = CONFIG.weapons.convergence, at = (deg) => dist * Math.tan(deg * DEG);
  const screen = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; return { g: cv.getContext('2d'), tex }; };
  const flat = (o) => ({ depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true, ...o });
  const board = new THREE.Group(); board.visible = false; ship.add(board);
  const card = screen(W, HH), names = screen(W, 150);
  const sprite = (s, wDeg, ratio, y) => { const m = new THREE.Sprite(new THREE.SpriteMaterial(flat({ map: s.tex }))); m.scale.set(at(wDeg), at(wDeg) * ratio, 1); m.position.set(0, at(y), -dist); m.renderOrder = 1004; board.add(m); return m; };
  // the count: one big number, right in front of you
  const digit = screen(256, 256), big = sprite(digit, 17, 1, 0); big.renderOrder = 1006; big.visible = false;
  let shownDigit = '';
  function count(n, color) {
    big.visible = n > 0; if (!big.visible || shownDigit === n + color) return; shownDigit = n + color;
    const g = digit.g; g.clearRect(0, 0, 256, 256); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.font = 'bold 220px system-ui, "Segoe UI", sans-serif';
    g.strokeStyle = '#0a0618'; g.lineWidth = 26; g.strokeText(n, 128, 138); g.fillStyle = color; g.fillText(n, 128, 138); digit.tex.needsUpdate = true;
  }
  sprite(card, 40, HH / W, 16); sprite(names, 44, 150 / W, -14.2);
  const disc = new THREE.CircleGeometry(at(2.5), 36), rim = new THREE.RingGeometry(at(2.6), at(3), 36);
  const lamps = SOUNDS.map((x, i) => {
    const mat = new THREE.MeshBasicMaterial(flat({ color: x.color, opacity: 0.12 })), edge = new THREE.MeshBasicMaterial(flat({ color: x.color, opacity: 0.8 }));
    const g = new THREE.Group(); g.position.set(at(12) * (i - 1), at(-8.6), -dist); board.add(g);
    for (const m of [new THREE.Mesh(disc, mat), new THREE.Mesh(rim, edge)]) { m.renderOrder = 1003; g.add(m); }
    return { g, mat, edge, lit: 0 };
  });
  const buttonOf = (x) => (ctx.controls.vr ? bindings.short(bindings.vr, x.id) : `${x.key}  (${bindings.short('pad', x.id)})`);
  function drawNames(count, words) {   // (words: what the buttons do instead, while it asks you something)
    const g = names.g; g.clearRect(0, 0, W, 150); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    SOUNDS.slice(0, count).forEach((x, i) => {
      const px = W / 2 + (i - 1) * W * at(12) / at(44);
      for (const [t, y, size, c] of [[words ? words[i] : x.name, 40, 62, x.color], [buttonOf(x), 108, 46, '#ffffff']]) {
        g.font = `bold ${size}px system-ui, "Segoe UI", sans-serif`; g.strokeStyle = '#0a0618'; g.lineWidth = 14; g.strokeText(t, px, y, 200); g.fillStyle = c; g.fillText(t, px, y, 200);
      }
    });
    names.tex.needsUpdate = true;
  }
  let key = '';
  function write(title, color, line, right, slots) {
    const k = [title, line, right, slots ? slots.join() : ''].join('|'); if (k === key) return; key = k;
    const g = card.g; g.clearRect(0, 0, W, HH);
    g.fillStyle = 'rgba(8,6,28,0.78)'; g.beginPath(); g.roundRect(4, 4, W - 8, HH - 8, 26); g.fill(); g.strokeStyle = color; g.lineWidth = 6; g.stroke();
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = color; g.font = 'bold 74px system-ui, "Segoe UI", sans-serif'; g.fillText(title, 36, 66, 680);
    g.textAlign = 'right'; g.fillStyle = '#ffffff'; g.font = 'bold 40px system-ui, "Segoe UI", sans-serif'; g.fillText(right, W - 36, 66, 260);
    g.textAlign = 'left'; g.font = '50px system-ui, "Segoe UI", sans-serif'; g.fillText(line, 36, 144, W - 72);
    // a box for every beat you have to answer: how it went
    if (slots) slots.forEach((r, i) => {
      const w = 96, x = W / 2 + (i - slots.length / 2) * (w + 14) + 7, good = CON.points[r], c = good ? (r === 'perfect' ? '#ffd34a' : '#7dff6b') : r && r !== 'rest' ? '#ff5a4a' : 'rgba(255,255,255,0.45)';
      g.strokeStyle = c; g.lineWidth = 5; g.beginPath(); g.roundRect(x, 192, w, 76, 14); g.stroke();
      if (good) { g.fillStyle = c; g.fill(); } else if (r && r !== 'rest') { g.beginPath(); g.moveTo(x + 32, 214); g.lineTo(x + w - 32, 246); g.moveTo(x + w - 32, 214); g.lineTo(x + 32, 246); g.stroke(); }
    });
    card.tex.needsUpdate = true;
  }

  // ---------------- the contest ----------------
  let cur = null, CON = CONFIG.run.missions.evSound.script, was = {}, pressed = [];
  const live = () => !!cur && !cur.over && !(ctx.match && ctx.match.leaving);
  const light = (id, k = 1) => { lamps[SOUNDS.findIndex((x) => x.id === id)].lit = k; };

  // Every round's place in the song, in beats from the first one: [intro], a count (ready), the DJ's bars (call), a count (set), your bars (answer)
  function layOut(s, k0) {
    let k = k0, known = 0;
    cur.rounds = s.rounds.map((r) => {
      const pattern = makePattern(r), fresh = r.sounds > known || r.blind && !cur.blind, R = { ...r, pattern, fresh: r.sounds > known, intro: k, results: Array(pattern.length).fill(null) };
      if (r.blind) cur.blind = true;
      if (fresh) k += 4 * s.introBars;
      known = Math.max(known, r.sounds); R.ready = k; k += s.countBeats; R.call = k; k += pattern.length; R.set = k; k += s.countBeats; R.answer = k; k += pattern.length; R.end = k; return R;
    });
    cur.click = Math.max(0, k0 - 4); cur.strays = 0; cur.named = 0; cur.asked = false; cur.asking = null;
    book(k0);
  }
  // The DJ's part, from beat `from` on
  function book(from) {
    // all the DJ plays, in order: the introductions (the new sound, twice) and the patterns
    cur.score = cur.rounds.flatMap((R) => [
      ...(R.fresh ? [0, 2].map((i) => ({ k: R.intro + i, id: SOUNDS[R.sounds - 1].id, show: true })) : []),
      ...R.pattern.flatMap((id, i) => (id ? [{ k: R.call + i, id, show: !R.blind }] : [])),
    ]).filter((n) => n.k >= from).sort((a, b) => a.k - b.k);
    cur.heard = 0; cur.shown = 0;
  }
  // After round 1: again, or on with round 2? Either way it goes on at a bar line, with a full count.
  function answer(again, beat) {
    const [first, next] = cur.rounds, k = Math.ceil((beat + 1) / 4) * 4, by = k - (again ? first.ready : next.intro);
    for (const R of again ? cur.rounds : cur.rounds.slice(1)) for (const at of ['intro', 'ready', 'call', 'set', 'answer', 'end']) R[at] += by;
    if (again) { first.results.fill(null); cur.strays = 0; }
    cur.asked = !again; cur.asking = null; cur.named = 0; book(k);
  }
  const beatWindow = (spb) => Math.min(CONFIG.rhythm.window, spb * 0.45);

  function judge(id, C) {
    ctx.audio.jam(id); light(id);
    const { k, err } = nearestBeat(C.m, C.t0, C.spb), R = cur.rounds.find((r) => k >= r.answer && k < r.end);
    if (!R) return;   // (not your turn: play along as you like)
    const i = k - R.answer, off = Math.abs(err);
    if (off > beatWindow(C.spb) || R.results[i]) { cur.strays++; ctx.rhythm.say(off > beatWindow(C.spb) ? 'OFF THE BEAT' : 'ONE PER BEAT', '#ff3a2a'); return; }
    const want = R.pattern[i];
    if (!want) { R.results[i] = 'stray'; cur.strays++; ctx.rhythm.say('THAT WAS A REST', '#ff3a2a'); return; }
    if (want !== id) { R.results[i] = 'wrong'; ctx.rhythm.say('WRONG SOUND', '#ff3a2a', `it was ${SOUNDS.find((x) => x.id === want).name}`); return; }
    const grade = gradeOf(off, CONFIG.rhythm); R.results[i] = grade;
    ctx.rhythm.say(...{ perfect: ['PERFECT!', '#ffd34a'], good: ['GOOD', '#7dff6b'], fair: ['FAIR', '#c9d6e2'] }[grade]);
  }

  const tally = () => { const n = []; for (const R of cur.rounds) R.pattern.forEach((id, i) => { if (id && R.results[i]) n.push(R.results[i]); }); return n; };

  return {
    get live() { return live(); }, get state() { return cur; },   // (state: for the tests)
    start(c, s) { cur = c; CON = s; cur.rounds = null; key = ''; shownDigit = ''; count(0); pressed = []; was = { fire: true, boost: true, target: true }; for (const l of lamps) l.lit = 0; ctx.run.contest = null; drawNames(0); },
    // The three buttons are the contest's while it runs, and the ship stands still.
    hands(c) {
      if (!live()) return;
      const now = { fire: !!c.fire, boost: !!c.boost, target: !!c.targetNext };
      for (const x of SOUNDS) if (now[x.id] && !was[x.id]) pressed.push(x.id);
      was = now;
      c.fire = c.boost = c.targetNext = c.driftToggle = false; c.throttle = 0; c.pitch = c.yaw = c.roll = c.thrustX = c.thrustY = c.thrustZ = 0;
    },
    update(dt, s) {
      ctx.player.protect = Math.max(ctx.player.protect || 0, 0.5);
      const C = ctx.rhythm.clock(), away = ctx.player.adrift || ctx.player.dead;
      board.visible = !away;
      for (const l of lamps) { l.lit = Math.max(0, l.lit - dt / s.flash); l.mat.opacity = 0.12 + 0.88 * l.lit; l.g.scale.setScalar(1 + 0.25 * l.lit); }
      if (!C.started || away) { pressed = []; return; }
      ctx.rhythm.mute(true);
      const beat = (C.m - C.t0) / C.spb;
      if (!cur.rounds) layOut(s, Math.max(4, Math.ceil((beat + 2) / 4) * 4));
      // the DJ: sounds are booked a little ahead on the audio clock, so they land exactly on the beat; the lamps go with what you hear
      const rig = ctx.audio.rig(), L = cur.score;
      while (rig && C.t0 + cur.click * C.spb < rig.ac.currentTime + s.ahead) { const k = cur.click++, t = C.t0 + k * C.spb; if (t > rig.ac.currentTime - 0.05) ctx.audio.jam(k % 4 ? 'tick' : 'tock', t); }
      while (rig && !cur.asking && cur.heard < L.length && C.t0 + L[cur.heard].k * C.spb < rig.ac.currentTime + s.ahead) { const n = L[cur.heard++], t = C.t0 + n.k * C.spb; if (t > rig.ac.currentTime - 0.05) ctx.audio.jam(n.id, t); }
      while (cur.shown < L.length && beat >= L[cur.shown].k) { const n = L[cur.shown++]; if (n.show) light(n.id); }
      if (cur.asking) {
        for (const id of pressed.splice(0)) if (id !== 'target' && beat > cur.asking.from + 0.75) { ctx.audio.jam(id); light(id); answer(id === 'fire', beat); break; }   // (not a late last note)
        if (cur.asking) return;
      }
      for (const id of pressed.splice(0)) judge(id, C);
      // beats that went by
      const late = beatWindow(C.spb) / C.spb;
      for (const R of cur.rounds) for (let i = 0; i < R.pattern.length && beat > R.answer + i + late; i++) if (!R.results[i]) R.results[i] = R.pattern[i] ? 'missed' : 'rest';
      if (!cur.asked && beat >= cur.rounds[0].end - 0.5) {
        const R = cur.rounds[0]; cur.asking = { from: beat }; count(0); drawNames(2, ['AGAIN', 'CARRY ON']); lamps.forEach((l, i) => { l.g.visible = i < 2; });
        return write('HEAR IT AGAIN?', '#ffd34a', 'Play round 1 again, or carry on? No hurry.', `1/${cur.rounds.length}`, R.results);
      }
      const done = tally(), now = scoreOf(done, cur.strays, s), last = cur.rounds[cur.rounds.length - 1];
      if (beat > last.end - 1 + late + s.tail) {
        ctx.run.contest = now; count(0); ctx.rhythm.mute(false);
        return H.finish(now.score >= s.pass ? 'win' : 'fail', now.score >= s.pass ? '' : `the DJ wanted ${Math.round(100 * s.pass)}%, you got ${Math.round(100 * now.score)}%`, `${Math.round(100 * now.score)}% on the beat${now.flawless ? ', flawless' : ''}`);
      }
      const ri = Math.max(0, cur.rounds.findIndex((r) => beat < r.end - 0.5)), R = beat >= last.end - 0.5 ? last : cur.rounds[ri];
      if (cur.named < R.sounds) { cur.named = R.sounds; drawNames(R.sounds); }
      lamps.forEach((l, i) => { l.g.visible = i < R.sounds; });
      const right = `${cur.rounds.indexOf(R) + 1}/${cur.rounds.length}${done.length ? `   ${Math.round(100 * now.score)}%` : ''}`;
      const edge = 0.12, turn = beat >= R.set - edge, from = turn ? R.set : R.ready, left = s.countBeats - Math.floor(beat - from + edge);   // (the words change just before the beat they are for)
      const counting = beat >= from - edge && left > 0; count(counting ? left : 0, turn ? '#5dff8a' : '#35e0ff');
      if (counting) write(turn ? 'YOUR TURN IN...' : 'LISTEN IN...', turn ? '#5dff8a' : '#35e0ff', turn ? 'Get ready to play it back.' : 'Get ready to remember the pattern.', right);
      else if (beat < R.call - edge) { const x = SOUNDS[R.sounds - 1]; if (R.fresh) write(`NEW SOUND: ${x.name}`, x.color, R.sounds === 1 ? 'Listen to the pattern, then play it back.' : 'Remember which sound is on which beat.', right); else if (!R.blind) write('NEXT ROUND', '#35e0ff', 'Here comes a new pattern.', right); else write('LIGHTS OUT', '#ff8af0', 'Longer patterns now, and only your ears to help.', right); }
      else if (beat < R.answer - edge) write('LISTEN', '#35e0ff', R.blind ? 'No lights: play it by ear.' : 'Remember this one.', right);
      else write('YOUR TURN: PLAY!', '#5dff8a', 'Play it back.', right, R.results);
    },
    end() { if (cur) ctx.rhythm.mute(false); cur = null; board.visible = false; count(0); },
  };
}
