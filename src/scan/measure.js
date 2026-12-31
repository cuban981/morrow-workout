// Turns two silhouettes plus body landmarks into tape-measure girths. Pure maths so it can be tested in Node.
// view = { mask: Float32Array 0..1, w, h, lm: [{x,y}] in pixels }
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
// girth = factor x ellipse perimeter. Fitted against the app's own 3D bodies, where the true girth is known.
export const FACTORS = {
  male: { neck: 1, chest: 1.11, waist: 1.024, hips: 1.043, arm: 1.085, thigh: 1.004, calf: 0.988 },
  female: { neck: 1, chest: 1.16, waist: 1.04, hips: 1.042, arm: 1.05, thigh: 1.005, calf: 0.992 },
};

export function sample(v, x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const g = (a, b) => (a < 0 || b < 0 || a >= v.w || b >= v.h ? 0 : v.mask[b * v.w + a]);
  return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
}
// Length of body crossed by a line through p in direction (dx,dy), measured out to where the mask drops below half.
export function span(v, p, dx, dy, max = 1e4, trim = false) {
  if (sample(v, p.x, p.y) < 0.5) return 0;
  const go = (s) => { let prev = sample(v, p.x, p.y); for (let t = 1; t < max; t++) { const c = sample(v, p.x + dx * s * t, p.y + dy * s * t); if (c < 0.5) return t - 1 + (prev - 0.5) / (prev - c); prev = c; } return max; };
  const a = go(1), b = go(-1), m = Math.min(a, b);
  return trim && a + b > 4 * m ? 2 * m : a + b; // trim: one side ran into another body part, so mirror the clean side
}
export function extent(v) {
  const row = (y) => { let n = 0; for (let x = 0; x < v.w; x++) if (v.mask[y * v.w + x] > 0.5) n++; return n; };
  const need = Math.max(3, v.w * 0.006); let top = -1, bottom = -1;
  for (let y = 0; y < v.h; y++) if (row(y) > need) { if (top < 0) top = y; bottom = y + 1; }
  return [top, bottom];
}
export const ellipse = (w, d) => { const a = w / 2, b = d / 2, h = ((a - b) / (a + b)) ** 2; return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h))); };
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const steady = (f, at, step) => median([-2, -1, 0, 1, 2].map((k) => f(at + k * step)));

export function checkView(v, kind) {
  const [t, b] = extent(v), L = v.lm, out = [];
  if (t < 0 || (b - t) / v.h < 0.45) return ['Stand closer, so your body fills more of the picture.'];
  if (t <= 1 || b >= v.h - 1) out.push('Your whole body needs to be in the picture, head to feet.');
  if (kind === 'front') {
    const sh = Math.abs(L[11].x - L[12].x), H = b - t;
    if (sh / H < 0.13) out.push('Face the camera straight on for this photo.');
    if (Math.min(Math.abs(L[15].x - L[23].x), Math.abs(L[16].x - L[24].x)) / H < 0.05) out.push('Hold your arms further out from your sides.');
  } else if (Math.abs(L[11].x - L[12].x) / (b - t) > 0.11) out.push('Turn fully side-on for this photo.');
  return out;
}

