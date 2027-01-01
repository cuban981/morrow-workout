// Reads a photo on this device. The heavy work runs in a worker so the page stays responsive, and every step has a time limit.
import * as local from './detect.js';
const MAX = 960; // long side in pixels: plenty for an outline, light enough for a phone
let engine, listeners = new Set(), progress = 0;
const tell = (p) => { progress = p; for (const f of listeners) f(p); };
export const onProgress = (f) => { listeners.add(f); f(progress); return () => listeners.delete(f); };
export class ScanTimeout extends Error {}

// Shared with the meal scan. `tell` hears download progress, `gone` hears that the worker stopped and must be started again.
export function startWorker(w, at, tell, gone) {
  return new Promise((ok, no) => {
    const jobs = new Map(); let n = 0, t, up = false;
    const fail = (e) => { clearTimeout(t); w.terminate(); for (const j of jobs.values()) j.no(e); jobs.clear(); gone(); no(e); };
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
  return (engine ||= startWorker(new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), at, tell, () => { engine = null; }).catch(async (e) => {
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
  return { ...r, ...look(px.getImageData(0, 0, W, H).data, W, H, r) };
}

const shade = ([R, G, B]) => { const t = R + G + B + 1; return [R / t, G / t, Math.log(t)]; };
// Reads colours: what is bare skin, what is hair, and a first guess at how the person looks.
export function look(d, W, H, r) {
  const L = r.lm, kx = W / r.w, ky = H / r.h, at = (p, n) => patch(d, W, H, p.x * kx, p.y * ky, n), eye = { x: (L[2].x + L[5].x) / 2, y: (L[2].y + L[5].y) / 2 };
  const size = ((L[27].y + L[28].y) / 2 - eye.y) / 0.89, face = faceTone(at, L, eye, size), torso = skinTone(d, W, H, L, r.w, r.h);
  const like = (c, want) => {
    const q = shade(c), dl = q[2] - want[2]; if (Math.hypot(q[0] - want[0], q[1] - want[1]) < 0.06 && Math.abs(dl) < 0.85) return true;
    const b = (v) => 1 - v[0] - v[1]; return dl > -1.3 && dl < 0.6 && q[0] / b(q) > (want[0] / b(want)) * 0.9 && q[0] / q[1] > (want[0] / want[1]) * 0.9 && q[0] / q[1] < 2.3; // skin in shade looks warmer, cloth rarely does
  };
  // Is the stomach bare? If not, the outline is clothing and not the body.
  const sh = { x: (L[11].x + L[12].x) / 2, y: (L[11].y + L[12].y) / 2 }, hp = { x: (L[23].x + L[24].x) / 2, y: (L[23].y + L[24].y) / 2 }, wide = Math.abs(L[11].x - L[12].x), ref = face || (torso && torso.raw[0] > torso.raw[2] * 1.2 ? torso : null);
  const belly = [0.5, 0.6, 0.7].flatMap((f) => [-0.2, 0, 0.2].map((s) => at({ x: sh.x + (hp.x - sh.x) * f + s * wide, y: sh.y + (hp.y - sh.y) * f }, 4))).filter(Boolean);
  const dressed = !ref || belly.filter((c) => like(c, shade(ref.raw))).length < belly.length * 0.4, tone = dressed || !torso ? face : torso;
  // Is the spot at p bare skin? Compares its colour with the person's own skin, allowing for shadow.
  const want = tone && shade(tone.raw), bare = (p) => { if (!want) return !dressed; const q = at(p); return !q || like(q, want); };
  const dark = want && ((p) => { const q = at(p); return q ? shade(q)[2] - want[2] : 0; }), hair = want && findHair(d, W, H, r, eye, size, want);
  return { tone: tone?.hex, bare, dressed, ...headHair(r, dark), ...(hair || {}) };
}
function faceTone(at, L, eye, size) {
  const to = (a, b, f, dy) => ({ x: L[a].x + (L[b].x - L[a].x) * f, y: L[a].y + (L[b].y - L[a].y) * f + dy * size }), out = [{ x: eye.x, y: eye.y - 0.03 * size }, { x: L[0].x, y: (L[0].y + eye.y) / 2 }];
  for (const e of [7, 8]) for (const f of [0.35, 0.5, 0.65]) out.push(to(0, e, f, 0.004), to(0, e, f, 0.014));
  const px = out.map((p) => at(p, 2)).filter((c) => c && c[0] > c[2] * 1.12 && c[0] >= c[1]); return px.length < 4 ? null : toTone(px, 0.4, true);
}
// Hair: grows out from the top and back of the head over everything of the same colour. Long hair hides the back, so the scan has to know where it is.
function findHair(d, W, H, r, eye, size, want) {
  const L = r.lm, kx = W / r.w, ky = H / r.h, ear = { x: (L[7].x + L[8].x) / 2, y: (L[7].y + L[8].y) / 2 }, back = Math.abs(ear.x - L[0].x) > 0.02 * size ? Math.sign(ear.x - L[0].x) : 0, seeds = [], cols = [];
  const on = (x, y) => x >= 0 && y >= 0 && x < r.w && y < r.h && r.mask[y * r.w + x] > 0.5;
  for (const a of back ? [0, 0.02, 0.04, 0.06] : [-0.045, -0.03, 0, 0.03, 0.045]) for (const b of [-0.07, -0.055, -0.04]) { const p = { x: Math.round(ear.x + a * (back || 1) * size), y: Math.round(eye.y + b * size) }; if (!on(p.x, p.y)) continue; const c = patch(d, W, H, p.x * kx, p.y * ky, 2), q = c && shade(c); if (q && (q[2] < want[2] - 0.45 || Math.hypot(q[0] - want[0], q[1] - want[1]) > 0.07)) { seeds.push(p); cols.push(c); } }
  if (cols.length < 3) return null;
  const col = md(cols), c0 = shade(col), step = 2, w = Math.ceil(r.w / step), h = Math.ceil(r.h / step), hair = new Uint8Array(w * h), todo = [];
  const is = (x, y) => { const o = (Math.round(y * step * ky) * W + Math.round(x * step * kx)) * 4, q = shade([d[o], d[o + 1], d[o + 2]]); return on(x * step, y * step) && q[2] < c0[2] + 0.9 && (q[2] < want[2] - 0.45 || c0[2] > want[2] - 0.45) && (q[2] < 4.6 || Math.hypot(q[0] - c0[0], q[1] - c0[1]) < 0.07); };
  const visit = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h || hair[y * w + x] || !is(x, y)) return; hair[y * w + x] = 1; todo.push(x, y); };
  for (const p of seeds) visit(Math.round(p.x / step), Math.round(p.y / step));
  while (todo.length) { const y = todo.pop(), x = todo.pop(); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) visit(x + i, y + j); }
  const isHair = (p) => { const x = Math.round(p.x / step), y = Math.round(p.y / step); let n = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) n += hair[(y + j) * w + x + i] || 0; return n > 4; };
  const sh = (L[11].y + L[12].y) / 2, hip = (L[23].y + L[24].y) / 2, mx = (L[11].x + L[12].x) / 2, hx = (L[23].x + L[24].x) / 2, run = (y) => { let n = 0; const Y = Math.round(y / step); for (let x = 0; x < w; x++) n += hair[Y * w + x] || 0; return n * step; };
  // a dark top can look like more hair; then the middle of the chest is "hair" too
  if ([0.35, 0.5, 0.65].filter((f) => isHair({ x: mx + (hx - mx) * f, y: sh + (hip - sh) * f })).length > 1) return null;
  let len = 0; for (let y = sh; y < hip; y += size * 0.01) if (run(y) > size * 0.02) len = (y - sh) / (hip - sh);
  const jaw = ear.y + 0.035 * size; let out = 0; for (const s of [-1, 1]) { let x = ear.x; while (on(Math.round(x), Math.round(jaw))) x += s; out += Math.abs(x - ear.x); }
  const long = len > 0.1, full = long && out > (back ? 0.2 : 0.175) * size, lum = (col[0] + col[1] + col[2]) / 3;
  return { isHair, hairColor: '#' + col.map((v) => Math.round(v * (lum < 45 ? 0.6 : 0.85)).toString(16).padStart(2, '0')).join(''), ...(long ? { hairStyle: full ? 'waves' : 'long', hairLength: len } : {}) };
}
// A first guess at hair and beard, from how dark the jaw is and how far the hair stands above the eyes. The person can change it.
function headHair(v, dark) {
  if (!dark) return {};
  const L = v.lm, eye = { x: (L[2].x + L[5].x) / 2, y: (L[2].y + L[5].y) / 2 }, mouth = { x: (L[9].x + L[10].x) / 2, y: (L[9].y + L[10].y) / 2 }, H = ((L[27].y + L[28].y) / 2 - eye.y) / 0.89, e = mouth.y - eye.y;
  const jaw = [-0.5, -0.25, 0, 0.25].map((k) => dark({ x: mouth.x + k * e, y: mouth.y + e * 0.55 })), cheek = [-0.45, 0.45].map((k) => dark({ x: mouth.x + k * e, y: mouth.y - e * 0.45 })), beard = [...jaw].sort((a, b) => a - b)[1] < Math.max(...cheek) - 0.35;
  const mx = (L[7].x + L[8].x) / 2, tops = [-0.04, -0.03, 0.03, 0.04].map((k) => { let y = Math.round(eye.y); const x = Math.round(mx + k * H); while (y > 0 && v.mask[y * v.w + x] > 0.5) y--; return (eye.y - y) / H; }).sort((a, b) => a - b), top = tops[1];
  const scalp = dark({ x: eye.x, y: eye.y - 0.055 * H });
  return { beard, hairStyle: top > 0.105 ? 'afro' : top > 0.072 ? 'curly' : scalp > -0.6 ? 'none' : 'short', probe: { cheek, jaw, tops, scalp } };
}
const md = (px) => [0, 1, 2].map((c) => px.map((p) => p[c]).sort((x, y) => x - y)[px.length >> 1]);
function patch(d, W, H, x, y, n = 3) {
  const px = []; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const X = Math.round(x + i), Y = Math.round(y + j), o = (Y * W + X) * 4; if (X >= 0 && Y >= 0 && X < W && Y < H) px.push([d[o], d[o + 1], d[o + 2]]); }
  return px.length > 20 ? md(px) : null;
}
// Skin colour in good light: patches over the chest, stomach and arms, leaning towards the brighter ones because shade only darkens.
function skinTone(d, W, H, lm, w, h) {
  const at = (a, b, f) => ({ x: lm[a].x + (lm[b].x - lm[a].x) * f, y: lm[a].y + (lm[b].y - lm[a].y) * f }), sh = at(11, 12, 0.5), hp = at(23, 24, 0.5), W2 = Math.abs(lm[11].x - lm[12].x), out = [];
  for (const f of [0.12, 0.2, 0.3, 0.42, 0.55, 0.68]) for (const s of [-0.28, -0.14, 0, 0.14, 0.28]) out.push({ x: sh.x + (hp.x - sh.x) * f + s * W2, y: sh.y + (hp.y - sh.y) * f });
  for (const [a, b] of [[11, 13], [12, 14]]) for (const f of [0.3, 0.6]) out.push(at(a, b, f));
  const px = out.map((p) => patch(d, W, H, (p.x / w) * W, (p.y / h) * H, 4)).filter((c) => c && c[0] > c[2] * 1.08 && c[0] >= c[1]); if (px.length < 6) return null;
  return toTone(px, 0.8);
}
function toTone(px, bright, face) {
  px.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]); const raw = md(px), l = px[Math.floor(px.length * bright)], g = (l[0] + l[1] + l[2]) / 3, lit = l.map((v) => Math.round(face ? v * 0.92 : v + (g - v) * 0.12)); // indoor light is warm, so take a little of the orange out
  return { raw, hex: '#' + lit.map((v) => v.toString(16).padStart(2, '0')).join('') };
}
