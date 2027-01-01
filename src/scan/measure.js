// Reads body outlines from two photos. Pure maths so it can be tested in Node.
// view = { mask: Float32Array 0..1, w, h, lm: [{x,y,v}] in pixels, bare?: fn(x,y) -> is this skin }
// The result is a list of widths and depths at many heights. model.fit() then finds the body that explains them,
// so a mirror selfie, a raised phone arm, loose shorts, shoes or big hair do not spoil the figure.
import { linsolve } from '../body/model.js';
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
// Eye line to ankle as a share of height, and how much of the outline the detector shaves off or adds at each level.
// Both were fitted on this app's own 3D bodies, where the true sizes are known.
export const REACH = 0.89;
export const BIAS = { 't0.36w': 1.037, 't0.36d': 1.037, 't0.44w': 1.031, 't0.44d': 1.022, 't0.52w': 1.032, 't0.52d': 1.019, 't0.6w': 1.033, 't0.6d': 1.013, 't0.68w': 1.022, 't0.68d': 1.012, 't0.76w': 1.033, 't0.76d': 1.019, 't0.84w': 1.048, 't0.84d': 1.022, 't0.92w': 1.055, 't0.92d': 1.005, 't1w': 1.06, 't1d': 1.013, 't1.06w': 1.074, 't1.06d': 0.989, 'h0.3w': 1.056, 'h0.3d': 1.044, 'h0.45w': 1.046, 'h0.45d': 1.031, 'h0.6w': 1.049, 'h0.6d': 1.046, 'h0.75w': 1.047, 'h0.75d': 1.044, 'h0.88w': 1.035, 'h0.88d': 1.037, 's0.15w': 1.027, 's0.15d': 1.029, 's0.29w': 1.028, 's0.29d': 1.042, 's0.42w': 1.049, 's0.42d': 1.073, 's0.56w': 1.088, 's0.56d': 1.12, 's0.7w': 1.138, 's0.7d': 1.164, arm: 0.845, neck: 1.013, shoulders: 0.985 };
const TORSO = [0.36, 0.44, 0.52, 0.6, 0.68, 0.76, 0.84, 0.92, 1.0, 1.06], LEG = { thigh: [0.3, 0.45, 0.6, 0.75, 0.88], shin: [0.15, 0.29, 0.42, 0.56, 0.7] };

export function sample(v, x, y) {
  if (v.rot) { const { c, s, ox, oy } = v.rot, dx = x - ox, dy = y - oy; x = ox + dx * c + dy * s; y = oy - dx * s + dy * c; }
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const g = (a, b) => (a < 0 || b < 0 || a >= v.w || b >= v.h ? 0 : v.mask[b * v.w + a]);
  return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
}
// Distance from p to the edge of the body in one direction.
export function reach(v, p, dx, dy, max = 1e4) {
  let prev = sample(v, p.x, p.y); if (prev < 0.5) return 0;
  for (let t = 1; t < max; t++) { const c = sample(v, p.x + dx * t, p.y + dy * t); if (c < 0.5) return t - 1 + (prev - 0.5) / (prev - c); prev = c; }
  return max;
}
// Where the camera stood. A phone held at eye level a few steps away makes the chest look big and the legs small,
// so the scale is worked out for every height from where the joints appear. JOINTS: eyes, shoulders, hips, knees, ankles as a share of height,
// as the detector sees them on this app's own 3D bodies.
const JOINTS = { front: [0.935, 0.797, 0.505, 0.262, 0.052], side: [0.945, 0.823, 0.509, 0.282, 0.045] };
export function findCamera(v, kind, height) {
  const L = v.lm, ys = [[2, 5], [11, 12], [23, 24], [25, 26], [27, 28]].map(([a, b]) => mid(L[a], L[b]).y), zs = JOINTS[kind].map((f) => f * height), cy = v.h / 2, size = ys[4] - ys[0], f0 = 0.6 * Math.hypot(v.w, v.h);
  const see = ([h, d, t, k], z) => { const D = Math.exp(d), c = Math.cos(t), s = Math.sin(t), u = h - z; return cy + (f0 * Math.exp(k) * (u * c - D * s)) / (D * c + u * s); };
  const mu = [125, Math.log((f0 * height * 0.88) / size), 0.08, 0], sd = [35, 0.35, 0.25, 0.3], tol = size * 0.016;
  const err = (q) => [...zs.map((z, i) => (see(q, z) - ys[i]) / tol), ...mu.map((m, i) => (q[i] - m) / sd[i])], sum = (e) => e.reduce((s, x) => s + x * x, 0);
  let q = [...mu], e = err(q), damp = 0.01;
  for (let it = 0; it < 40; it++) {
    const J = q.map((_, i) => { const p = [...q], s = sd[i] * 1e-3; p[i] += s; return err(p).map((x, j) => (x - e[j]) / s); });
    const A = q.map((_, a) => q.map((_, b) => J[a].reduce((s, x, j) => s + x * J[b][j], 0) * (a === b ? 1 + damp : 1))), step = linsolve(A, q.map((_, a) => -J[a].reduce((s, x, j) => s + x * e[j], 0))), p = q.map((x, i) => x + step[i]), n = err(p);
    if (sum(n) < sum(e)) { const done = sum(e) - sum(n) < 1e-5; q = p; e = n; damp *= 0.3; if (done) break; } else damp *= 8;
  }
  const [h, d, t, k] = q, D = Math.exp(d), c = Math.cos(t), s = Math.sin(t), f = f0 * Math.exp(k), up = (y) => { const r = (y - cy) / f; return (D * (r * c + s)) / (c - r * s); };
  return { cm: (y) => (D * c + up(y) * s) / f, z: (y) => h - up(y), y: (z) => see(q, z), height: h, distance: D, tilt: t };
}
// Turns the picture so the body stands upright, for tilted phones and leaning mirrors.
export function upright(v) {
  const L = v.lm, a = mid(L[11], L[12]), b = mid(L[27], L[28]), t = clamp(Math.atan2(a.x - b.x, b.y - a.y), -0.3, 0.3);
  const c = Math.cos(t), s = Math.sin(t), ox = v.w / 2, oy = v.h / 2;
  const lm = L.map((p) => { const dx = p.x - ox, dy = p.y - oy; return { ...p, x: ox + dx * c + dy * s, y: oy - dx * s + dy * c }; });
  return { ...v, lm, rot: { c, s: -s, ox, oy } };
}
const eyes = (L) => mid(L[2], L[5]), tall = (L) => (mid(L[27], L[28]).y - eyes(L).y) / REACH; // height in pixels, ignoring hair and shoes

