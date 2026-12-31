// Names the food in part of a photo, on this device. Nothing is uploaded.
import * as local from './detect.js';
import { startWorker, ScanTimeout } from '../scan/vision.js';
import { dish } from '../data/dishes.js';
let engine, progress = 0; const listeners = new Set(), tell = (p) => { progress = p; for (const f of listeners) f(p); };
export const onProgress = (f) => { listeners.add(f); f(progress); return () => listeners.delete(f); };
export function loadReader(base) {
  const at = new URL(base + 'food/', location.href).href;
  return (engine ||= startWorker(new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), at, tell, () => { engine = null; }).catch(async (e) => {
    if (e instanceof ScanTimeout) throw e;
    console.warn('meal worker unavailable, using the page', e.message);
    await local.prepare(at, false, tell); return { detect: async (image) => local.detect(image) };
  }).catch((e) => { engine = null; throw e; }));
}
// spots are squares to read: x and y the centre, size the width, all as shares of the picture. Their scores are averaged. With none, the whole picture is read.
export async function readFood(base, canvas, spots = [{ x: 0.5, y: 0.5, size: 1 }]) {
  const { width: W, height: H } = canvas, c = document.createElement('canvas'), n = c.width = c.height = local.SIZE, px = c.getContext('2d', { willReadFrequently: true }), sum = new Map(), eng = await loadReader(base);
  px.imageSmoothingQuality = 'high';
  for (const s of spots) {
    const side = Math.round(s.size * Math.min(W, H)), at = (v, full) => Math.round(Math.min(full - side, Math.max(0, v * full - side / 2)));
    px.drawImage(canvas, at(s.x, W), at(s.y, H), side, side, 0, 0, n, n);
    for (const { id, score } of await eng.detect(px.getImageData(0, 0, n, n))) sum.set(id, (sum.get(id) || 0) + score / spots.length);
  }
  return [...sum].map(([id, score]) => ({ d: dish(id), score })).filter((g) => g.d && g.score > 0.04).sort((a, b) => b.score - a.score).slice(0, 4);
}
