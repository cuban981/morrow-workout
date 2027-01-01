// Long hair: thin ribbons gathered in locks. Each lock starts on the scalp, is combed over the head and then falls, or is tied, braided or twisted.
// Built once per body and style, kept outside the body's surface, and moved by the head, neck and chest bones.
import * as THREE from 'three';

const STEPS = 44, LOCKS = 240, EACH = 14, COUNT = LOCKS * EACH, WIDE = 0.06;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Cut-out edges (hair, hems) use the screen's own smoothing, so they don't look jagged.
export const soft = (m) => Object.assign(m, { alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });

export class LongHair {
  constructor(model, u, NOISE) {
    this.model = model; const g = new THREE.BufferGeometry(), n = COUNT * (STEPS + 1) * 2, put = (k, size, A = Float32Array) => g.setAttribute(k, new THREE.BufferAttribute(new A(n * size), size));
    put('position', 3); put('normal', 3); put('aH', 4); put('skinIndex', 4, Uint16Array); put('skinWeight', 4);
    const idx = new Uint32Array(COUNT * STEPS * 6); let o = 0;
    for (let s = 0; s < COUNT; s++) for (let k = 0; k < STEPS; k++) { const v = (s * (STEPS + 1) + k) * 2; idx.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], o); o += 6; }
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);
    this.shift = { value: new THREE.Vector3() };
    const mat = soft(new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.14 }));
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uHair: u.uHair, uMorph: u.uMorph, uShift: this.shift });
      // aH: along the strand, across it, a random number, and how deep in the hair it lies
      s.vertexShader = 'attribute vec4 aH; varying vec4 vH; varying vec3 vP; uniform float uMorph; uniform vec3 uShift;\n' + s.vertexShader.replace('#include <morphtarget_vertex>', 'transformed+=uShift*uMorph; vH=aH; vP=position;');
      s.fragmentShader = `varying vec4 vH; varying vec3 vP; uniform vec3 uHair;
        ${NOISE}
        ` + s.fragmentShader
        .replace('#include <map_fragment>', `float fine=vn(vec3(vH.y*7.+vH.z*90.,vH.x*2.,vH.z*40.)); float lim=1.15-smoothstep(.78,1.,vH.x)*1.05-.35*fine, off=abs(vH.y*2.-1.), fw=fwidth(off)*.8+.02; float keep=1.-smoothstep(lim-fw,lim+fw,off); if(keep<.08) discard;
          float sheen=smoothstep(.35,.75,vn(vec3(vP.y*.9+vH.z*.5,vH.z*3.,2.)));
          diffuseColor.rgb=(uHair*1.15+vec3(.012,.009,.007)*sheen)*mix(.24,1.,vH.w)*mix(.62,1.35,fine)*(.72+.56*vH.z)*mix(.75,1.,smoothstep(0.,.15,vH.x)); diffuseColor.a=keep;`)
        .replace('#include <normal_fragment_maps>', 'normal=normalize(normal*sign(dot(normal,normalize(vViewPosition)))+(vec3(vn(vec3(vH.z*70.,vH.y*5.,1.)),vn(vec3(vH.z*50.,3.,vH.y*5.)),.5)-.5)*.5);');
    };
    mat.customProgramCacheKey = () => 'long-hair';
    this.mesh = new THREE.SkinnedMesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
  }

  // O: a style from styles.js. surface: resting body in figure units. N: its normals.
  build(O, { now: P, later, J }, N) {
    const { a, meta, boneIndex } = this.model, kind = O.strands, rnd = random(7), g = this.mesh.geometry, head = J.head, sh = J.uarmL;
    const end = sh.y + (O.end ?? -1.3), vol = O.vol ?? 0.3, rope = kind === 'braids' || kind === 'twobraids' || kind === 'locs', drop = kind === 'loose' || kind === 'braids' || kind === 'locs';
    // look-up of nearby body points, for keeping hair outside the body
    const S = 0.3, cells = new Map(), key = (x, y, z) => ((x + 64) << 16) | ((y + 8) << 8) | (z + 64), q = (v) => Math.floor(v / S), low = Math.min(end, sh.y - 2.5) - 1;
    for (let i = 0; i < meta.nv; i++) if (P[i * 3 + 1] > low && this.model.armWeight[i] < 0.9) { const k = key(q(P[i * 3]), q(P[i * 3 + 1]), q(P[i * 3 + 2])); const c = cells.get(k); if (c) c.push(i); else cells.set(k, [i]); }
    const near = (p) => { let best = -1, d = 9e9; const [x, y, z] = p.map(q); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const v of cells.get(key(x + i, y + j, z + k)) || []) { const e = (P[v * 3] - p[0]) ** 2 + (P[v * 3 + 1] - p[1]) ** 2 + (P[v * 3 + 2] - p[2]) ** 2; if (e < d) { d = e; best = v; } } return best; };
    const out = (p, gap) => { const v = near(p); if (v < 0) return null; const n = [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]], d = (p[0] - P[v * 3]) * n[0] + (p[1] - P[v * 3 + 1]) * n[1] + (p[2] - P[v * 3 + 2]) * n[2]; if (d < gap) for (let c = 0; c < 3; c++) p[c] += n[c] * (gap - d); return n; };
    // roots, spread evenly over the scalp behind the hairline
    const B = a['base:male'], grows = (v) => { const x = Math.abs(B[v * 3]), y = B[v * 3 + 1], z = B[v * 3 + 2]; return y > (z > 1.05 ? 8.66 : z > 0.75 ? 8.35 : 7.5); };
    const src = a.scalp, G = a.geo, area = []; let sum = 0; const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9], move = [0, 0, 0];
    for (let t = 0; t < src.length; t += 3) { const T = [G[src[t]], G[src[t + 1]], G[src[t + 2]]], [A, D, C] = T.map((v) => v * 3), u = [0, 1, 2].map((c) => P[D + c] - P[A + c]), w = [0, 1, 2].map((c) => P[C + c] - P[A + c]); if (T.every(grows)) sum += Math.hypot(...cross(u, w)); area.push(sum); for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], P[A + c]); hi[c] = Math.max(hi[c], P[A + c]); move[c] += ((later[A + c] - P[A + c]) * 3) / src.length; } }
    const mid = lo.map((v, c) => (v + hi[c]) / 2); this.shift.value.set(...move); const top = hi[1], back = lo[2], halfX = (hi[0] - lo[0]) / 2, jaw = head.y + 0.1;
    const root = () => { const r = rnd() * sum; let i = 0, j = area.length - 1; while (i < j) { const m = (i + j) >> 1; if (area[m] < r) i = m + 1; else j = m; } let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const id = [0, 1, 2].map((k) => G[src[i * 3 + k]] * 3); return [0, 1, 2].map((c) => P[id[0] + c] * (1 - u - v) + P[id[1] + c] * u + P[id[2] + c] * v); };
    const ties = { pony: [[0, mid[1] + (top - mid[1]) * 0.12, back - 0.2]], bun: [[0, mid[1] - (mid[1] - lo[1]) * 0.25, back - 0.18]], topbun: [[0, top + 0.12, mid[2] - 0.2]], puff: [[0, top - 0.02, mid[2] - 0.35]], twobraids: [-1, 1].map((s) => [s * halfX * 0.62, lo[1] + 0.25, back + 0.42]) }[kind];
    const pos = g.attributes.position.array, nor = g.attributes.normal.array, H = g.attributes.aH.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, bones = [boneIndex.head, boneIndex.neck, boneIndex.chest];
    const locks = rope && drop ? 130 : LOCKS, each = Math.floor(COUNT / locks);
    // the line a lock follows when it hangs loose: over the head to just above the ear, then down around the neck and shoulders
    const hang = (p, deep, tone, bang) => {
      const pts = [], ns = [], s = Math.abs(p[0]) < 0.08 ? (rnd() < 0.5 ? -1 : 1) : Math.sign(p[0]), d0 = unit(p.map((c, m) => c - mid[m])), r0 = Math.hypot(...p.map((c, m) => c - mid[m]));
      const from = (Math.atan2(Math.abs(p[0]), p[2] - mid[2]) * 180) / Math.PI, crown = smooth(0.35, 0.85, d0[1]); // degrees from the front; near the crown hair can fall any way
      let az = bang ? clamp(s * from + (rnd() - 0.5) * 26, -50, 50) : Math.max(74 + 22 * deep, from * (1 - crown) + crown * (70 + 110 * rnd())); if (!bang) az = clamp(az + (tone - 0.5) * 14, 72, 180) * s;
      const rad = (az * Math.PI) / 180, e = bang ? 0.05 : -0.18, d1 = unit([Math.sin(rad), e, Math.cos(rad)]), gap = 0.05 + vol * (0.12 + 0.5 * deep), r1 = Math.hypot(Math.sin(rad) * halfX, Math.cos(rad) * ((hi[2] - lo[2]) / 2)) * (bang ? 1.02 : 1.06) + gap;
      const stop = bang ? head.y + 0.86 + 0.1 * tone : Math.min((Math.abs(az) < 104 && O.front != null ? Math.max(end, sh.y + O.front) : end) + (tone - 0.5) * (rope ? 0.5 : 0.9) + 0.25 * (1 - deep), mid[1] - 0.4), comb = Math.max(5, Math.round(STEPS * (bang ? 0.6 : clamp(1.5 / (top - stop + 0.6), 0.16, 0.45)))), angle = Math.acos(clamp(d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2], -1, 1)) || 0.01;
      let x = null, n = d0; const start = [];
      for (let k = 0; k <= STEPS; k++) {
        if (k <= comb) { const f = k / comb, A = Math.sin((1 - f) * angle) / Math.sin(angle), D = Math.sin(f * angle) / Math.sin(angle); n = unit(d0.map((c, m) => c * A + d1[m] * D)); const R = r0 + (r1 - r0) * f + gap * Math.sin(Math.PI * Math.min(f * 1.2, 1)) * 0.55; x = n.map((c, m) => mid[m] + c * R); out(x, gap * 0.8 * smooth(0, 0.35, f) + 0.02); if (k === comb) start.push(...x); }
        else {
          const f = (k - comb) / (STEPS - comb), y = start[1] + (stop - start[1]) * f, below = smooth(jaw, sh.y + 0.2, y), fall = 1 + vol * 0.32 * smooth(0, 0.4, f) - 0.14 * smooth(0.6, 1, f); // full at the cheeks, a little narrower at the ends
          x = [start[0] * fall, y, mid[2] + (start[2] - mid[2]) * fall - 0.28 * below * (Math.abs(az) > 120 ? 1 : 0.2)]; n = unit([x[0], 0.15, x[2] - J.neck.z + 0.2]);
          if (!bang) { const room = sh.x * (0.72 + 0.28 * vol), over = Math.abs(x[0]) - room; if (over > 0) x[0] -= Math.sign(x[0]) * over * 0.75 * below; if (Math.abs(az) < 100 && y < jaw) x[2] += 0.25 * below * (1 - deep); }
          const hit = out(x, (rope ? 0.1 : 0.05) + vol * 0.55 * deep * (1 - 0.4 * below)); if (hit) n = unit(n.map((c, m) => c * 0.5 + hit[m] * 0.5));
        }
        pts.push([...x]); ns.push(n);
      }
      return { pts, ns };
    };
    // over the head to a hair tie, then whatever the style does from there
    const tied = (p, deep, tone) => {
      const pts = [], ns = [], t0 = ties.length > 1 ? ties[p[0] < 0 ? 0 : 1] : ties[0], comb = Math.round(STEPS * 0.5), ang = rnd() * 6.283, rad = Math.sqrt(rnd()), dir = unit([rnd() - 0.5, rnd() - 0.35, rnd() - 0.5]), body = 0.05 + 0.08 * deep;
      for (let k = 0; k <= STEPS; k++) {
        if (k <= comb) {
          const f = k / comb, to = t0.map((c, m) => c + [Math.cos(ang), Math.sin(ang), 0][m] * 0.12 * rad), x = p.map((c, m) => c + (to[m] - c) * f), off = x.map((c, m) => c - mid[m]), r0 = Math.hypot(...p.map((c, m) => c - mid[m])), r1 = Math.hypot(...to.map((c, m) => c - mid[m])), n = unit(off), w = n.map((c, m) => mid[m] + c * (r0 + (r1 - r0) * f)); out(w, body * (1 - 0.3 * f) * smooth(0, 0.12, f + 0.02)); pts.push(w); ns.push(n); continue;
        }
        const t = (k - comb) / (STEPS - comb); let w, n;
        if (kind === 'pony') { const L = 2.7 - 0.5 * tone * tone, fat = (0.13 + 0.17 * Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.8) * (1 + O.wave * 5); w = [Math.cos(ang) * rad * fat + 0.05 * Math.sin(t * 5 + 1), t0[1] + 0.22 * Math.sin(Math.min(1, t * 3) * Math.PI) - L * Math.max(0, t - 0.06) + Math.sin(ang) * rad * fat * (1 - t) * 0.5, t0[2] - 0.5 * smooth(0, 0.3, t) + 0.1 * t + Math.sin(ang) * rad * fat]; out(w, 0.06 + 0.1 * deep); n = unit([Math.cos(ang), 0.1, Math.sin(ang) - 0.25]); }
        else if (kind === 'puff') { const R = 0.95 * (0.35 + 0.65 * Math.cbrt(tone)) * t, up = unit([dir[0], dir[1] + 0.25, dir[2]]); w = t0.map((c, m) => c + up[m] * R + [0, 0.35, -0.1][m] * smooth(0, 0.5, t)); n = up; }
        else if (kind === 'twobraids') { const y = t0[1] + (end - t0[1]) * t; w = [t0[0] * (1 + 0.6 * smooth(0, 0.3, t)), y, t0[2] + 1.15 * smooth(0.1, 0.45, t)]; n = [Math.sign(t0[0]) * 0.5, 0, 0.8]; const hit = out(w, 0.2); if (hit) n = hit; }
        else { const R = (kind === 'bun' ? 0.4 : 0.46) * (0.55 + 0.45 * rad), c0 = kind === 'bun' ? [0, t0[1], t0[2] - 0.22] : [0, t0[1] + 0.26, t0[2]], ax = kind === 'bun' ? 2 : 1, th = ang + t * 7, lat = (tone - 0.5) * 2.4; const e = [Math.cos(th) * Math.cos(lat), Math.sin(lat), Math.sin(th) * Math.cos(lat)]; n = ax === 1 ? e : [e[0], e[2], e[1]]; const m2 = smooth(0, 0.18, t); w = c0.map((c, m) => c + n[m] * R); const s0 = pts[comb]; w = w.map((c, m) => s0[m] + (c - s0[m]) * m2); }
        pts.push(w); ns.push(unit(n));
      }
      return { pts, ns };
    };
    let s = 0;
    for (let l = 0; s < COUNT; l++) {
      const p = root(), deep = Math.sqrt(rnd()), tone = rnd(), bang = O.bangs && p[2] > mid[2] + 0.35 && Math.abs(p[0]) < halfX * 0.75, { pts, ns } = drop ? hang(p, deep, tone, bang) : tied(p, deep, tone), phase = rnd() * 6.283, turn = rnd() < 0.5 ? -1 : 1;
      const wave = bang ? O.wave * 0.5 : O.wave || 0, tight = (O.tight || 4) * (0.85 + 0.3 * rnd()), rope2 = kind === 'twobraids', half = Math.round(STEPS * 0.5);
      for (let m = 0; m < each + (rope ? 0 : 0) && s < COUNT; m++, s++) {
        const u = rnd(), a0 = rope ? (m / each) * 6.283 : rnd() * 6.283, rr = rope ? 1 : Math.sqrt(u), fine = rnd(), line = [];
        for (let k = 0; k <= STEPS; k++) {
          const f = k / STEPS, c = pts[k], A = pts[Math.max(0, k - 1)], D = pts[Math.min(STEPS, k + 1)], T = unit(D.map((v, i) => v - A[i])), n = ns[k], W = unit(cross(T, n)), M = cross(W, T); let r, x, y, tw = a0;
          if (rope && (!rope2 || k > half)) { // ropes: a braid is three strands crossing, a loc is one rough cylinder
            const g2 = rope2 ? smooth(half, half + 3, k) : smooth(0, 0.06, f), L = (rope2 ? 6 : 9) * f * 6.283, big = (rope2 ? 0.17 : kind === 'locs' ? 0.075 : 0.07) * g2 * (1 - 0.35 * smooth(0.85, 1, f));
            if (kind === 'locs') { r = big * (1 + 0.25 * Math.sin(f * 40 + phase)); x = Math.cos(tw + f * 3) * r; y = Math.sin(tw + f * 3) * r; } else { const o = ((m % 3) * 6.283) / 3, sub = Math.floor(m / 3) * 1.9; x = Math.sin(L + o) * big * 0.75 + Math.cos(sub) * big * 0.55; y = Math.sin(2 * (L + o)) * big * 0.35 + Math.sin(sub) * big * 0.55; }
          } else { // a loose lock: strands spread a little, and curl together
            const spread = (kind === 'puff' && k > half ? 0.045 + 0.34 * ((k - half) / (STEPS - half)) : drop ? 0.05 + 0.13 * smooth(0, 0.3, f) * (1 - 0.35 * smooth(0.7, 1, f)) * (0.8 + vol * 0.5) : rope2 || kind === 'pony' ? 0.03 : 0.045) * (bang ? 0.6 : 1); x = Math.cos(tw) * rr * spread; y = Math.sin(tw) * rr * spread * 0.7;
            const on = wave * smooth(drop ? 0.12 : 0.5, drop ? 0.45 : 0.65, f), h = -c[1] * tight * turn + phase + (fine - 0.5) * 0.7; x += Math.sin(h) * on; y += Math.cos(h) * on * 0.85 + on * 0.4;
          }
          line.push(c.map((v, i) => v + W[i] * x + M[i] * y)); line[k].n = rope ? unit(W.map((v, i) => v * x + M[i] * y)) : n;
        }
        for (let k = 0; k <= STEPS; k++) {
          const A = line[Math.max(0, k - 1)], D = line[Math.min(STEPS, k + 1)], T = D.map((c, i) => c - A[i]), M = line[k].n, W = unit(cross(T, M)), w = WIDE * (0.7 + 0.6 * fine) * (rope ? 0.9 : (drop ? 1.05 : 0.8) * (wave > 0.05 ? 0.72 : 1)) * (0.45 + 0.55 * smooth(0, 0.2, k / STEPS)), c = line[k];
          const y = c[1], hd = smooth(J.neck.y + 0.1, head.y + 0.35, y), ch = (1 - hd) * smooth(J.neck.y + 0.5, J.neck.y - 0.3, y), nk = 1 - hd - ch;
          for (let e = 0; e < 2; e++) { const o = (s * (STEPS + 1) + k) * 2 + e; for (let i = 0; i < 3; i++) { pos[o * 3 + i] = c[i] + W[i] * w * (e - 0.5); nor[o * 3 + i] = M[i]; } H.set([k / STEPS, e, fine, rope ? 0.75 : deep * 0.7 + 0.3 * rr], o * 4); si.set([...bones, 0], o * 4); sw.set([hd, nk, ch, 0], o * 4); }
        }
      }
    }
    for (const k of Object.keys(g.attributes)) g.attributes[k].needsUpdate = true;
  }
}
