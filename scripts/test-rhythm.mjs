// Checks the rhythm timing maths. Run with: npm test
import { gradeMult, judgePress, nearestBeat, beatPhase } from '../src/rhythm/judge.js';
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
