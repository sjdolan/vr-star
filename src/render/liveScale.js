// ---------------------------------------------------------------------------
// liveScale.js - changes the VR resolution without leaving VR.
//
// three.js only takes a new resolution when a VR session starts. So the running session is simply handed to it once more: three.js then makes
// a new picture layer of the wanted size and draws into that one from the next frame on. The old one is thrown away a moment later.
//
//   const live = createLiveScale(renderer)
//   live.set(scale)     in VR: change now (between two frames); out of VR: from the next start
//   live.current        the scale of the running session (null out of VR)
//   live.busy           true while it changes: 'sessionstart' then comes from here, nobody has put the headset on
//   live.works          false once it has failed on this headset: the change then waits for the next start, as it used to
// ---------------------------------------------------------------------------
export function createLiveScale(renderer) {
  const xr = renderer.xr, able = !!renderer.isWebGLRenderer;   // (the both-eyes trial has a VR manager of its own)
  let wanted = 1, current = null, busy = false, works = able, canvas = null;

  // three.js notes the canvas size at every start, and puts it back at the end: after a change that is the headset's
  xr.addEventListener('sessionstart', () => { if (!busy) current = wanted; });
  xr.addEventListener('sessionend', () => {
    current = null; if (!canvas) return;
    renderer.setPixelRatio(canvas); renderer.setSize(window.innerWidth, window.innerHeight); canvas = null;
  });

  async function change() {
    const session = xr.getSession(); if (!session || !xr.isPresenting || current === wanted) { busy = false; return; }
    const layer = xr.getBaseLayer(), target = renderer.getRenderTarget(), scale = wanted;
    try {
      renderer.setRenderTarget(null);
      xr.isPresenting = false;   // (or it refuses the new size)
      xr.setFramebufferScaleFactor(scale);
      const done = xr.setSession(session); xr.isPresenting = true;
      await done; current = scale;
      setTimeout(() => { if (target && target.isXRRenderTarget) target.dispose(); if (layer && layer.destroy) layer.destroy(); }, 300);
    } catch (e) { console.warn('the VR resolution changes at the next start only', e); xr.isPresenting = !!xr.getSession(); works = false; }
    busy = false; if (works) go();
  }
  function go() {
    if (busy || !works || !xr.isPresenting || current === wanted) return;
    busy = true; if (canvas === null) canvas = desktopRatio; setTimeout(change, 0);   // (never in the middle of a frame)
  }
  const desktopRatio = renderer.getPixelRatio();
  return {
    get current() { return current; }, get busy() { return busy; }, get works() { return works; },
    set(scale) { wanted = scale; if (!xr.isPresenting) { xr.setFramebufferScaleFactor(scale); return; } if (works) go(); else { const was = xr.isPresenting; xr.isPresenting = false; xr.setFramebufferScaleFactor(scale); xr.isPresenting = was; } },
  };
}
