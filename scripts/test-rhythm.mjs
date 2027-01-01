// Checks the rhythm timing maths. Run with: npm test
import { missionXp } from '../src/run/career.js';
import { gradeMult, judgePress, nearestBeat, beatPhase, createJam, addMiss, addHit, extraShots, judgeHalves, createCombo, comboStep, comboHit, comboMiss } from '../src/rhythm/judge.js';
import { CONFIG } from '../src/config.js';
import { TRACKS } from '../src/rhythm/tracks.js';
import { FACTION_VOICES } from '../src/rhythm/factionVoices.js';
import { FOLK_VOICES } from '../src/rhythm/folkVoices.js';

let failures = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) failures++; };
const R = CONFIG.rhythm, spb = 60 / R.bpm, t0 = 10;

check('exact beat is PERFECT', judgePress(t0 + 3 * spb, t0, spb, -1, R).grade === 'perfect');
check('+30 ms is PERFECT', judgePress(t0 + 3 * spb + 0.03, t0, spb, -1, R).grade === 'perfect');
for (const [ms, want] of [[-65, 'perfect'], [-90, 'good'], [160, 'good'], [-185, 'fair'], [220, 'fair'], [240, 'miss'], [-240, 'miss']])
  check(`${ms} ms is ${want}`, judgePress(t0 + 3 * spb + ms / 1000, t0, spb, -1, R).grade === want);