export function checkView(v, kind) {
  const L = v.lm, out = [], H = tall(L), foot = Math.max(L[27].y, L[28].y);
  if (Math.min(L[27].v ?? 1, L[28].v ?? 1) < 0.3 && Math.max(L[27].v ?? 1, L[28].v ?? 1) < 0.5 || foot + H * 0.02 > v.h || eyes(L).y - H * 0.03 < 0) return ['Your whole body needs to be in the picture, head to ankles.'];
  if (H / v.h < 0.4) return ['Stand closer, so your body fills more of the picture.'];
  const sh = Math.abs(L[11].x - L[12].x) / H;
  if (kind === 'front' && sh < 0.12) out.push('Face the camera straight on for this photo.');
  if (kind === 'side' && sh > 0.16) out.push('Turn further to your side for this photo.');
  return out;
}

// How far the body is from a true side view, from how wide the shoulders and hips still look.
export function yawOf(front, side) {
  const F = front.lm, S = side.lm, hf = tall(F), hs = tall(S);
  const r = (a, b, floor) => clamp((Math.abs(S[a].x - S[b].x) / hs - floor) / (Math.abs(F[a].x - F[b].x) / hf), 0, 0.8);
  return Math.asin((r(11, 12, 0.02) + r(23, 24, 0.01)) / 2);
}
// A clothed edge is only a limit: the body is somewhere inside it. So it can slim the figure but all but never widen it.
const LIMIT = 0.002, FABRIC = 1; // FABRIC: cm of cloth and air across a snug outfit

