// How many sound sources the music has playing at once, over time, per track (audio-thread load grows with this).
// No rendering: the scheduler is driven on a fake clock and every start/stop is logged. node scripts/probe-music-voices.mjs [secs]
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--no-sandbox'] });
const p = await b.newPage();
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(2500);
const secs = +(process.argv[2] || 240);
const r = await p.evaluate(async (secs) => {
  const { createMusic } = await import('/src/rhythm/music.js');
  const { TRACKS } = await import('/src/rhythm/tracks.js');
  const out = [];
  for (const trk of TRACKS) {
    const ac = new OfflineAudioContext(2, 48000, 48000);
    let fake = 0; const spans = [];
    const wrap = (n) => { const s = n.start.bind(n), e = n.stop.bind(n); let rec; n.start = (t = 0, ...a) => { rec = [t, Infinity]; spans.push(rec); return s(t, ...a); }; n.stop = (t = 0) => { if (rec) rec[1] = t; return e(t); }; return n; };
    const px = new Proxy(ac, { get: (o, k) => (k === 'currentTime' ? fake : k === 'createOscillator' || k === 'createBufferSource' ? () => wrap(o[k]()) : typeof o[k] === 'function' ? o[k].bind(o) : o[k]) });
    const noise = ac.createBuffer(1, 48000, 48000);
    const music = createMusic({ ac: px, master: ac.createGain(), noise });
    music.start(0.1, trk);
    for (fake = 0; fake < secs; fake += 0.04) music.pump();
    music.stop();
    const rows = [];
    for (let w = 0; w < secs - 10; w += 20) {
      let mx = 0, sum = 0, n = 0;
      for (let t = w; t < w + 20; t += 0.01) { let c = 0; for (const [a, z] of spans) if (a <= t && t < z) c++; if (c > mx) mx = c; sum += c; n++; }
      rows.push(`${w}s avg ${(sum / n).toFixed(0)} max ${mx}`);
    }
    out.push(trk.name + ' (' + trk.bpm + '): ' + rows.join(' | '));
  }
  return out.join('\n');
}, secs);
console.log(r); await b.close();
