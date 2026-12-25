// What a damaged canopy does to the music, rendered offline through the game's own music engine. Needs vite on :5199.
//   node scripts/test-canopy-sound.mjs [demo.wav]
// Checks: whole glass changes nothing, cracks cut the treble but keep the beat, an open canopy leaves only the beat. With a file name it
// also writes a listening demo: whole, first crack, badly cracked, open (8 beats each).
import fs from 'node:fs';
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage();
p.on('pageerror', (e) => console.log('page error:', e)); await p.goto('http://127.0.0.1:5199/src/rhythm/tracks.js');
const res = await p.evaluate(async (demo) => {
  const { createMusic } = await import('/src/rhythm/music.js'), { CONFIG } = await import('/src/config.js'), trk = (await import('/src/rhythm/tracks.js')).TRACKS[0];
  const spb = 60 / trk.bpm, sr = 48000;
  // plan: [beat, level, open] changes; skip: leave the kick out
  async function render(plan, beats) {
    const ac = new OfflineAudioContext(2, Math.ceil(sr * (0.1 + beats * spb + 1)), sr), master = ac.createGain(); master.gain.value = CONFIG.audio.volume;
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
    master.connect(lim); lim.connect(ac.destination);
    const noise = ac.createBuffer(1, sr, sr), d = noise.getChannelData(0); let a = 7; for (let k = 0; k < sr; k++) { a = (a * 16807) % 2147483647; d[k] = a / 1073741823 - 1; }
    let fake = 0; const rnd = Math.random; Math.random = () => 0.4;
    const music = createMusic({ ac: new Proxy(ac, { get: (o, k) => (k === 'currentTime' ? fake : typeof o[k] === 'function' ? o[k].bind(o) : o[k]) }), master, noise });
    CONFIG.audio.prerender = false; music.start(0.1, trk);
    for (; fake < 0.1 + beats * spb; fake += 0.02) { while (plan.length && fake >= 0.1 + plan[0][0] * spb) { const [, l, o] = plan.shift(); music.canopy(l, o); } music.pump(); }
    music.stop(); Math.random = rnd; return ac.startRendering();
  }
  // loudness (dB) of a stretch, below `lo` Hz and above `hi` Hz
  async function bands(buf, from, to) {
    const out = []; for (const [type, hz] of [['lowpass', 120], ['highpass', 1500]]) {
      const ac = new OfflineAudioContext(1, buf.length, sr), s = ac.createBufferSource(), f = ac.createBiquadFilter(), f2 = ac.createBiquadFilter(); s.buffer = buf; f.type = f2.type = type; f.frequency.value = f2.frequency.value = hz; s.connect(f).connect(f2).connect(ac.destination); s.start();
      const x = (await ac.startRendering()).getChannelData(0); let e = 0, n = 0, pk = 0; for (let i = Math.floor(from * sr); i < to * sr; i++) { e += x[i] * x[i]; n++; pk = Math.max(pk, Math.abs(x[i])); } out.push(+(10 * Math.log10(e / n + 1e-12)).toFixed(1));
    } return out;
  }
  const o = {};
  for (const [name, l, op] of [['whole', 0, false], ['first crack', 0.35, false], ['worst', 1, false], ['open', 1, true]]) { const buf = await render([[0, l, op]], 16); o[name] = await bands(buf, 0.1 + 4 * spb, 0.1 + 16 * spb); }
  if (demo) {
    const buf = await render([[8, 0.36, false], [16, 0.6, false], [24, 1, false], [32, 1, true]], 48), L = buf.getChannelData(0), R = buf.getChannelData(1), pcm = new Int16Array(L.length * 2);
    for (let i = 0; i < L.length; i++) { pcm[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    let s = ''; const u = new Uint8Array(pcm.buffer); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); o.wav = btoa(s);
  }
  return o;
}, process.argv[2] || null);
if (res.wav) { const d = Buffer.from(res.wav, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40); fs.writeFileSync(process.argv[2], Buffer.concat([h, d])); delete res.wav; }
console.log('loudness in dB [under 120 Hz, over 1500 Hz]'); for (const [k, v] of Object.entries(res)) console.log(k.padEnd(12), v.join('  '));
const ok = res.worst[1] < res.whole[1] - 15 && res['first crack'][1] < res.whole[1] - 3 && res.open[1] < -60 && Math.abs(res.worst[0] - res.whole[0]) < 4 && res.open[0] > res.whole[0] - 8;
console.log(ok ? 'PASS' : 'FAIL'); await b.close(); process.exit(ok ? 0 : 1);
