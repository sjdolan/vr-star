// The AI tuning numbers the genetic algorithm may change: [CONFIG path, min, max, integer/bool?].
// Values are read through CONFIG while Rhythm mode runs (enemy.* here are on top of Rhythm's pacing overrides).
export const PARAMS = [
  ['enemy.extendDistance', 10, 90],
  ['enemy.extendTime', 0.2, 2.0],
  ['enemy.tailConeDeg', 6, 30],
  ['enemy.tailTime', 0.15, 1.5],
  ['enemy.evadeTime', 0.6, 3.0],
  ['enemy.evadeCooldown', 0.3, 4.0],
  ['ai.breakTurn', 0, 1, 'bool'],
  ['ai.cover.shieldFrac', 0, 0.6],
  ['ai.flip.chance', 0, 1],
  ['ai.flip.minDist', 50, 250],
  ['ai.flip.maxDist', 200, 600],
  ['ai.thread.chance', 0, 0.6],
  ['ai.fleeHullFrac', 0, 0.4],
  ['ai.corner.fromDeg', 5, 60],
  ['ai.corner.fullDeg', 30, 140],
  ['ai.corner.speedMul', 1.0, 2.0],
  ['ai.corner.range', 150, 900],
  ['ai.pursuit.standoff', 60, 400],
  ['ai.pursuit.gain', 0.05, 0.8],
  ['ai.pursuit.closeDist', 40, 300],
  ['ai.pursuit.closeMul', 0.5, 1.2],
  ['ai.strafe.range', 0, 500],
  ['ai.strafe.aimedConeDeg', 4, 30],
  ['ai.jinkInterval', 0.2, 1.2],
  ['ai.turnGain', 4, 20],
];
export function decode(g) {
  const cfg = {};
  PARAMS.forEach(([path, lo, hi, kind], i) => {
    let v = lo + (hi - lo) * Math.min(1, Math.max(0, g[i]));
    if (kind === 'bool') v = v >= 0.5; else v = Math.round(v * 1000) / 1000;
    cfg[path] = v;
  });
  if (cfg['ai.corner.fullDeg'] < cfg['ai.corner.fromDeg'] + 10) cfg['ai.corner.fullDeg'] = cfg['ai.corner.fromDeg'] + 10;
  if (cfg['ai.flip.maxDist'] < cfg['ai.flip.minDist'] + 50) cfg['ai.flip.maxDist'] = cfg['ai.flip.minDist'] + 50;
  return cfg;
}
// The genome of the current CONFIG values (so the search starts from what the game ships with).
export function encode(cfgValues) {
  return PARAMS.map(([path, lo, hi, kind]) => { const v = cfgValues[path]; return kind === 'bool' ? (v ? 0.75 : 0.25) : (v - lo) / (hi - lo); });
}
