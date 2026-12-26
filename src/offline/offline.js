// ---------------------------------------------------------------------------
// offline.js - the page's side of playing without internet (sw.js keeps the copy of the game).
//
//   offline.state   ''       nothing to say: vite dev, the one-file PC build, or a browser that cannot do it
//                   'saving' the first copy is downloading
//                   'ready'  this version is saved: the game opens without internet
//                   'new'    a newer version is saved: reloading the page plays it
// ---------------------------------------------------------------------------
export const offline = { state: '' };

const script = document.querySelector('script[type="module"][src*="assets/"]');   // (the built game; the one-file build has none)
if (import.meta.env.PROD && script && 'serviceWorker' in navigator) {
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
}

async function start() {
  const sw = navigator.serviceWorker;
  sw.addEventListener('controllerchange', () => check(sw.controller));   // (a copy was just finished)
  try {
    const reg = await sw.register('./sw.js');
    if (reg.active) check(reg.active);
    else if (reg.installing) {
      const w = reg.installing; offline.state = 'saving';
      w.addEventListener('statechange', () => { if (w.state === 'redundant' && offline.state === 'saving') offline.state = ''; });   // (the download failed: it tries again next time)
    }
  } catch (e) { offline.state = ''; }
}

// Is the saved copy the version that is running now?
function check(worker) {
  if (!worker) return;
  const line = new MessageChannel();
  line.port1.onmessage = ({ data }) => {
    offline.state = data.some((file) => script.src.endsWith('/' + file)) ? 'ready' : 'new';
    // Ask the browser not to clear the game and the campaign when space runs low (Chrome and the Quest decide by themselves; Firefox would show a question).
    if (navigator.userAgentData && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  };
  worker.postMessage('files', [line.port2]);
}
