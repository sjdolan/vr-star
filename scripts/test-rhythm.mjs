// Checks the rhythm timing maths. Run with: npm test
import { judgePress, nearestBeat, beatPhase } from '../src/rhythm/judge.js';
import { CONFIG } from '../src/config.js';

let failures = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) failures++; };
const R = CONFIG.rhythm, spb = 60 / R.bpm, t0 = 10;

check('exact beat is PERFECT', judgePress(t0 + 3 * spb, t0, spb, -1, R).grade === 'perfect');
check('+30 ms is PERFECT', judgePress(t0 + 3 * spb + 0.03, t0, spb, -1, R).grade === 'perfect');
check('-90 ms is a HIT', judgePress(t0 + 3 * spb - 0.09, t0, spb, -1, R).grade === 'hit');
check('+110 ms is a HIT', judgePress(t0 + 3 * spb + 0.11, t0, spb, -1, R).grade === 'hit');
check('+150 ms is a MISS', judgePress(t0 + 3 * spb + 0.15, t0, spb, -1, R).grade === 'miss');
check('halfway between beats is a MISS', judgePress(t0 + 2.5 * spb, t0, spb, -1, R).grade === 'miss');
check('second press on the same beat is a MISS', judgePress(t0 + 3 * spb + 0.01, t0, spb, 3, R).grade === 'miss');
check('before the first beat is a MISS', judgePress(t0 - spb, t0, spb, -1, R).grade === 'miss');
check('early press has negative error', nearestBeat(t0 + 3 * spb - 0.05, t0, spb).err < 0);
const ph = beatPhase(t0 + 2.25 * spb, t0, spb);
check('beat phase', ph.k === 2 && Math.abs(ph.p - 0.25) < 1e-9);
check('window fits inside half a beat', R.window < spb / 2);
process.exit(failures ? 1 : 0);
