// Renders Rhythm tracks to WAV through the game's own music engine and master chain, for listening outside the game.
// One full cycle of each (four times round its chords), plus a tail. Needs vite on :5199.
//   node scripts/render-tracks.mjs <outDir> [first track index] [last+1] [only=voice,voice | skip=voice,voice]
import fs from 'node:fs'; import path from 'node:path';
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const [out = 'renders', from = '0', to = '99', pick = ''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage();
p.on('console', (m) => { if (m.type() === 'error') console.log('page error:', m.text()); });
await p.goto('http://127.0.0.1:5199/src/rhythm/tracks.js');
const n = await p.evaluate(async () => (await import('/src/rhythm/tracks.js')).TRACKS.length);
for (let i = +from; i < Math.min(+to, n); i++) {
  const r = await p.evaluate(async ([i, pick]) => {
    const { createMusic } = await import('/src/rhythm/music.js');
    const { CONFIG } = await import('/src/config.js');
    let trk = (await import('/src/rhythm/tracks.js')).TRACKS[i];
    if (pick) {                                                  // solo or mute some of the track's instruments
      const [mode, list] = pick.split('='), names = list.split(','), src = trk;
      trk = Object.assign(Object.create(src), { bars: src.bars, bpm: src.bpm, name: src.name, swing: src.swing,
        play(s, I) { const J = {}; for (const k of Object.keys(I)) J[k] = names.includes(k) === (mode === 'only') ? I[k] : () => {}; src.play.call(src, s, J); } });
    }
    const sr = 48000, start = 0.1, cycle = trk.bars.length * 4 * 4 * 60 / trk.bpm, secs = start + cycle + 3;
    const ac = new OfflineAudioContext(2, Math.ceil(sr * secs), sr);
    const master = ac.createGain(); master.gain.value = CONFIG.audio.volume;
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
    master.connect(lim); lim.connect(ac.destination);
    const noise = ac.createBuffer(1, sr, sr); const d = noise.getChannelData(0); for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
    // the scheduler works from ac.currentTime: offline, a fake clock walks it through the whole cycle first
    let fake = 0;
    const music = createMusic({ ac: new Proxy(ac, { get: (o, k) => (k === 'currentTime' ? fake : typeof o[k] === 'function' ? o[k].bind(o) : o[k]) }), master, noise });
    music.prepare(trk);
    for (let last = -1, same = 0; same < 6;) { await new Promise((res) => setTimeout(res, 250)); const c = music.recorded(); same = c === last ? same + 1 : 0; last = c; }
    const recorded = music.recorded();
    music.start(start, trk);
    for (; fake < start + cycle - 0.65; fake += 0.02) music.pump();
    const live = music.recorded() - recorded;
    const buf = await ac.startRendering();
    const L = buf.getChannelData(0), R = buf.getChannelData(1), pcm = new Int16Array(L.length * 2);
    let peak = 0;
    for (let k = 0; k < L.length; k++) { peak = Math.max(peak, Math.abs(L[k]), Math.abs(R[k])); pcm[2 * k] = Math.max(-1, Math.min(1, L[k])) * 32767; pcm[2 * k + 1] = Math.max(-1, Math.min(1, R[k])) * 32767; }
    const bytes = new Uint8Array(pcm.buffer); let s = '';
    for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
    return { name: trk.name, bpm: trk.bpm, secs, peak, recorded, live, recordedMB: music.recordedBytes() / 1e6, pcm: btoa(s) };
  }, [i, pick]);
  const data = Buffer.from(r.pcm, 'base64'), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  const file = path.join(out, r.name.replace(/ /g, '-') + '.wav');
  fs.writeFileSync(file, Buffer.concat([h, data]));
  console.log(`${r.name}: ${r.bpm} BPM, ${r.secs.toFixed(1)} s, peak ${r.peak.toFixed(2)}, ${r.recorded} notes recorded ahead (${r.recordedMB.toFixed(1)} MB), ${r.live} recorded late -> ${file}`);
}
await b.close();
