// Parametric body: turns measurements into a mesh. Pure maths, no rendering, runs in Node for tests.
export const MEASURES = ['neck', 'chest', 'waist', 'hips', 'arm', 'thigh', 'calf'];
const LOCAL = { neck: 'neck-circ', chest: 'bust-circ', waist: 'waist-circ', hips: 'hips-circ', arm: 'upperarm-circ', thigh: 'thigh-circ', calf: 'calf-circ', shoulders: 'shoulder-dist' };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TYPES = { uint8: Uint8Array, uint16: Uint16Array, int16: Int16Array, float32: Float32Array };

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
    const trunk = [], left = [];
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

  // p: {sex, muscle 0..1, weight 0..1, local:{neck..: -1.6..1.6}, extra:{'delts:incr':0..1}}
  shape(p) {
    const P = new Float32Array(this.a['base:' + p.sex]);
    const tri = (v) => ({ min: Math.max(0, 1 - 2 * v), ave: 1 - Math.abs(2 * v - 1), max: Math.max(0, 2 * v - 1) });
    const m = tri(clamp(p.muscle, 0, 1)), w = tri(clamp(p.weight, 0, 1));
    for (const a in m) for (const b in w) this.#addTarget(P, `${p.sex}:${a}:${b}`, m[a] * w[b]);
    for (const [k, v] of Object.entries(p.local || {})) this.#addTarget(P, `${LOCAL[k]}:${v < 0 ? 'decr' : 'incr'}`, Math.abs(v));
    for (const [k, v] of Object.entries(p.extra || {})) this.#addTarget(P, k, v);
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
  mass(P, heightCm) {
    const { geo, tri } = this.a, [lo, hi] = this.extent(P), k = (heightCm / (hi - lo)) ** 3; let v = 0;
    for (let t = 0; t < tri.length; t += 3) {
      const a = geo[tri[t]] * 3, b = geo[tri[t + 1]] * 3, c = geo[tri[t + 2]] * 3;
      v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) + P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
    }
    return Math.abs(v / 6) * k * 0.00101;
  }

  // A typical body for someone's height and weight, used until real measurements exist.
  typical({ sex, height, weight }) {
    let a = -1, b = 2.6; // past either end of the base shapes, every girth grows or shrinks together
    const at = (t) => { const k = t > 1 ? (t - 1) * 1.6 : t < 0 ? t * 1.4 : 0; return { sex, muscle: 0.5 - clamp(t - 0.35, 0, 0.65) * 0.6, weight: clamp(t, 0, 1), local: Object.fromEntries(MEASURES.map((n) => [n, k])) }; };
    for (let i = 0; i < 11; i++) { const c = (a + b) / 2; if (this.mass(this.shape(at(c)), height) > weight) b = c; else a = c; }
    const p = at((a + b) / 2); return { ...p, m: this.measure(this.shape(p), sex, height) };
  }

  // Finds the shape whose girths match `target` (cm). `start` keeps a person's own proportions when projecting.
  solve(target, { sex, height, muscle = 0.5, weight = 0.5, extra = {}, start = null }) {
    const p = { sex, muscle, weight, extra, local: { ...(start || {}) } };
    const keys = [...MEASURES, 'shoulders'].filter((k) => target[k] > 0);
    // Overall build first: search muscle and heaviness together, or heaviness alone when `start` is given.
    const cost = (m, w) => {
      const g = this.measure(this.shape({ ...p, muscle: m, weight: w }), sex, height);
      return keys.reduce((s, k) => s + (k === 'shoulders' ? 0 : ((g[k] - target[k]) / target[k]) ** 2 * (k === 'waist' ? 2 : 1)), 0) + (start ? 0 : 0.004 * (m - 0.5) ** 2);
    };
    let best = [cost(p.muscle, p.weight), p.muscle, p.weight];
    for (let step = 0.25; step > 0.03; step /= 2) {
      for (let i = 0; i < 8; i++) {
        const [, m, w] = best;
        const next = (start ? [[0, 1], [0, -1]] : [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]])
          .map(([a, b]) => [clamp(m + a * step, 0, 1), clamp(w + b * step, 0, 1)]).map(([a, b]) => [cost(a, b), a, b])
          .reduce((x, y) => (y[0] < x[0] ? y : x), best);
        if (next === best) break;
        best = next;
      }
    }
    [, p.muscle, p.weight] = best;
    const [lo, hi] = this.extent(this.shape(p)); let cm = height / (hi - lo);
    for (let pass = 0; pass < 7; pass++) {
      let worst = 0;
      const P = this.shape(p); { const [l, h] = this.extent(P); cm = height / (h - l); }
      for (const k of keys) {
        const at = (v) => this.measureOne(this.shape({ ...p, local: { ...p.local, [k]: v } }), k, sex, cm);
        const v0 = p.local[k] || 0, m0 = at(v0), e = target[k] - m0;
        worst = Math.max(worst, Math.abs(e) / target[k]);
        if (Math.abs(e) < target[k] * 0.002) continue;
        const v1 = v0 + Math.sign(e) * 0.25, g = (at(v1) - m0) / (v1 - v0);
        if (g > 1e-3) p.local[k] = clamp(v0 + clamp(e / g, -0.8, 0.8), -2.2, 2.2);
      }
      if (worst < 0.004) break;
    }
    return p;
  }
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
  const [meta, bin] = await Promise.all([fetch(base + 'body.json').then((r) => r.json()), fetch(base + 'body.bin').then((r) => r.arrayBuffer())]);
  return new BodyModel(meta, bin);
}
