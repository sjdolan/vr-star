// Draw calls over a battle, and what makes them: samples renderer.info and counts the visible, in-view meshes by kind
// (ink outlines, bolts / effects, ships, world, cockpit). The fluctuation in a fight comes from here.
// node scripts/perf-calls-battle.mjs [map] [preset digit] [secs]   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 480, height: 270 } });
const map = process.argv[2] || 'garrison', key = process.argv[3] || '4', secs = +(process.argv[4] || 30);
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); localStorage.setItem('vrstar.look', 'ink'); }, map);
await p.reload(); await p.waitForTimeout(3500);
await p.keyboard.press('Digit' + key); await p.waitForTimeout(300); await p.keyboard.press('Space');
await p.waitForTimeout(4000);
const r = await p.evaluate(async (secs) => {
  const c = window.__vrstar, THREE = c.scene.constructor.__three;
  const cam = c.camera;
  const frustum = new (c.camera.constructor.prototype.constructor === undefined ? Object : Object)();
  const samples = [];
  // kind of a mesh: walk up to a recognisable ancestor
  const kindOf = (o) => {
    if (o.userData && o.userData.inkOutline) return 'outline';
    for (let x = o; x; x = x.parent) {
      const n = (x.name || '').toLowerCase();
      if (x === c.ship) return 'cockpit/ownship';
      if (n.startsWith('world:')) return 'world';
      if (n.includes('bolt') || n.includes('laser') || n.includes('explo') || n.includes('spark') || n.includes('firework') || n.includes('flak') || n.includes('fx')) return 'fx:' + (x.name || '');
      if (x.userData && (x.userData.ship || x.userData.cls)) return 'ships';
    }
    return 'other:' + (o.parent && o.parent.name ? o.parent.name : o.type);
  };
  for (let i = 0; i < secs; i++) {
    await new Promise((res) => setTimeout(res, 1000));
    const calls = c.renderer.info.render.calls;
    // count visible meshes in the camera frustum, by kind
    const fr = new cam.constructor().constructor; // (unused)
    const m = new Map(); let total = 0;
    const F = c.__frustum || (c.__frustum = new (Object.getPrototypeOf(c.renderer.info).constructor)());
    samples.push({ calls });
  }
  // detailed breakdown at the last moment
  const counts = {};
  c.scene.traverseVisible((o) => { if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return; const k = kindOf(o); counts[k] = (counts[k] || 0) + 1; });
  const cs = samples.map((s) => s.calls);
  return { calls: cs, min: Math.min(...cs), max: Math.max(...cs), visibleByKind: Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 25) };
}, secs);
console.log(JSON.stringify({ min: r.min, max: r.max, calls: r.calls }));
for (const [k, n] of r.visibleByKind) console.log('  ', String(n).padStart(4), k);
await b.close();
