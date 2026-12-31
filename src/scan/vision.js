// Reads a photo on this device. The heavy work runs in a worker so the page stays responsive, and every step has a time limit.
import * as local from './detect.js';
const MAX = 960; // long side in pixels: plenty for an outline, light enough for a phone
let engine, listeners = new Set(), progress = 0;
const tell = (p) => { progress = p; for (const f of listeners) f(p); };
export const onProgress = (f) => { listeners.add(f); f(progress); return () => listeners.delete(f); };
export class ScanTimeout extends Error {}

function startWorker(at) {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), jobs = new Map(); let n = 0, t, up = false;
    const fail = (e) => { clearTimeout(t); w.terminate(); for (const j of jobs.values()) j.no(e); jobs.clear(); engine = null; no(e); };
    const watch = (ms) => { clearTimeout(t); t = setTimeout(() => fail(new ScanTimeout('The scan took too long')), ms); }; // restarts whenever something moves
    w.onerror = (e) => { e.preventDefault?.(); fail(new Error(e.message || 'worker')); };
    w.onmessage = ({ data: d }) => {
      if (d.progress != null) { tell(d.progress); if (!up) watch(45000); }
      else if (d.ready) { up = true; clearTimeout(t); ok({ detect: (image) => new Promise((y, z) => { const id = ++n; jobs.set(id, { ok: y, no: z }); watch(30000); w.postMessage({ id, image }, [image.data.buffer]); }) }); }
      else if (d.failed) fail(new Error(d.failed));
      else { const j = jobs.get(d.id); jobs.delete(d.id); if (!jobs.size) clearTimeout(t); if (j) d.error ? j.no(new Error(d.error)) : j.ok(d.result); }
    };
    watch(45000); w.postMessage({ at });
  });
}
export function loadVision(base) {
  const at = new URL(base + 'vision/', location.href).href;
  return (engine ||= startWorker(at).catch(async (e) => {
    if (e instanceof ScanTimeout) throw e;
    console.warn('scan worker unavailable, using the page', e.message); // older browsers
    await local.prepare(at, false, tell); return { detect: async (image) => local.detect(image) };
  }).catch((e) => { engine = null; throw e; }));
}

// Shrinks a photo (file or camera frame) straight away, so the full-size picture is never kept in memory.
export async function shrink(source) {
  let el = source, url;
  if (source instanceof Blob) {
    url = URL.createObjectURL(source); el = new Image();
    try { await new Promise((ok, no) => { const t = setTimeout(() => no(new Error('photo load timed out')), 20000); el.onload = () => { clearTimeout(t); ok(); }; el.onerror = () => { clearTimeout(t); no(new Error('photo could not be opened')); }; el.src = url; }); }
    catch (e) { URL.revokeObjectURL(url); throw e; }
  }
  const sw = el.videoWidth || el.naturalWidth || el.width, sh = el.videoHeight || el.naturalHeight || el.height; if (!sw || !sh) throw new Error('empty picture');
  const k = Math.min(1, MAX / Math.max(sw, sh)), c = document.createElement('canvas'); c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  c.getContext('2d', { willReadFrequently: true }).drawImage(el, 0, 0, c.width, c.height);
  if (url) { el.src = ''; URL.revokeObjectURL(url); }
  return c;
}

export async function analyse(base, canvas) {
  const eng = await loadVision(base), { width: W, height: H } = canvas, px = canvas.getContext('2d', { willReadFrequently: true });
  const r = await eng.detect(px.getImageData(0, 0, W, H));
  if (!r) return { error: 'No person found. Use a plain background and good light.' };
  return { ...r, tone: skinTone(px.getImageData(0, 0, W, H).data, W, H, r.lm, r.w, r.h) };
}
// Middle-of-the-road colour on the upper chest and forearms, used to tint the figure.
function skinTone(d, W, H, lm, w, h) {
  const P = [[11, 12, 0.5, 0.1], [13, 15, 0.4, 0], [14, 16, 0.4, 0]], px = [];
  for (const [a, b, f, dn] of P) {
    const x = ((lm[a].x + (lm[b].x - lm[a].x) * f) / w) * W, y = ((lm[a].y + (lm[b].y - lm[a].y) * f) / h + dn * 0.4) * H;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const o = (Math.round(y + j) * W + Math.round(x + i)) * 4; if (d[o + 3]) px.push([d[o], d[o + 1], d[o + 2]]); }
  }
  if (px.length < 20) return null;
  const md = [0, 1, 2].map((c) => px.map((p) => p[c]).sort((x, y) => x - y)[px.length >> 1]);
  return md[0] > md[2] ? '#' + md.map((v) => v.toString(16).padStart(2, '0')).join('') : null;
}
