// planetPaintWorker.js - paints planets on another core: { key, w, h } in, { key, data } out (see surfaces.js).
import { drain } from '../steps.js';
import { PAINT } from './planetPaint.js';

self.onmessage = (e) => { const { key, w, h } = e.data, data = drain(PAINT[key](w, h)); self.postMessage({ key, data }, [data.buffer]); };
