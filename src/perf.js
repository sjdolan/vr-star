// ---------------------------------------------------------------------------
// perf.js - optional frame-rate readout. Press P on the PC page to show / hide it
// (or open the page with ?perf at the end of the address). It shows:
//   FPS, average frame time, the WORST frame in the last second, how many frames
//   took over 50 ms in the last 10 seconds (those are the visible "hitches"),
//   draw calls, triangles and, where the browser allows, memory use.
// Quote these numbers when reporting stutter.
// ---------------------------------------------------------------------------
export function createPerf(renderer) {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:12px;bottom:12px;padding:8px 12px;color:#9dffb0;background:rgba(0,10,5,0.7);' +
    'border:1px solid #3f8f55;border-radius:6px;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre;display:none;pointer-events:none';
  document.body.appendChild(el);
  let on = /[?&]perf/.test(location.search);
  el.style.display = on ? 'block' : 'none';
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' && !e.repeat) { on = !on; el.style.display = on ? 'block' : 'none'; }
  });
  let last = performance.now(), acc = 0, frames = 0, worst = 0, shown = 0;
  const hitches = []; // timestamps of frames over 50 ms
  return {
    // Call once per rendered frame with the real (uncapped) time since the last frame, in ms.
    frame() {
      const now = performance.now(), ms = now - last; last = now;
      acc += ms; frames++; worst = Math.max(worst, ms);
      if (ms > 50) hitches.push(now);
      if (!on || now - shown < 500) return;
      shown = now;
      while (hitches.length && now - hitches[0] > 10000) hitches.shift();
      const info = renderer.info;
      const mem = performance.memory ? `  heap ${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB` : '';
      el.textContent = `${Math.round(1000 * frames / acc)} FPS   avg ${(acc / frames).toFixed(1)} ms   worst ${Math.round(worst)} ms\n` +
        `hitches >50ms (last 10 s): ${hitches.length}\n` +
        `draw calls ${info.render.calls}   triangles ${info.render.triangles}${mem}`;
      acc = 0; frames = 0; worst = 0;
    },
  };
}