check('damage falls perfect > good > fair > 0', gradeMult('perfect', R) > gradeMult('good', R) && gradeMult('good', R) > gradeMult('fair', R) && gradeMult('fair', R) > 0);
check('the metronome upgrade at its top level still leaves a gap to miss in', R.window + 0.02 * CONFIG.run.maxLevel < 60 / 90 / 2);
check('halfway between beats is a MISS', judgePress(t0 + 2.5 * spb, t0, spb, -1, R).grade === 'miss');
check('second press on the same beat is a MISS', judgePress(t0 + 3 * spb + 0.01, t0, spb, 3, R).grade === 'miss');
check('before the first beat is a MISS', judgePress(t0 - spb, t0, spb, -1, R).grade === 'miss');
check('early press has negative error', nearestBeat(t0 + 3 * spb - 0.05, t0, spb).err < 0);
const ph = beatPhase(t0 + 2.25 * spb, t0, spb);
check('beat phase', ph.k === 2 && Math.abs(ph.p - 0.25) < 1e-9);
check('window fits inside half a beat', R.window < spb / 2);
// Misses and jams
{
  const at = (b) => t0 + b * spb, jam = createJam();
  check('one miss jams for half a beat', addMiss(jam, at(4.5), t0, spb, R) === 'short' && Math.abs(jam.until - at(5)) < 1e-9);
  check('a hit clears the count', (addHit(jam), addMiss(jam, at(5.5), t0, spb, R)) === 'short');
  check('a second miss in a row jams for the rest of the bar', addMiss(jam, at(6.5), t0, spb, R) === 'bar' && jam.until > at(7) && jam.until < at(8));
  check('beat 1 of the next bar can be played again', at(8) - R.window >= jam.until - 1e-9);
  check('pressing during the long jam changes nothing', addMiss(jam, at(7), t0, spb, R) === 'held' && jam.until < at(8));
  const j2 = createJam(); addMiss(j2, at(4.5), t0, spb, R);
  check('pressing while jammed is a miss too', addMiss(j2, at(4.7), t0, spb, R) === 'bar');
  const j3 = createJam(); addMiss(j3, at(0.5), t0, spb, R);
  check('a miss over a bar ago is forgotten', addMiss(j3, at(5.5), t0, spb, R) === 'short');
  // how much of the most damage each kind of player gets, on this track
  const share = (times) => { const J = createJam(); let last = -1, d = 0; for (const m of times) { if (m < J.until) { addMiss(J, m, 0, spb, R); continue; } const j = judgePress(m, 0, spb, last, R); if (j.grade === 'miss') addMiss(J, m, 0, spb, R); else { last = j.k; addHit(J); d += gradeMult(j.grade, R); } } return d / 2000 / gradeMult('perfect', R); };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.2832 * rnd());
  const casual = share(Array.from({ length: 2000 }, (_, k) => (k + gauss() * 0.06 / spb) * spb));
  check('a casual player keeps their damage', casual > 0.88, casual.toFixed(2));
  for (const hz of [3, 4, 6, 8]) { const v = share(Array.from({ length: Math.floor(2000 * spb * hz) }, (_, i) => (i + rnd() * 0.3) / hz)); check(`mashing ${hz} times a second pays badly`, v < 0.35, v.toFixed(2)); }
}
// Upgrades that change how you play
{
  const T = { ...R.tricks }, at = (b) => t0 + b * spb, near = (a, b) => Math.abs(a - b) < 1e-9;
  check('no upgrades: no extra shots', extraShots(3, 4, t0, spb, T).length === 0);
  let x = extraShots(7, 2, t0, spb, { ...T, repeat: 1 });
  check('Offbeat Repeater: beat 4 fires again on the next offbeat', x.length === 1 && near(x[0].at, at(7.5)) && x[0].share === 1);
  check('...and beats 1 to 3 do not', [4, 5, 6].every((k) => extraShots(k, 2, t0, spb, { ...T, repeat: 1 }).length === 0));
  check('Arpeggiator: only every 4th PERFECT in a row bursts', [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => extraShots(4, n, t0, spb, { ...T, burst: 1 }).length).join('') === '000020002');
  x = extraShots(7, 4, t0, spb, { ...T, burst: 2, repeat: 2 });
  check('both together: three extra shots, in order, before the next beat can be played', x.length === 3 && x[0].at < x[1].at && x[1].at < x[2].at && x[2].at < at(8) - R.window);
  const S = { ...R, tricks: { ...T, stabiliser: 1 } }, J = createJam();
  check('Laser Stabiliser: the first miss in a bar is let off', addMiss(J, at(4.5), t0, spb, S) === 'free' && !(J.until > at(4.5)));
  check('...the second jams as usual', addMiss(J, at(5.5), t0, spb, S) === 'short' && addMiss(J, at(6.5), t0, spb, S) === 'bar');
  check('...and the next bar has a new one', addMiss(J, at(8.5), t0, spb, S) === 'free');
}
// Upgrades that come with your rank
{
  const T = { ...R.tricks }, at = (b) => t0 + b * spb, near = (a, b) => Math.abs(a - b) < 1e-9;
  const x = extraShots(5, 1, t0, spb, { ...T, reverb: 1 });
  check('Reverb: every shot fires again one beat later at a third', x.length === 1 && near(x[0].at, at(6)) && near(x[0].share, 1 / 3));
  check('Reverb repeats a half-beat shot too, and nothing else does', near(extraShots(7.5, 0, t0, spb, { ...T, reverb: 1, burst: 2, repeat: 2 })[0].at, at(8.5)) && extraShots(7.5, 0, t0, spb, { ...T, burst: 2, repeat: 2 }).length === 0);
  check('Syncopation: the half beats count too, once each', judgeHalves(judgePress, at(4.5), t0, spb, 4, R).grade === 'perfect' && judgeHalves(judgePress, at(4.5), t0, spb, 4, R).k === 4.5 && judgeHalves(judgePress, at(4.5), t0, spb, 4.5, R).grade === 'miss' && judgeHalves(judgePress, at(5), t0, spb, 4.5, R).k === 5 && judgeHalves(judgePress, at(4.25), t0, spb, 4, R).grade === 'miss');
  const m = (perfect, good, fair, misses) => ({ shots: { perfect, good, fair }, misses }), xp = (...a) => missionXp(...a, CONFIG.run.career.xp).total;
  check('XP: a win, a boss, the Core', xp('win', 'patrol', false, m(0, 0, 0, 0)) === 10 && xp('win', 'boss', false, m(0, 0, 0, 0)) === 50 && xp('win', 'boss', true, m(0, 0, 0, 0)) === 150);
  check('XP: up to 10 for timing, also on a lost mission, none for quitting', xp('lose', 'patrol', false, m(40, 0, 0, 0)) === 10 && xp('lose', 'patrol', false, m(20, 0, 0, 20)) === 5 && xp('lose', 'patrol', false, m(1, 0, 0, 0)) === 1 && xp('retreat', 'patrol', false, m(40, 0, 0, 0)) === 0);
}
// Every track: BPM close to the original 84, the timing window still fits, and two loops of its pattern play cleanly.
for (const tr of TRACKS) {
  const tspb = 60 / tr.bpm;
  check(`${tr.name}: BPM ${tr.bpm} is within 80-90`, tr.bpm >= 80 && tr.bpm <= 90);
  check(`${tr.name}: window fits inside half a beat`, R.window < tspb / 2);
  let notes = 0, bad = 0;
  const ok = (m) => { notes++; if (!Number.isFinite(m) || m < 20 || m > 100) bad++; };
  const I = { hat() {}, shift() {}, bass: (m) => ok(m), pad: (t) => t.forEach(ok), arp: (m) => ok(m), lead: (m) => ok(m), tom: (m) => ok(m) };
  // the extra instruments: the first argument is a note or a chord, except for these, which have no pitch
  for (const v of Object.keys({ ...FACTION_VOICES, ...FOLK_VOICES })) I[v] = ['side', 'tick', 'ride', 'riser', 'bassDrop', 'bodhran', 'stomp'].includes(v) ? () => {} : (m) => [m].flat().forEach(ok);
  let threw = null;
  try { for (let step = 0; step < 16 * tr.bars.length * 4; step++) { const inBar = step % 16, bar = Math.floor(step / 16) % tr.bars.length; tr.play({ inBar, bar, loop: Math.floor(step / (16 * tr.bars.length)), chord: tr.bars[bar], track: tr }, I); } } catch (e) { threw = e; }
  check(`${tr.name}: plays four loops without errors`, !threw && notes > 100 && bad === 0, threw ? String(threw) : `${notes} notes`);
}
// The combo: hits build it, a miss takes one step
{
  const C = R.combo, K = createCombo(), [a, b, c] = C.steps;
  check('a shot counts once, however many of its bolts and echoes hit', comboHit(K, 1) && !comboHit(K, 1) && K.hits === 1);
  check('a ring boost counts too', comboHit(K) && K.hits === 2);
  const to = (n) => { let i = 100; while (K.hits < n) comboHit(K, ++i + K.hits * 1000); };
  to(a - 1); check('step 1 comes at its number of hits, not before', comboStep(K, C) === 0 && (to(a), comboStep(K, C) === 1));
  to(c + 5); check('the top step', comboStep(K, C) === 3);
  check('a miss takes one step at a time, down to nothing', [2, 1, 0].every((n) => comboMiss(K, C) && comboStep(K, C) === n) && K.hits === 0 && !comboMiss(K, C));
  check('damage rises a little with every step', C.damage.length === 4 && C.damage.every((x, i) => i === 0 ? x === 1 : x > C.damage[i - 1]) && C.damage[3] <= 1.2);
  to(b); check('pay rises with every step', C.pay.length === 4 && C.pay.every((x, i) => i === 0 ? x === 1 : x > C.pay[i - 1]));
}
// Songs that follow the combo: every step keeps the parts below it, and adds notes; without a combo nothing changed
for (const tr of TRACKS.filter((t) => t.combo)) {
  const notes = (combo, loop) => { const out = []; for (let step = 0; step < 16 * tr.bars.length; step++) { const bar = step >> 4; tr.play({ inBar: step % 16, bar, loop, chord: tr.bars[bar], track: tr, combo }, new Proxy({}, { get: (o, k) => (...x) => out.push([step, k, ...x].join()) })); } return out; };
  const by = [0, 1, 2, 3].map((n) => new Set(notes(n, 0)));
  check(`${tr.name}: each combo step adds to the one below`, [1, 2, 3].every((n) => by[n].size > by[n - 1].size && [...by[n - 1]].every((x) => by[n].has(x))), by.map((x) => x.size).join(' < '));
  check(`${tr.name}: the harmony has a note for every note of the tune`, tr.harmony.length === tr.bars.length && tr.harmony.every((l, i) => l.length === tr.melody[i].length));
  if (tr.faction) check(`${tr.name}: no combo is the song as it always was, and every time round keeps it all`, [0, 1, 2, 3].every((l) => { const full = notes(null, l), top = new Set(notes(3, l)); return notes(0, l).join() === full.join() && full.every((x) => top.has(x)); }));
  else check(`${tr.name}: with a combo it is the same every time round`, notes(1, 0).join() === notes(1, 3).join());
}
check('the four campaign songs follow the combo', CONFIG.run.songs.every((i) => TRACKS[i].combo));
process.exit(failures ? 1 : 0);
