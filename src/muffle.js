// ---------------------------------------------------------------------------
// muffle.js - sound heard through a damaged canopy: the more cracked it is, the duller and quieter everything gets.
//
//   const m = createMuffle(ac);  source.connect(m.input); m.output.connect(dest);
//   m.set(level, volume, delay)   level 0 = untouched .. 1 = very dull; volume 0..1 on top; delay: seconds before it starts to change
//
// Two low-pass filters in a row (a steep, clean cut). At level 0 they sit at the top of the range, where they change nothing.
// Used for the sound effects (audio.js) and for the music without its beat (rhythm/music.js). Numbers: CONFIG.canopyDamage.
// ---------------------------------------------------------------------------
import { CONFIG } from './config.js';

export function createMuffle(ac) {
  const C = CONFIG.canopyDamage, top = ac.sampleRate / 2;
  const input = ac.createBiquadFilter(), second = ac.createBiquadFilter(), output = ac.createGain();
  for (const [f, q] of [[input, -5.3], [second, 2.3]]) { f.type = 'lowpass'; f.frequency.value = top; f.Q.value = q; }
  input.connect(second); second.connect(output);
  return {
    input, output,
    set(level, volume = 1, delay = 0) {
      const t = ac.currentTime + delay, clear = level <= 0;
      const hz = clear ? top : C.muffleFromHz * Math.pow(C.muffleToHz / C.muffleFromHz, Math.min(1, level));
      for (const p of [input.frequency, second.frequency]) { p.cancelScheduledValues(t); p.setTargetAtTime(hz, t, C.muffleSeconds); if (clear) p.setValueAtTime(top, t + C.muffleSeconds * 10); }
      const g = output.gain; g.cancelScheduledValues(t);
      g.setTargetAtTime(volume * (1 - (1 - C.muffleVolume) * Math.min(1, Math.max(0, level))), t, C.muffleSeconds);
      if (volume === 0) g.setValueAtTime(0, t + C.muffleSeconds * 10);   // (truly silent in the end)
    },
  };
}