export function readOutline(front0, side0, height, bias = BIAS) {
  const front = upright(front0), side = upright(side0), F = front.lm, S = side.lm, cf = findCamera(front, 'front', height), cs = findCamera(side, 'side', height), H = tall(F), warnings = [], outline = [];
  const yaw = yawOf(front, side), fix = (seg, f, k, v) => v / (bias[`${seg}${f}${k}`] || 1);
  const steady = (fn, y, step) => { const a = [-2, -1, 0, 1, 2].map((k) => fn(y + k * step)).filter((x) => x > 0); return a.length > 2 ? median(a) : 0; };
  // where each arm's centre line crosses a height
  const armAt = (L, k, y) => { for (const [a, b] of [[11 + k, 13 + k], [13 + k, 15 + k], [15 + k, 19 + k]]) { const p = L[a], q = L[b]; if ((p.y <= y && q.y >= y) || (q.y <= y && p.y >= y)) return p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y || 1); } return null; };
  const r = H * 0.022; // a slim arm's half width
  // the spot a share f of the way from one joint to the next, allowing for the camera's angle
  const between = (cam, a, b, f) => { const za = cam.z(a.y), zb = cam.z(b.y), y = cam.y(za + (zb - za) * f); return lerp(a, b, (y - a.y) / (b.y - a.y || 1)); };
  // does the outline end in hair here? Then it says nothing about the body.
  const hairy = (v0, v, c, y, ends, size) => !!v0.isHair && ends.some((d, i) => d > 0 && v0.isHair(back(v, { x: c + (i ? 1 : -1) * (d - size * 0.008), y })));
  const shF = mid(F[11], F[12]), hpF = mid(F[23], F[24]), shS = mid(S[11], S[12]), hpS = mid(S[23], S[24]);
  const covered = (seg, L, v) => { const a = seg === 'thigh' ? 23 : 25; return v.bare ? [0, 1].filter((k) => !v.bare(lerp(L[a + k], L[a + 2 + k], 0.5))).length > 0 : false; }, skin = front0.bare && { bare: (p) => front0.bare(back(front, p)) };
  const shorts = skin ? covered('thigh', F, skin) : false, over = shorts ? 0.03 : 0, top = front0.dressed ? LIMIT : 0, topS = side0.dressed || top ? LIMIT : 0, legs = skin && front0.dressed && covered('shin', F, skin) ? LIMIT : 0;
  const under = (cm, clothed) => (cm > 4 && clothed ? cm - FABRIC : cm);
  let armsClose = 0;
  for (const f of TORSO) {
    const p = between(cf, shF, hpF, f), hip = f > 0.86;
    const w = steady((y) => {
      const c = lerp(shF, hpF, (y - shF.y) / (hpF.y - shF.y)).x, sides = [-1, 1].map((s) => { const d = reach(front, { x: c, y }, s, 0), hit = [0, 1].map((k) => armAt(F, k, y)).some((ax) => ax != null && (ax - c) * s > 0 && d > (ax - c) * s - r * 0.4); return { d, hit }; });
      if (hairy(front0, front, c, y, sides.map((q) => q.d), H)) return 0;
      const ok = sides.filter((q) => !q.hit); return ok.length === 2 ? sides[0].d + sides[1].d : ok.length ? 2 * ok[0].d : 0;
    }, p.y, H * 0.004) * cf.cm(p.y);
    if (!w) armsClose++;
    const q = between(cs, shS, hpS, f); let arm = false;
    const d = steady((y) => {
      const c = lerp(shS, hpS, (y - shS.y) / (hpS.y - shS.y)).x, ds = [-1, 1].map((s) => reach(side, { x: c, y }, s, 0));
      if (hairy(side0, side, c, y, ds, H)) return 0;
      for (const k of [0, 1]) { const ax = armAt(S, k, y); if (ax != null && (ax - c > ds[1] * 0.5 || c - ax > ds[0] * 0.5)) arm = true; }
      return ds[0] + ds[1];
    }, q.y, tall(S) * 0.004) * cs.cm(q.y);
    outline.push({ seg: 'torso', f, w: under(fix('t', f, 'w', w), top) || 0, d: under(fix('t', f, 'd', d), topS) || 0, over: top || (hip ? over : 0), overD: arm ? 0.06 : topS || (hip ? over : 0), yaw });
  }
  if (armsClose > 3) warnings.push('Your arms hid part of your waist. Holding them a little away from your sides gives a better reading.');
  for (const seg of ['thigh', 'shin']) for (const f of LEG[seg]) {
    const a = seg === 'thigh' ? 23 : 25, ws = [0, 1].map((k) => {
      const p = between(cf, F[a + k], F[a + 2 + k], f), other = lerp(F[a + 1 - k], F[a + 3 - k], f), s = Math.sign(p.x - other.x) || 1, gap = Math.abs(p.x - other.x);
      return steady((y) => { const out = reach(front, { x: p.x, y }, s, 0), inn = reach(front, { x: p.x, y }, -s, 0); return inn > gap * 0.5 ? (seg === 'thigh' && f < 0.5 ? 0 : 2 * out) : out + inn; }, p.y, H * 0.003) * cf.cm(p.y);
    }).filter((x) => x > 0);
    const w = ws.length ? ws.reduce((x, y) => x + y) / ws.length : 0;
    // Side: only when the legs overlap or stand clear of each other, so one leg is measured and not two.
    const ds = [0, 1].map((k) => { const p = between(cs, S[a + k], S[a + 2 + k], f); return steady((y) => reach(side, { x: p.x, y }, 1, 0) + reach(side, { x: p.x, y }, -1, 0), p.y, H * 0.003) * cs.cm(p.y); }).filter((x) => x > 0), d = ds.length ? Math.min(...ds) : 0;
    const clothed = legs || (seg === 'thigh' && f < 0.85 ? over : 0);
    outline.push({ seg, f, w: under(fix(seg[0] === 't' ? 'h' : 's', f, 'w', w), legs) || 0, d: under(fix(seg[0] === 't' ? 'h' : 's', f, 'd', d), legs) || 0, over: clothed, overD: Math.min(clothed || 1, 0.15), leg: 1 });
  }
  if (top) warnings.push('Your clothes cover your shape, so this figure leans mostly on your height and weight. For your real shape, scan in underwear or snug clothes.');
  else if (shorts) warnings.push('Loose shorts hide your hips and thighs, so those two lean on your height and weight.');
  // Arm: across the upper arm. A bent arm bulges, so a hanging one wins.
  const girths = {}, sigmas = {}, overs = {}, armW = [0, 1].map((k) => {
    const s = F[11 + k], e = F[13 + k], h = F[15 + k], l = dist(s, e), bend = ((s.x - e.x) * (h.x - e.x) + (s.y - e.y) * (h.y - e.y)) / (l * dist(h, e) || 1); if (l < H * 0.1) return null;
    const nx = -(e.y - s.y) / l, ny = (e.x - s.x) / l, at = [0.6, 0.66, 0.72, 0.78, 0.84].map((f) => { const p = lerp(s, e, f), a = reach(front, p, nx, ny, H * 0.12), b = reach(front, p, -nx, -ny, H * 0.12), m = Math.min(a, b); return a + b > 2.3 * m ? 2.05 * m : a + b; }).filter((x) => x > 0);
    return at.length ? { w: at.sort((x, y) => x - y)[1] * cf.cm((s.y + e.y) / 2), straight: bend < -0.5 } : null;
  }).filter(Boolean), hang = armW.filter((a) => a.straight), use = hang.length ? hang : armW;
  if (use.length) { girths.arm = Math.PI * (use.reduce((s, a) => s + a.w, 0) / use.length) / (bias.arm || 1); const sleeve = skin && [0, 1].some((k) => !skin.bare(lerp(F[11 + k], F[13 + k], 0.6))); sigmas.arm = sleeve ? 0.15 : 0.07; if (sleeve) overs.arm = LIMIT; }
  // Neck: the narrowest place under the jaw. A beard or raised shoulders only make it look wider, so it counts for little.
  let nw = 1e9; const ear = mid(F[7], F[8]); for (let f = 0.42; f < 0.85; f += 0.03) { const p = lerp(ear, shF, f), w = (reach(front, p, 1, 0) + reach(front, p, -1, 0)) * cf.cm(p.y); if (w > 4) nw = Math.min(nw, w); }
  if (nw < 19 && !(front0.hairLength > 0)) { girths.neck = Math.PI * nw * 1.03 / (bias.neck || 1); sigmas.neck = 0.09; }
  girths.shoulders = (dist(F[11], F[12]) * cf.cm(shF.y)) / (bias.shoulders || 1); sigmas.shoulders = 0.07;
  for (const k of Object.keys(girths)) if (!(girths[k] > 10 && girths[k] < 90)) delete girths[k];
  return { outline: outline.filter((o) => o.w > 4 || o.d > 4), girths, sigmas, overs, warnings, yaw, shorts, dressed: !!top, cams: [cf, cs] };
}
const back = (v, p) => { const { c, s, ox, oy } = v.rot, dx = p.x - ox, dy = p.y - oy; return { x: ox + dx * c + dy * s, y: oy - dx * s + dy * c }; };

// Photos in, body shape and girths out.
export function measureScan(model, front, side, person) {
  const r = readOutline(front, side, person.height), typical = model.typical(person).m, hidden = {};
  // Under clothes nothing shows a fuller torso than usual for this height and weight, so don't guess one. The scales may also have weighed the clothes.
  if (r.dressed) { hidden.massSigma = 0.05; hidden.girths = { ...r.girths }; hidden.sigmas = { ...r.sigmas }; hidden.overs = { ...r.overs, shoulders: 0.2 }; for (const k of ['chest', 'waist', 'hips']) { hidden.girths[k] = typical[k]; hidden.sigmas[k] = 0.02; hidden.overs[k] = LIMIT; } }
  const fit = model.fit({ ...person, ...r, ...hidden }), { misfit, ...shape } = fit, cm = model.measure(model.shape(shape), person.sex, person.height);
  const off = misfit[0][0] * (hidden.massSigma || 0.03);
  if (Math.abs(off) > 0.09) r.warnings.push('The photos and your weight don\u2019t quite agree. Check your height and weight, or correct any size below.');
  return { cm, shape, typical, ...r };
}