export function measureScan(front, side, heightCm, sex, F = FACTORS[sex]) {
  const [t, b] = extent(front), cm = heightCm / (b - t), L = front.lm, warn = [];
  const [ts, bs] = extent(side), cs = heightCm / (bs - ts), M = side.lm;
  const sh = mid(L[11], L[12]), hp = mid(L[23], L[24]), at = (f) => lerp(sh, hp, f), step = (b - t) * 0.004;
  const sy = (y) => ts + ((y - t) / (b - t)) * (bs - ts);                 // same height in the side photo
  const shS = mid(M[11], M[12]), hpS = mid(M[23], M[24]);
  const cx = (y) => hpS.x + (shS.x - hpS.x) * Math.min(1, Math.max(0, (hpS.y - y) / (hpS.y - shS.y)));
  const wide = (p) => steady((y) => span(front, { x: p.x, y }, 1, 0), p.y, step) * cm;
  const deep = (y, x) => steady((q) => span(side, { x: x ?? cx(q), y: q }, 1, 0), sy(y), step) * cs;
  const raw = {}, dims = {};
  const put = (k, w, d) => { raw[k] = ellipse(w, d); dims[k] = [w, d]; };
  const torso = { chest: 0.25, waist: sex === 'female' ? 0.58 : 0.7, hips: 1.01 };
  for (const k in torso) { const p = at(torso[k]); put(k, wide(p), deep(p.y)); }
  // The chest line runs through the armpits, so take the width just below, where the arms have left the outline.
  const limit = Math.hypot(L[11].x - L[12].x, L[11].y - L[12].y) * cm * 1.22; let cw = 0;
  for (let f = 0.33; f < 0.5 && !cw; f += 0.03) { const w = wide(at(f)); if (w < limit) cw = w; }
  if (!cw) { warn.push('Your arms touched your chest outline, so the chest figure is a rough one.'); cw = limit; }
  put('chest', cw, dims.chest[1]);
  // neck: narrowest place between the chin and shoulders, in both photos
  const ear = mid(L[7], L[8]); let nw = 1e9, nd = 1e9;
  for (let f = 0.42; f < 0.8; f += 0.03) {
    const p = lerp(ear, sh, f), w = span(front, p, 1, 0) * cm; if (w > 4) nw = Math.min(nw, w);
    const e = mid(M[7], M[8]), q = lerp(e, shS, f), d = span(side, q, 1, 0) * cs; if (d > 4) nd = Math.min(nd, d);
  }
  put('neck', nw, nd > nw * 1.45 || nd < nw * 0.75 ? nw * 1.08 : nd);
  // limbs: average left and right, measured across the limb
  const limb = (a, c, f) => { const p = lerp(L[a], L[c], f), l = Math.hypot(L[c].x - L[a].x, L[c].y - L[a].y), nx = -(L[c].y - L[a].y) / l, ny = (L[c].x - L[a].x) / l; return median([-0.03, 0, 0.03].map((e) => span(front, lerp(L[a], L[c], f + e), nx, ny, (b - t) * 0.1, true))) * cm; };
  const arm = (limb(11, 13, 0.52) + limb(12, 14, 0.52)) / 2; put('arm', arm, arm);
  const legs = (f0, f1, f) => {
    const l = lerp(L[f0], L[f1], f), r = lerp(L[f0 + 1], L[f1 + 1], f), y = (l.y + r.y) / 2;
    let w = (wide(l) + wide(r)) / 2; const gap = Math.abs(l.x - r.x) * cm;
    if (w > gap * 1.35) { w /= 2; warn.push('Your legs touched in the front photo. Standing with feet wider apart measures them better.'); }
    const q = lerp(mid(M[f0], M[f0 + 1]), mid(M[f1], M[f1 + 1]), f); return [w, deep(y, q.x)];
  };
  put('thigh', ...legs(23, 25, 0.35)); put('calf', ...legs(25, 27, 0.29));
  const out = {}; for (const k in raw) out[k] = raw[k] * F[k];
  out.shoulders = Math.hypot(L[11].x - L[12].x, L[11].y - L[12].y) * cm * (sex === 'female' ? 1 : 1.08);
  const bad = Object.entries(out).filter(([, v]) => !(v > 8 && v < 220)).map(([k]) => k);
  for (const k of bad) delete out[k];
  if (Math.abs(extentRatio(front, side)) > 0.25) warn.push('The two photos were taken from different distances. Keep the phone in one place for both.');
  return { cm: out, raw, dims, warnings: [...new Set(warn)], missing: bad };
}
const extentRatio = (a, b) => { const [t, c] = extent(a), [u, d] = extent(b); return Math.log(((c - t) / a.h) / ((d - u) / b.h)); };
