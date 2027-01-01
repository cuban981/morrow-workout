// Long hair: a few thousand thin ribbons that start on the scalp, are combed back over the head and then fall behind the shoulders.
// Built once per body, kept outside the body's surface, and moved by the head, neck and chest bones.
import * as THREE from 'three';

const STEPS = 32, COUNT = 3800, WIDE = 0.062;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export class LongHair {
  constructor(model, u, NOISE) {
    this.model = model; const g = new THREE.BufferGeometry(), n = COUNT * (STEPS + 1) * 2, put = (k, size, A = Float32Array) => g.setAttribute(k, new THREE.BufferAttribute(new A(n * size), size));
    put('position', 3); put('normal', 3); put('aH', 4); put('skinIndex', 4, Uint16Array); put('skinWeight', 4);
    const idx = new Uint32Array(COUNT * STEPS * 6); let o = 0;
    for (let s = 0; s < COUNT; s++) for (let k = 0; k < STEPS; k++) { const v = (s * (STEPS + 1) + k) * 2; idx.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], o); o += 6; }
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);
    this.shift = { value: new THREE.Vector3() };
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.1 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uHair: u.uHair, uMorph: u.uMorph, uShift: this.shift });
      // aH: along the strand, across it, a random number, and how deep in the hair it lies
      s.vertexShader = 'attribute vec4 aH; varying vec4 vH; varying vec3 vP; uniform float uMorph; uniform vec3 uShift;\n' + s.vertexShader.replace('#include <morphtarget_vertex>', 'transformed+=uShift*uMorph; vH=aH; vP=position;');
      s.fragmentShader = `varying vec4 vH; varying vec3 vP; uniform vec3 uHair;
        ${NOISE}
        ` + s.fragmentShader
        .replace('#include <map_fragment>', `float fine=vn(vec3(vH.y*7.+vH.z*90.,vH.x*2.,vH.z*40.)); if(abs(vH.y*2.-1.)>1.15-smoothstep(.72,1.,vH.x)*1.1-.35*fine) discard;
          float sheen=smoothstep(.35,.75,vn(vec3(vP.y*.9+vH.z*.5,vH.z*3.,2.)));
          diffuseColor.rgb=(uHair*1.15+vec3(.012,.008,.006)*sheen)*mix(.35,1.15,vH.w)*mix(.62,1.4,fine)*(.72+.56*vH.z)*mix(.75,1.,smoothstep(0.,.15,vH.x));`)
        .replace('#include <normal_fragment_maps>', 'normal=normalize(normal*sign(dot(normal,normalize(vViewPosition)))+(vec3(vn(vec3(vH.z*70.,vH.y*5.,1.)),vn(vec3(vH.z*50.,3.,vH.y*5.)),.5)-.5)*.55);');
    };
    mat.customProgramCacheKey = () => 'long-hair';
    this.mesh = new THREE.SkinnedMesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
  }

  // surface: resting body in figure units. N: its normals.
  build(kind, { now: P, later, J }, N) {
    this.kind = kind; const { a, meta, boneIndex } = this.model, tied = kind === 'tied', waves = kind === 'waves', rnd = random(7), g = this.mesh.geometry, head = J.head;
    // look-up of nearby body points, for keeping hair outside the body
    const S = 0.3, cells = new Map(), key = (x, y, z) => ((x + 64) << 16) | ((y + 8) << 8) | (z + 64), q = (v) => Math.floor(v / S), low = J.uarmL.y - (waves ? 5 : 3.5);
    for (let i = 0; i < meta.nv; i++) if (P[i * 3 + 1] > low && this.model.armWeight[i] < 0.9) { const k = key(q(P[i * 3]), q(P[i * 3 + 1]), q(P[i * 3 + 2])); const c = cells.get(k); if (c) c.push(i); else cells.set(k, [i]); }
    const near = (p) => { let best = -1, d = 9e9; const [x, y, z] = p.map(q); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const v of cells.get(key(x + i, y + j, z + k)) || []) { const e = (P[v * 3] - p[0]) ** 2 + (P[v * 3 + 1] - p[1]) ** 2 + (P[v * 3 + 2] - p[2]) ** 2; if (e < d) { d = e; best = v; } } return best; };
    const out = (p, gap) => { const v = near(p); if (v < 0) return null; const n = [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]], d = (p[0] - P[v * 3]) * n[0] + (p[1] - P[v * 3 + 1]) * n[1] + (p[2] - P[v * 3 + 2]) * n[2]; if (d < gap) for (let c = 0; c < 3; c++) p[c] += n[c] * (gap - d); return n; };
    // roots, spread evenly over the scalp
    const src = a.scalp, G = a.geo, area = []; let sum = 0; const mid = [0, 0, 0], lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9], move = [0, 0, 0];
    for (let t = 0; t < src.length; t += 3) { const [A, B, C] = [G[src[t]] * 3, G[src[t + 1]] * 3, G[src[t + 2]] * 3], u = [0, 1, 2].map((c) => P[B + c] - P[A + c]), w = [0, 1, 2].map((c) => P[C + c] - P[A + c]); sum += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]); area.push(sum); for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], P[A + c]); hi[c] = Math.max(hi[c], P[A + c]); move[c] += ((later[A + c] - P[A + c]) * 3) / src.length; } }
    for (let c = 0; c < 3; c++) mid[c] = (lo[c] + hi[c]) / 2; this.shift.value.set(...move);
    const top = hi[1], back = lo[2], tie = [0, mid[1] + (top - mid[1]) * 0.12, back - 0.2], end = J.uarmL.y - (tied ? 0.2 : waves ? 3.1 : 0.75), ear = mid[2] - 0.1;
    const pos = g.attributes.position.array, nor = g.attributes.normal.array, H = g.attributes.aH.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, bones = [boneIndex.head, boneIndex.neck, boneIndex.chest];
    for (let s = 0; s < COUNT; s++) {
      const r = rnd() * sum; let i = 0, j = area.length - 1; while (i < j) { const m = (i + j) >> 1; if (area[m] < r) i = m + 1; else j = m; }
      let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const id = [0, 1, 2].map((k) => G[src[i * 3 + k]] * 3), p = [0, 1, 2].map((c) => P[id[0] + c] * (1 - u - v) + P[id[1] + c] * u + P[id[2] + c] * v);
      const deep = rnd(), tone = rnd(), side = Math.abs(p[0]) < 0.06 ? (rnd() < 0.5 ? -1 : 1) : Math.sign(p[0]), pts = [], ns = [], body = tied ? 0.05 + 0.08 * deep : waves ? 0.16 + 0.55 * deep : 0.06 + 0.17 * deep, phase = Math.floor(tone * 40) * 2.4, ang = rnd() * 6.283, rad = Math.sqrt(rnd());
      const stop = end + (tone - 0.5) * (waves ? 1.5 : 0.7) + Math.abs(p[0]) * 0.1; let dir = null, len = tied ? 0 : Math.max(1.4, (p[1] - stop) * 1.12 + Math.max(0, p[2] - back) * 0.45), gone = false; const h = tied ? 0.16 : len / STEPS; let n = [0, 1, 0], t = 0;
      if (tied) len = Math.hypot(p[0] - tie[0], p[1] - tie[1], p[2] - tie[2]);
      for (let k = 0; k <= STEPS; k++) {
        if (tied) {
          const comb = Math.round(STEPS * 0.5);
          if (k <= comb) { // over the head to the hair tie
            const f = k / comb, to = [0, 1, 2].map((c) => tie[c] + [Math.cos(ang), Math.sin(ang), 0][c] * 0.13 * rad), x = p.map((c, m) => c + (to[m] - c) * f), away = x.map((c, m) => c - mid[m]), l = Math.hypot(...away) || 1, r0 = Math.hypot(...p.map((c, m) => c - mid[m])), r1 = Math.hypot(...to.map((c, m) => c - mid[m])), R = r0 + (r1 - r0) * f;
            n = away.map((c) => c / l); const w = n.map((c, m) => mid[m] + c * R); out(w, body * (1 - 0.3 * f) * smooth(0, 0.12, f + 0.02)); pts.push(w); ns.push(n);
          } else { // the tail
            t = (k - comb) / (STEPS - comb); const L = 2.7 - 0.5 * tone * tone, fat = 0.13 + 0.17 * Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.8, w = [Math.cos(ang) * rad * fat + 0.05 * Math.sin(t * 5 + 1), tie[1] + 0.22 * Math.sin(Math.min(1, t * 3) * Math.PI) - L * Math.max(0, t - 0.06) + Math.sin(ang) * rad * fat * (1 - t) * 0.5, tie[2] - 0.5 * smooth(0, 0.3, t) + 0.1 * t + Math.sin(ang) * rad * fat];
            out(w, 0.06 + 0.1 * deep); pts.push(w); ns.push([Math.cos(ang), 0.1, Math.sin(ang) - 0.25]);
          }
          continue;
        }
        if (k) {
          // comb direction: away from the parting and back until behind the ear, then down
          const behind = smooth(ear + 0.35, ear - 0.25, p[2]), drop = smooth(top - 0.15, mid[1], p[1]), want = [side * (1 - behind * 0.8) * (1 - drop) * 0.65, -0.25 - 1.3 * drop * (0.35 + 0.65 * behind) - 0.5 * behind, -(1 - behind) * 1.15 - 0.15];
          const l = Math.hypot(...want); dir = dir ? dir.map((c, m) => c * 0.5 + (want[m] / l) * 0.5) : want.map((c) => c / l); const e = Math.hypot(...dir);
          if (!gone) for (let c = 0; c < 3; c++) p[c] += (dir[c] / e) * h;
          const wave = smooth(mid[1], end, p[1]); p[0] += Math.sin(p[1] * 2.1 + tone * 1.4 + side) * 0.018 * wave;
          if (waves) { const curl = smooth(0.1, 0.45, k / STEPS) * 0.15; p[0] += Math.sin(p[1] * 6.5 + phase) * curl; p[2] += Math.cos(p[1] * 6.5 + phase) * curl * 0.8; }
        }
        const lift = p[1] < head.y ? (waves ? 0.12 + 0.5 * deep : 0.1 + 0.3 * deep) : body, hit = out(p, lift * smooth(0, 0.3, k / STEPS + 0.02)); if (hit) n = n.map((c, m) => c * 0.6 + hit[m] * 0.4);
        // below the jaw the hair hangs behind the shoulders, not in front of them
        if (p[1] < head.y + 0.35) { const max = J.neck.z + (back - J.neck.z) * 0.7 - 0.15 * deep; if (p[2] > max) p[2] += (max - p[2]) * 0.4;
          // and stays between them, so it never gathers on top of a shoulder
          const room = J.uarmL.x * (waves ? 0.68 : 0.58) * (0.82 + 0.18 * tone), over = Math.abs(p[0]) - room; if (over > 0) p[0] -= Math.sign(p[0]) * over * 0.7 * smooth(head.y + 0.35, J.neck.y, p[1]); }
        pts.push([...p]); ns.push(n);
      }
      for (let k = 0; k <= STEPS; k++) {
        const A = pts[Math.max(0, k - 1)], B = pts[Math.min(STEPS, k < 2 ? 3 : k + 1)], T = B.map((c, m) => c - A[m]), nn = ns[k], l = Math.hypot(...nn) || 1, M = nn.map((c) => c / l), W = [T[1] * M[2] - T[2] * M[1], T[2] * M[0] - T[0] * M[2], T[0] * M[1] - T[1] * M[0]], wl = Math.hypot(...W) || 1, w = WIDE * (0.7 + 0.6 * tone) * (tied ? 0.8 : 1) * (0.45 + 0.55 * smooth(0, 0.2, k / STEPS)), c = pts[k];
        const y = c[1], hd = smooth(J.neck.y + 0.1, head.y + 0.35, y), ch = (1 - hd) * smooth(J.neck.y + 0.5, J.neck.y - 0.3, y), nk = 1 - hd - ch;
        for (let e = 0; e < 2; e++) { const o = (s * (STEPS + 1) + k) * 2 + e; for (let m = 0; m < 3; m++) { pos[o * 3 + m] = c[m] + (W[m] / wl) * w * (e - 0.5); nor[o * 3 + m] = M[m]; } H.set([k / STEPS, e, tone, deep], o * 4); si.set([...bones, 0], o * 4); sw.set([hd, nk, ch, 0], o * 4); }
      }
    }
    for (const k of Object.keys(g.attributes)) g.attributes[k].needsUpdate = true;
  }
}
