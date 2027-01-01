// Reads a photo on this device. The heavy work runs in a worker so the page stays responsive, and every step has a time limit.
import * as local from './detect.js';
import { readBeard, readHair, nameBeard, nameHair, UNIT, SIZE } from './head.js';
const even = (v) => Math.max(4, Math.round(v / 4) * 4); // the body model stops dead on widths that aren't a multiple of 4
const BIG = 2200, MAX = 960; // long side in pixels: plenty for an outline, light enough for a phone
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
      else if (d.ready) { up = true; clearTimeout(t); ok({ detect: (image, what) => new Promise((y, z) => { const id = ++n; jobs.set(id, { ok: y, no: z }); watch(30000); w.postMessage({ id, image, what }, [image.data.buffer]); }) }); }
      else if (d.failed) fail(new Error(d.failed));
      else if (/abort|unreachable|memory/i.test(d.error || '')) fail(new Error(d.error)); // the model is gone for good, so start a new one next time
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
    await local.prepare(at, false, tell); return { detect: async (image, what) => local.detect(image, what) };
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
  const at = (max) => { const k = Math.min(1, max / Math.max(sw, sh)), c = document.createElement('canvas'); c.width = even(sw * k); c.height = even(sh * k); const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(el, 0, 0, c.width, c.height); return c; };
  const c = at(MAX); if (Math.max(sw, sh) > MAX * 1.2) c.big = at(BIG); // a sharper copy, only for reading the head
  if (url) { el.src = ''; URL.revokeObjectURL(url); }
  return c;
}

export async function analyse(base, canvas) {
  const { width: W, height: H } = canvas, px = canvas.getContext('2d', { willReadFrequently: true }), body = async () => { const e = await loadVision(base); return [e, await e.detect(px.getImageData(0, 0, W, H))]; };
  const [eng, r] = await body().catch((e) => { if (e instanceof ScanTimeout) throw e; console.warn('scan restarted', e); return body(); }); // one fresh start if the model stopped
  if (!r) return { error: 'No person found. Use a plain background and good light.' };
  const person = { ...r, ...look(px.getImageData(0, 0, W, H).data, W, H, r) };
  try { Object.assign(person, await headOf(eng, canvas, person)); } catch (e) { console.warn('head', e); } // the body still counts if the head can't be read
  if (canvas.big) { canvas.big.width = canvas.big.height = 0; canvas.big = null; }
  return person;
}

// Reads the head from the sharper copy: face points, hair and beard. Sizes are in photo pixels of r (the body reading).
async function headOf(eng, canvas, r) {
  const src = canvas.big || canvas, q = src.width / r.w, L = r.lm, eye = { x: (L[2].x + L[5].x) / 2, y: (L[2].y + L[5].y) / 2 }, ear = { x: (L[7].x + L[8].x) / 2, y: (L[7].y + L[8].y) / 2 }, tall = ((L[27].y + L[28].y) / 2 - eye.y) / 0.89;
  const c = document.createElement('canvas'); c.width = c.height = SIZE; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
  const crop = (x, y, size) => { g.fillStyle = '#888'; g.fillRect(0, 0, SIZE, SIZE); g.drawImage(src, x * q, y * q, size * q, size * q, 0, 0, SIZE, SIZE); return g.getImageData(0, 0, SIZE, SIZE); };
  const find = async (size) => { const x = ear.x - size / 2, y = eye.y - size * 0.45, f = await eng.detect(crop(x, y, size), 'face'); return f && f.points.map((p) => ({ x: x + (p.x * size) / SIZE, y: y + (p.y * size) / SIZE })); };
  let P = (await find(tall * 0.26)) || (await find(tall * 0.42)); const faced = !!P;
  if (P && Math.hypot(P[168].x - eye.x, P[168].y - eye.y) > tall * 0.07) P = null; // that was someone else, or a picture on the wall
  if (!P) { P = []; P[168] = { x: eye.x + (ear.x - eye.x) * 0.15, y: eye.y - tall * 0.004 }; P[152] = { x: P[168].x, y: P[168].y + tall * 0.068 }; }
  const V = Math.hypot(P[152].x - P[168].x, P[152].y - P[168].y), size = (V * SIZE) / UNIT, ox = P[168].x - size / 2, oy = P[168].y - size * 0.42, near = crop(ox, oy, size), copy = new ImageData(near.data.slice(), SIZE, SIZE), m = await eng.detect(copy, 'hair'); if (!m) return {};
  const Q = []; P.forEach((p, i) => { Q[i] = { x: ((p.x - ox) * SIZE) / size, y: ((p.y - oy) * SIZE) / size }; });
  const hairAt = (x, y) => (m.mask[Math.min(m.h - 1, Math.round((y * m.h) / SIZE)) * m.w + Math.min(m.w - 1, Math.round((x * m.w) / SIZE))] || 0) / 255, hair = readHair(near, hairAt, Q), beard = faced && P.length > 400 ? readBeard(near, hairAt, Q) : null;
  // the whole upper body, for how far long hair reaches and which parts of the outline are hair
  const wide = tall * 0.95, wx = ear.x - wide / 2, wy = eye.y - wide * 0.2, far = await eng.detect(crop(wx, wy, wide), 'hair'), M = (x, y) => { const X = Math.round(((x - wx) / wide) * far.w), Y = Math.round(((y - wy) / wide) * far.h); return X >= 0 && Y >= 0 && X < far.w && Y < far.h && far.mask[Y * far.w + X] > 110; };
  const on = (x, y) => M(x, y) && r.mask[Math.round(y) * r.w + Math.round(x)] > 0.4, sh = (L[11].y + L[12].y) / 2, hip = (L[23].y + L[24].y) / 2, step = tall / 250; let low = eye.y, miss = 0;
  for (let y = eye.y; y < Math.min(r.h - 1, eye.y + tall * 0.7); y += step) { let n = 0; for (let x = ear.x - tall * 0.22; x < ear.x + tall * 0.22; x += step) if (on(x, y)) n++; if (n * step > tall * 0.014) { low = y; miss = 0; } else if (++miss > 6) break; } // one unbroken fall of hair, so dark trousers don't count
  const isHair = (p) => { let n = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (M(p.x + i * 2, p.y + j * 2)) n++; return n > 4; }, out = { head: { hair, beard, low: ((sh - low) / tall) * 17 }, isHair, hairLength: low > sh ? (low - sh) / (hip - sh) : 0 };
  const skin = beard?.skin.filter((c) => c[0] > c[2] * 1.05 && c[0] >= c[1] * 0.98); if (skin?.length > 7) out.tone = toTone(skin, 0.5, true).hex;
  return out;
}

// Hair, facial hair and skin from both photos together.
export function lookOf(front, side, sex) {
  const f = front.head, s = side.head, out = {}; if (front.tone || side.tone) out.skin = front.tone || side.tone;
  if (!f && !s) { if (front.hairStyle) out.hairStyle = front.hairStyle; if (front.hairColor) out.hair = front.hairColor; return out; }
  const n = nameHair(f?.hair, s?.hair, Math.min(f?.low ?? 9, s?.low ?? 9), sex === 'female', f?.low); out.hairStyle = n.hairStyle; out.hairFit = n.hairFit; if (n.hairColor) out.hair = n.hairColor;
  const b = sex === 'male' ? nameBeard([f?.beard, s?.beard]) : null; out.beard = b?.beard || 'none'; out.beardFit = b?.beardFit; out.beardColor = b?.beardColor; return out;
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
  const hair = want && findHair(d, W, H, r, eye, size, want);
  return { tone: tone?.hex, bare, dressed, ...(hair || {}) };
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
