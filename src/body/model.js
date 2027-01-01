// Parametric body: turns measurements into a mesh. Pure maths, no rendering, runs in Node for tests.
export const MEASURES = ['neck', 'chest', 'waist', 'hips', 'arm', 'thigh', 'calf'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TYPES = { int8: Int8Array, uint8: Uint8Array, uint16: Uint16Array, int16: Int16Array, float32: Float32Array };

export class BodyModel {
  constructor(meta, buffer) {
    this.meta = meta;
    this.n = meta.nv + meta.nj;
    this.a = {};
    for (const [k, [off, len, type]] of Object.entries(meta.arrays)) this.a[k] = new TYPES[type](buffer, off, len);
    this.boneIndex = Object.fromEntries(meta.bones.map(([b], i) => [b, i]));
    this.#parts();
  }

  joint(P, i) { const o = (this.meta.nv + i) * 3; return [P[o], P[o + 1], P[o + 2]]; }
  bone(P, name) { return this.joint(P, this.boneIndex[name]); }

  // Triangle lists per body part, so slicing the torso never catches an arm.
  #parts() {
    const { nv, bones } = this.meta, { skinIndex: si, skinWeight: sw, geo, tri } = this.a;
    const w = (v, re) => { let s = 0; for (let k = 0; k < 4; k++) if (re.test(bones[si[v * 4 + k]][0])) s += sw[v * 4 + k]; return s / 255; };
    const arm = new Float32Array(nv), armL = new Float32Array(nv);
    for (let v = 0; v < nv; v++) { arm[v] = w(v, /^(uarm|farm|hand)/); armL[v] = w(v, /^(uarm|farm)L/); }
    this.armWeight = arm; const trunk = [], left = [];
    for (let t = 0; t < tri.length; t += 3) {
      const f = [geo[tri[t]], geo[tri[t + 1]], geo[tri[t + 2]]];
      if (Math.min(...f.map((v) => armL[v])) > 0.35) left.push(...f);
      else if (Math.max(...f.map((v) => arm[v])) < 0.5) trunk.push(...f);
    }
    this.parts = { trunk: Uint16Array.from(trunk), armL: Uint16Array.from(left) };
  }

  #addTarget(P, name, k) {
    if (!k) return;
    const q = this.a['t:' + name], idx = this.a['i:' + name], s = this.meta.targets[name] * k;
    if (idx) for (let i = 0; i < idx.length; i++) { const o = idx[i] * 3; P[o] += q[i * 3] * s; P[o + 1] += q[i * 3 + 1] * s; P[o + 2] += q[i * 3 + 2] * s; }
    else for (let i = 0; i < q.length; i++) P[i] += q[i] * s;
  }

  // p: {sex, muscle 0..1, weight 0..1 (a little past either end is fine), local: {waist: -1.3..1.3, ...}}
  shape(p) {
    const P = new Float32Array(this.a['base:' + p.sex]);
    const tri = (v) => ({ min: Math.max(0, 1 - 2 * v), ave: 1 - Math.abs(2 * v - 1), max: Math.max(0, 2 * v - 1) });
    const m = tri(clamp(p.muscle, 0, 1)), w = tri(p.weight);
    for (const a in m) for (const b in w) this.#addTarget(P, `${p.sex}:${a}:${b}`, m[a] * w[b]);
    for (const [k, v] of Object.entries(p.local || {})) this.#addTarget(P, `${k}:${v < 0 ? 'decr' : 'incr'}`, Math.abs(v));
    return P;
  }

  extent(P) { let lo = 1e9, hi = -1e9; for (let i = 1; i < this.meta.nv * 3; i += 3) { if (P[i] < lo) lo = P[i]; if (P[i] > hi) hi = P[i]; } return [lo, hi]; }

  // Tape-measure girth: convex hull of the cut through one body part.
  girth(P, part, point, normal, side = 0, radius = 1e9) {
    const F = this.parts[part], [px, py, pz] = point, [nx, ny, nz] = normal;
    const ref = Math.abs(ny) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let ux = ref[1] * nz - ref[2] * ny, uy = ref[2] * nx - ref[0] * nz, uz = ref[0] * ny - ref[1] * nx;
    const l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    const pts = [], d = (o) => (P[o] - px) * nx + (P[o + 1] - py) * ny + (P[o + 2] - pz) * nz;
    for (let t = 0; t < F.length; t += 3) {
      const o = [F[t] * 3, F[t + 1] * 3, F[t + 2] * 3];
      if (side && P[o[0]] * side < 0) continue;
      const e = [d(o[0]), d(o[1]), d(o[2])];
      for (let k = 0; k < 3; k++) {
        const a = k, b = (k + 1) % 3;
        if (e[a] > 0 === e[b] > 0) continue;
        const s = e[a] / (e[a] - e[b]);
        const x = P[o[a]] + (P[o[b]] - P[o[a]]) * s - px, y = P[o[a] + 1] + (P[o[b] + 1] - P[o[a] + 1]) * s - py, z = P[o[a] + 2] + (P[o[b] + 2] - P[o[a] + 2]) * s - pz;
        const q = [x * ux + y * uy + z * uz, x * vx + y * vy + z * vz];
        if (Math.hypot(q[0], q[1]) < radius) pts.push(q);
      }
    }
    return hull(pts);
  }

  levels(P, sex) {
    const sh = this.bone(P, 'uarmL'), hip = this.bone(P, 'thighL'), kn = this.bone(P, 'shinL'), an = this.bone(P, 'footL');
    const at = (f) => sh[1] + (hip[1] - sh[1]) * f;
    return { chest: at(0.25), waist: at(sex === 'female' ? 0.58 : 0.7), hips: at(1.01), thigh: hip[1] + (kn[1] - hip[1]) * 0.35, calf: kn[1] + (an[1] - kn[1]) * 0.29 };
  }

  measureOne(P, key, sex, cm) {
    const Y = [0, 1, 0], L = this.levels(P, sex);
    if (key === 'shoulders') { const a = this.bone(P, 'uarmL'), b = this.bone(P, 'uarmR'); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * cm; }
    if (key === 'neck') { const a = this.bone(P, 'neck'), b = this.bone(P, 'head'); return this.girth(P, 'trunk', [0, a[1] + (b[1] - a[1]) * 0.3, a[2]], norm([0, 1, 0.25])) * cm; }
    if (key === 'arm') { const a = this.bone(P, 'uarmL'), b = this.bone(P, 'farmL'); return this.girth(P, 'armL', mix(a, b, 0.52), norm(sub(b, a)), 0, 1.2) * cm; }
    const side = key === 'thigh' || key === 'calf' ? 1 : 0;
    return this.girth(P, 'trunk', [0, L[key], 0], Y, side) * cm;
  }

  measure(P, sex, heightCm) {
    const [lo, hi] = this.extent(P), cm = heightCm / (hi - lo), out = {};
    for (const k of [...MEASURES, 'shoulders']) out[k] = this.measureOne(P, k, sex, cm);
    return out;
  }

  // Body mass from volume, at roughly the density of a person.
  mass(P, heightCm, sex = 'male') {
    const { geo, tri } = this.a, [lo, hi] = this.extent(P), k = (heightCm / (hi - lo)) ** 3; let v = 0;
    for (let t = 0; t < tri.length; t += 3) {
      const a = geo[tri[t]] * 3, b = geo[tri[t + 1]] * 3, c = geo[tri[t + 2]] * 3;
      v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) + P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
    }
    return Math.abs(v / 6) * k * DENSITY[sex];
  }

  // A typical body for someone's height and weight, used until real measurements exist.
  typical({ sex, height, weight }) {
    let a = -0.6, b = 1.7; const at = (t) => ({ sex, muscle: 0.5 - clamp(t - 0.35, 0, 0.65) * 0.45, weight: t, local: sex === 'female' ? { ...FEMALE } : {} });
    for (let i = 0; i < 11; i++) { const c = (a + b) / 2; if (this.mass(this.shape(at(c)), height, sex) > weight) b = c; else a = c; }
    const p = at((a + b) / 2); return { ...p, m: this.measure(this.shape(p), sex, height) };
  }

  // Width and depth of a level cut, in model units. yaw: how far the depth picture is from a true side view.
  cut(P, y, leg, yaw = 0) {
    const F = this.#band(y), cy = Math.cos(yaw), sy = Math.sin(yaw); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let t = 0; t < F.length; t += 3) {
      const o = [F[t] * 3, F[t + 1] * 3, F[t + 2] * 3]; if (leg && P[o[0]] < 0) continue;
      for (let k = 0; k < 3; k++) {
        const a = o[k], b = o[(k + 1) % 3], ya = P[a + 1] - y, yb = P[b + 1] - y; if (ya > 0 === yb > 0) continue;
        const s = ya / (ya - yb), x = P[a] + (P[b] - P[a]) * s, z = P[a + 2] + (P[b + 2] - P[a + 2]) * s;
        if (x < x0) x0 = x; if (x > x1) x1 = x; const q = z * cy + x * sy; if (q < z0) z0 = q; if (q > z1) z1 = q;
      }
    }
    return x1 > x0 ? [x1 - x0, z1 - z0] : [0, 0];
  }
  // Trunk triangles near a height. Bands are wide enough to hold for any shape.
  #bands = new Map();
  #band(y) {
    const k = Math.round(y * 2); if (this.#bands.has(k)) return this.#bands.get(k);
    const F = this.parts.trunk, B = this.a['base:male'], out = [];
    for (let t = 0; t < F.length; t += 3) if ([0, 1, 2].some((j) => Math.abs(B[F[t + j] * 3 + 1] - k / 2) < 2.2)) out.push(F[t], F[t + 1], F[t + 2]);
    this.#bands.set(k, Uint16Array.from(out)); return this.#bands.get(k);
  }
  levelY(P, seg, f) {
    const [a, b] = { torso: ['uarmL', 'thighL'], thigh: ['thighL', 'shinL'], shin: ['shinL', 'footL'], neck: ['neck', 'head'] }[seg], ya = this.bone(P, a)[1], yb = this.bone(P, b)[1];
    return ya + (yb - ya) * f;
  }

  // Finds the most natural body that explains the evidence. Every control starts from a typical person of this height
  // and weight and only moves as far as the evidence supports, so one bad reading cannot distort the figure.
  // girths: {waist: cm}, outline: [{seg, f, w?, d?, over?}] in cm, sigma: trust in girths as a fraction.
  fit({ sex, height, weight, girths = {}, sigma = 0.02, sigmas = {}, overs = {}, outline = [], start = null, muscle = null, massSigma = 0.03 }) {
    const base = start || this.typical({ sex, height, weight }), names = Object.keys(SPREAD).filter((k) => k !== 'bust' || sex === 'female');
    const mu = [muscle ?? base.muscle, base.weight, ...names.map((k) => base.local[k] || 0)], sd = [start ? 0.05 : 0.22, start ? 0.35 : 0.3, ...names.map((k) => SPREAD[k])];
    const nuis = outline.length ? 2 : 0; for (let i = 0; i < nuis; i++) { mu.push(0); sd.push(0.05); } // each photo may be a little off in scale
    const unpack = (v) => ({ sex, muscle: v[0], weight: v[1], local: Object.fromEntries(names.map((k, i) => [k, v[2 + i]])) });
    const keys = Object.keys(girths).filter((k) => girths[k] > 0), n = mu.length;
    const see = (v) => { // residuals in units of their expected error, plus how to treat each
      const p = unpack(v), P = this.shape(p), [lo, hi] = this.extent(P), cm = height / (hi - lo), r = [];
      r.push([(this.mass(P, height, sex) / weight - 1) / massSigma, 0, 1]);
      for (const k of keys) r.push([Math.log(this.measureOne(P, k, sex, cm) / girths[k]) / (sigmas[k] || (k === 'shoulders' ? Math.max(sigma, 0.04) : sigma)), overs[k] || 0]);
      for (const o of outline) {
        const c = this.cut(P, this.levelY(P, o.seg, o.f), o.seg !== 'torso', o.yaw);
        if (o.w) r.push([(Math.log((c[0] * cm) / o.w) + v[n - 2]) / 0.045, o.over || 0]); if (o.d) r.push([(Math.log((c[1] * cm) / o.d) + v[n - 1]) / 0.05, o.overD || 0]);
      }
      return r;
    };
    let v = [...mu], r0 = see(v);
    for (let it = 0; it < 9; it++) {
      const J = mu.map((_, i) => { const h = i < 2 ? 0.06 : 0.12, q = [...v]; q[i] += h; return see(q).map((x, j) => (x[0] - r0[j][0]) / h); });
      const W = r0.map(([e, over, sure]) => (sure ? 1 : 1 / (1 + (e / 2.2) ** 2)) // the scales are trusted, single readings may be wrong
        * (over && e < 0 ? over : 1)); // clothes and arms only ever add width
      const A = mu.map((_, a) => mu.map((_, b) => { let s = a === b ? 1 / sd[a] ** 2 : 0; for (let j = 0; j < W.length; j++) s += J[a][j] * J[b][j] * W[j]; return s; }));
      const g = mu.map((m, a) => { let s = (v[a] - m) / sd[a] ** 2; for (let j = 0; j < W.length; j++) s += J[a][j] * r0[j][0] * W[j]; return -s; });
      const d = linsolve(A, g), step = Math.min(1, 0.6 / Math.max(...d.map(Math.abs)));
      v = v.map((x, i) => (i === 0 ? clamp(x + d[i] * step, 0, 1) : i === 1 ? clamp(x + d[i] * step, -0.6, 1.7) : clamp(x + d[i] * step, -1.3, 1.3))); r0 = see(v);
      if (Math.max(...d.map(Math.abs)) < 0.01) break;
    }
    return { ...unpack(v), misfit: r0 };
  }
}
// The base mesh has athletic shoulders and arms; an average woman is narrower there.
// Set so that chest, waist, hips and legs match the averages for women of the same height and weight in the US Army's
// public ANSUR II body survey, from 52 to 88 kg.
const FEMALE = { shoulders: -0.45, forearm: -0.4, neck: 0.04, torsoW: 0.13, torsoD: 0.38, vshape: -0.32, waist: -0.19, belly: -0.43, hipW: -0.38, hipD: 0.22, butt: 0.06, bust: 0.1, thigh: 0.13, thighFat: 0.16, calfFat: 0.12, arm: -0.14, armFat: 0.18 };
// Kilograms per cubic centimeter of mesh that make those sizes and the scales agree.
const DENSITY = { male: 0.00101, female: 0.001053 };
// How far each local control may roam from typical (one standard deviation).
const SPREAD = { neck: 0.4, shoulders: 0.4, torsoW: 0.35, torsoD: 0.35, vshape: 0.3, waist: 0.45, belly: 0.25, hipW: 0.35, hipD: 0.35, butt: 0.35, bust: 0.35, pecs: 0.3, thigh: 0.4, thighFat: 0.35, calf: 0.4, calfFat: 0.4, arm: 0.45, armFat: 0.4, forearm: 0.4 };
export function linsolve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) { let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k; [M[i], M[p]] = [M[p], M[i]]; for (let k = i + 1; k < n; k++) { const f = M[k][i] / M[i][i]; for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j]; } }
  const x = Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; } return x;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };

export function hull(p) {
  if (p.length < 3) return 0;
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (q) => { const h = []; for (const v of q) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], v) <= 0) h.pop(); h.push(v); } h.pop(); return h; };
  const h = [...half(p), ...half([...p].reverse())];
  let s = 0; for (let i = 0; i < h.length; i++) { const b = h[(i + 1) % h.length]; s += Math.hypot(h[i][0] - b[0], h[i][1] - b[1]); }
  return s;
}

export async function loadModel(base) {
  const [meta, bin] = await Promise.all([fetch(base + 'body.json?4').then((r) => r.json()), fetch(base + 'body.bin?4').then((r) => r.arrayBuffer())]);
  return new BodyModel(meta, bin);
}
