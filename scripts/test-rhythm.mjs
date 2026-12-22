// Checks the rhythm timing maths. Run with: npm test
import { gradeMult, judgePress, nearestBeat, beatPhase, createJam, addMiss, addHit } from '../src/rhythm/judge.js';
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
process.exit(failures ? 1 : 0);
