// Renders each Rhythm track offline (no speakers) through the same master chain as the game and reports, per 10 s:
// peak level, clipped samples (|x| >= 1) and how busy the audio would be (render time vs real time). node scripts/probe-music.mjs [secs]
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage();
p.on('console', (m) => { if (m.type() === 'error') console.log('page error:', m.text()); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(2500); await p.evaluate(([a, b]) => { window.__from = a; window.__to = b; }, [process.argv[3] || 0, process.argv[4] || 99]);
const secs = +(process.argv[2] || 150);
const r = await p.evaluate(async (secs) => {
  const { createMusic } = await import('/src/rhythm/music.js');
  const { TRACKS } = await import('/src/rhythm/tracks.js');
  const { CONFIG } = await import('/src/config.js');
  const out = [];
  for (const trk of TRACKS.slice(+(window.__from || 0), +(window.__to || 99))) {
    const sr = 48000, ac = new OfflineAudioContext(2, sr * secs, sr);
    const master = ac.createGain(); master.gain.value = CONFIG.audio.volume;
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
    master.connect(lim); lim.connect(ac.destination);
    const noise = ac.createBuffer(1, sr, sr); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // the scheduler runs on setInterval against ac.currentTime; offline we schedule everything up front by faking time
    let fake = 0; const music = createMusic({ ac: new Proxy(ac, { get: (o, k) => (k === "currentTime" ? fake : typeof o[k] === "function" ? o[k].bind(o) : o[k]) }), master, noise });

    music.start(0.1, trk);
    // (a short real-time pause every 2 s of music lets pre-rendered voices finish, as they would while playing)
    for (fake = 0; fake < secs - 1; fake += 0.25) { music.pump(); if (fake % 2 === 0) await new Promise((res) => setTimeout(res, 40)); }
    // time each 10 s of rendering (how busy the audio thread would be, as the track builds up)
    const seg = [];
    let tSeg = 0;
    for (let k = 10; k < secs; k += 10) ac.suspend(k).then(() => { const now = performance.now(); seg.push(+(10000 / (now - tSeg)).toFixed(1)); tSeg = now; ac.resume(); });
    const t0 = performance.now(); tSeg = t0;
    const buf = await ac.startRendering();
    const renderMs = performance.now() - t0;
    // per 10 s window: peak, clipped samples
    const L = buf.getChannelData(0), R = buf.getChannelData(1), win = sr * 10, rows = [];
    for (let w = 0; w + win <= L.length; w += win) {
      let pk = 0, clip = 0, sq = 0;
      for (let i = w; i < w + win; i++) { const a = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (a > pk) pk = a; if (a >= 0.999) clip++; sq += L[i] * L[i]; }
      rows.push(`${w / sr}s pk ${pk.toFixed(2)} rms ${Math.sqrt(sq / win).toFixed(3)} clip ${clip}`);
    }
    out.push({ name: trk.name, bpm: trk.bpm, renderX: +(secs * 1000 / renderMs).toFixed(1), speedPer10s: seg.join(' '), rows });
    music.stop();
  }
  return out;
}, secs);
console.log(JSON.stringify(r));
await b.close();
