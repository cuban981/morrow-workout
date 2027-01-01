// Clothes. A sports bra for the female body, and gym clothes for sim mode: a tank top and shorts cut from the figure's own surface, plus shoes on the foot bones.
// They follow every body shape, pose and projection. Edges are drawn per pixel, so hems and straps stay smooth.
import * as THREE from 'three';
import { soft } from './hair.js';

// How far a point of the resting body is inside each garment, in figure units. arm: how much the arm moves that point.
// st: height and depth on the standing body, so hems hang level.
export const CUT = `uniform vec4 uG0, uG1; // shoulder x, shoulder y, neck y, neck z; hip y, knee y, ankle y
  float topIn(vec3 p, float arm, vec2 st){
    float x=abs(p.x), up=smoothstep(uG0.y-1.9,uG0.y+.1,p.y), side=mix(uG0.x*1.22,uG0.x*.80,up)+3.*(1.-smoothstep(uG1.x+.8,uG1.x+3.,p.y))-x;
    float front=smoothstep(-.35,.35,p.z-uG0.w), w=uG0.x*.50, dip=mix(uG0.z-.62,uG0.z-1.65,front), t=x/w, neck=(dip+2.2*t*t*t*t-p.y)/sqrt(1.+pow(8.8*t*t*t/w,2.));
    side=min(side,(mix(.62,.9,up)-arm)*3.); return min(min(side,neck),st.x-(uBelt.x+uBelt.y*st.y-.22)); }
  float shortsIn(vec3 p, float arm, vec2 st){ return min(min(uBelt.x+uBelt.y*st.y+.4-st.x,st.x-mix(uG1.y,uG1.x,.24)),(.3-arm)*3.); }
  // Sports bra: worn on the female body whenever the gym top isn't. uUnder is the line of the lower edge.
  float braIn(vec3 p, float arm, vec2 st){
    float x=abs(p.x), front=smoothstep(-.3,.3,p.z-uG0.w), up=smoothstep(uG0.y-1.7,uG0.y-.1,p.y), side=mix(uG0.x*1.25,uG0.x*mix(.62,.80,front),up)-x;
    float w=uG0.x*mix(.34,.47,front), dip=mix(uG0.z-1.15,uG0.z-1.75,front), t=x/w, neck=(dip+2.*t*t*t*t-p.y)/sqrt(1.+pow(8.*t*t*t/w,2.));
    side=min(side,(mix(.55,.9,up)-arm)*3.); return min(min(min(side,neck),uG0.z+.8-p.y),st.x-(uUnder.x+uUnder.y*st.y)); }
  float sockIn(vec3 p){ return min(uG1.z+1.25-p.y,2.); }`;

const COLORS = { bra: ['#2b3136', '#d9ddd8'], top: ['#58635f', '#dfe2dc'], shorts: ['#1f2a31', '#1f2a31'] };

export function garment(name, model, geo, u, NOISE) {
  const { a, meta } = model, nr = meta.nr, bra = name === 'bra', top = bra || name === 'top', mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  const own = { uColor: { value: new THREE.Color(COLORS[name][0]) }, uTrim: { value: new THREE.Color(COLORS[name][1]) } };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, own);
    s.vertexShader = 'attribute float aArm; attribute vec3 aRest; attribute vec2 aS; varying vec2 vS; varying vec2 vU; varying vec3 vR; varying float vArm;\n' + s.vertexShader.replace('#include <uv_vertex>', 'vU=uv; vR=aRest; vArm=aArm; vS=aS;');
    s.fragmentShader = `varying vec2 vS; varying vec2 vU; varying vec3 vR; uniform vec3 uBelt,uUnder; varying float vArm; uniform sampler2D tSel; uniform float uSel,uTime; uniform vec3 uColor,uTrim;
      ${NOISE}
      ${CUT}
      vec3 bump(vec3 p, vec3 n, float h){ vec3 sx=dFdx(p), sy=dFdy(p); vec3 r1=cross(sy,n), r2=cross(n,sx); float det=dot(sx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(max(abs(det),1e-9)*n-clamp(g,-abs(det)*.6,abs(det)*.6)); }
      ` + s.fragmentShader
      .replace('#include <map_fragment>', `float inside=${bra ? 'braIn' : top ? 'topIn' : 'shortsIn'}(vR,vArm,vS); float e=fwidth(inside)+.004; if(inside<-e) discard; diffuseColor.a=smoothstep(-e,e,inside); float hem=1.-smoothstep(.13-e,.13+e,inside), seam=1.-smoothstep(0.,e+.012,abs(inside-.13));
        ${bra ? 'float low=vS.x-(uUnder.x+uUnder.y*vS.y); hem=1.-smoothstep(.26-e,.26+e,low); seam=max(1.-smoothstep(0.,e+.012,abs(inside-.09)),1.-smoothstep(0.,e+.012,abs(low-.26)))*.8;' : ''}
        vec4 S=texture2D(tSel,vU); vec3 cloth=mix(uColor,${top ? 'uTrim' : 'uColor*1.5'},hem); cloth*=(.93+.12*vn(vR*30.))*(1.-.35*seam); if(!gl_FrontFacing) cloth*=.35;
        float on=smoothstep(.35,.65,S.r)*uSel, edge=smoothstep(.12,.42,S.r)*(1.-smoothstep(.58,.92,S.r))*uSel, also=smoothstep(.35,.65,S.g)*uSel*(1.-on);
        cloth=mix(cloth,vec3(.92,.10,.045),on*${bra ? '0.' : '.72'}); cloth=mix(cloth,vec3(.95,.46,.10),also*${bra ? '0.' : '.42'}); diffuseColor.rgb=cloth;
        vec3 glow=vec3(1.,.12,.04)*edge*${bra ? '0.' : '(.6+.2*sin(uTime*2.6))'}+vec3(.10,.008,.003)*on*${bra ? '0.' : '1.'};`)
      .replace('#include <normal_fragment_maps>', `{ vec3 q=vR; float fold=${bra ? 'sin(q.y*95.)*.0011;' : 'vn(vec3(q.x*1.5,q.y*.55,q.z*1.5)+3.)*.16+vn(vec3(q.x*3.1+q.y*.8,q.y*1.2,q.z*3.1))*.07+vn(q*42.)*.004;'} normal=bump(-vViewPosition,normal,fold*smoothstep(.0,.35,inside)); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow;');
  };
  soft(mat); mat.customProgramCacheKey = () => 'gym-' + name;
  const g = new THREE.BufferGeometry(), mesh = new THREE.SkinnedMesh(g, mat);
  for (const k of ['uv', 'skinIndex', 'skinWeight', 'aArm', 'aS']) g.setAttribute(k, geo.attributes[k]);
  for (const k of ['position', 'normal']) { g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(nr * 3), 3)); g.morphAttributes[k] = [new THREE.BufferAttribute(new Float32Array(nr * 3), 3)]; }
  const rest = new THREE.BufferAttribute(new Float32Array(nr * 3), 3), level = new THREE.BufferAttribute(new Float32Array(nr * 2), 2); g.morphTargetsRelative = true; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);
  mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.visible = false;

  // P: resting surface in figure units, one entry per body vertex. N: its normals. J: joints.
  const near = (P, J, firm) => { // rough selection, a little bigger than the garment
    const hip = J.thighL.y, lo = bra ? hip + (J.uarmL.y - hip) * 0.2 : top ? hip - 0.5 : J.shinL.y + 0.3, hi = top ? J.neck.y + (firm ? 1.5 : 0.5) : hip + 1.5, keep = new Uint8Array(meta.nv);
    for (let i = 0; i < meta.nv; i++) keep[i] = P[i * 3 + 1] > lo && P[i * 3 + 1] < hi && model.armWeight[i] < 0.95 && Math.abs(P[i * 3]) < J.uarmL.x * 1.7 ? 1 : 0;
    return keep;
  };
  const drape = (P, N, J, keep, links, normals, firm) => {
    const slack = (y) => (bra ? 0.05 : 0.07 + 0.2 * Math.min(1, Math.max(0, (J.thighL.y + 2.6 - y) / 2.4)));
    let S = P.slice(); const T = new Float32Array(S.length), hip = J.thighL.y, knee = J.shinL.y;
    for (let it = 0; it < (firm ? 24 : top ? 14 : 18); it++) { // cloth bridges the grooves between muscles instead of following them
      T.set(S); for (let i = 0; i < meta.nv; i++) { if (!keep[i]) continue; const L = links[i]; let x = 0, y = 0, z = 0, n = 0; for (const j of L) if (keep[j]) { x += S[j * 3]; y += S[j * 3 + 1]; z += S[j * 3 + 2]; n++; } if (n < 3) continue; const k = firm ? 0.5 * Math.min(1, Math.max(0.04, (J.uarmL.y - 0.7 - P[i * 3 + 1]) / 0.8)) : 0.5, r = 1 - k; T[i * 3] = S[i * 3] * r + x / n * k; T[i * 3 + 1] = S[i * 3 + 1] * r + y / n * k; T[i * 3 + 2] = S[i * 3 + 2] * r + z / n * k; } S.set(T);
    }
    if (firm) { // firm fabric: the gap to the body is evened out first, so it holds one smooth shape and shows nothing of what it covers
      let gap = new Float32Array(meta.nv), next = gap.slice();
      for (let i = 0; i < meta.nv; i++) if (keep[i]) { const o = i * 3; gap[i] = Math.max(0, slack(P[o + 1]) - ((S[o] - P[o]) * N[o] + (S[o + 1] - P[o + 1]) * N[o + 1] + (S[o + 2] - P[o + 2]) * N[o + 2])); }
      for (let it = 0; it < 16; it++) { for (let i = 0; i < meta.nv; i++) if (keep[i]) { let m = gap[i], sum = 0, n = 0; for (const j of links[i]) if (keep[j]) { m = Math.max(m, gap[j]); sum += gap[j]; n++; } next[i] = it < 5 ? m : n ? (gap[i] + sum) / (n + 1) : gap[i]; } [gap, next] = [next, gap]; }
      const M = normals(S); for (let i = 0; i < meta.nv; i++) if (keep[i]) for (let c = 0; c < 3; c++) S[i * 3 + c] += M[i * 3 + c] * gap[i];
      return S;
    }
    for (let i = 0; i < meta.nv; i++) if (keep[i]) {
      const o = i * 3, y = P[o + 1], loose = top ? 0.07 + 0.2 * Math.min(1, Math.max(0, (hip + 2.6 - y) / 2.4)) : 0.07 + 0.26 * Math.min(1, Math.max(0, (hip - y) / ((hip - knee) * 0.75)));
      const d = (S[o] - P[o]) * N[o] + (S[o + 1] - P[o + 1]) * N[o + 1] + (S[o + 2] - P[o + 2]) * N[o + 2], add = Math.max(0, loose - d);
      for (let c = 0; c < 3; c++) S[o + c] += N[o + c] * add;
    }
    return S;
  };
  mesh.userData.fill = (now, later, N0, N1, J, links, normals, sex) => {
    const firm = top && sex === 'female', keep = near(now, J, firm), A = drape(now, N0, J, keep, links, normals, firm), B = drape(later, N1, J, keep, links, normals, firm), nA = normals(A), nB = normals(B), idx = [];
    for (let t = 0; t < a.tri.length; t += 3) if (keep[a.geo[a.tri[t]]] && keep[a.geo[a.tri[t + 1]]] && keep[a.geo[a.tri[t + 2]]]) idx.push(a.tri[t], a.tri[t + 1], a.tri[t + 2]);
    const pos = g.attributes.position, nor = g.attributes.normal, mp = g.morphAttributes.position[0], mn = g.morphAttributes.normal[0];
    for (let i = 0; i < nr; i++) for (let c = 0; c < 3; c++) { const s = a.geo[i] * 3 + c, o = i * 3 + c; pos.array[o] = A[s]; mp.array[o] = B[s] - A[s]; nor.array[o] = nA[s]; mn.array[o] = nB[s] - nA[s]; }
    // firm clothes hang by their own shape, so their edges stay level where the body underneath curves in
    g.setAttribute('aRest', firm ? rest : geo.attributes.position); g.setAttribute('aS', firm ? level : geo.attributes.aS);
    if (firm) { rest.array.set(pos.array); const st = geo.attributes.aS.array; for (let i = 0; i < nr; i++) for (let c = 0; c < 2; c++) { const s = a.geo[i] * 3 + 1 + c; level.array[i * 2 + c] = st[i * 2 + c] + A[s] - now[s]; } rest.needsUpdate = level.needsUpdate = true; }
    for (const x of [pos, nor, mp, mn]) x.needsUpdate = true; g.setIndex(idx); g.dispose(); mesh.updateMorphTargets();
  };
  return mesh;
}

// A trainer lofted around one foot. Built in the foot bone's own space, so it moves rigidly with it.
export function shoe(P, model, J, side) {
  const bone = model.boneIndex['foot' + side], { skinIndex: si, skinWeight: sw } = model.a, pts = [], j = J['foot' + side], collar = j.y + 0.12;
  for (let i = 0; i < model.meta.nv; i++) { let w = 0; for (let k = 0; k < 4; k++) if (si[i * 4 + k] === bone) w += sw[i * 4 + k]; if (w > 110 && P[i * 3 + 1] < collar + 0.1) pts.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); }
  const z0 = Math.min(...pts.map((p) => p[2])) - 0.1, z1 = Math.max(...pts.map((p) => p[2])) + 0.14, n = 30, m = 28, raw = [];
  for (let s = 0; s <= n; s++) { const z = z0 + ((z1 - z0) * s) / n, near = pts.filter((p) => Math.abs(p[2] - z) < 0.24), x = near.map((p) => p[0]); raw.push(x.length ? [(Math.min(...x) + Math.max(...x)) / 2, (Math.max(...x) - Math.min(...x)) / 2, Math.max(...near.map((p) => p[1]))] : null); }
  for (let s = 0; s <= n; s++) raw[s] ||= raw.find(Boolean); 
  let R = raw; for (let it = 0; it < 4; it++) R = R.map((r, s) => r.map((v, k) => (v * 2 + R[Math.max(0, s - 1)][k] + R[Math.min(n, s + 1)][k]) / 4));
  const pos = [], col = [], idx = [], white = new THREE.Color('#c9c8c2'), body = new THREE.Color('#9aa3a0'), hot = new THREE.Color('#ff6a4a'), c = new THREE.Color();
  const at = (s, v) => { // s along the foot, v around: 0 under the sole, half way over the top
    const t = s / n, [cx, hw, top] = R[s], tip = Math.sqrt(Math.max(0, 1 - Math.max(0, Math.abs(t - 0.5) * 2 - 0.62) ** 2 / 0.38 ** 2)), a = (v / m) * Math.PI * 2 - Math.PI / 2, h = Math.min(collar, Math.max(top, 0.5) + 0.12), lo = -0.13 + 0.12 * Math.max(0, t - 0.75) * 4 * 0.6;
    const ca = Math.cos(a), sa = Math.sin(a), y = (sa + 1) / 2, sole = y < 0.3 ? 1.07 : 1, wide = Math.sign(ca) * Math.abs(ca) ** 0.55 * (hw + 0.13) * sole * (1 - 0.18 * Math.max(0, y - 0.5) * 2);
    return [cx + wide * Math.max(0.02, tip), lo + (sa < 0 ? (1 - Math.abs(sa) ** 0.4) * 0.5 : 0.5 + sa ** 0.85 * 0.5) * (h - lo) * (0.5 + 0.5 * tip), z0 + (z1 - z0) * t];
  };
  for (let s = 0; s <= n; s++) for (let v = 0; v <= m; v++) { const p = at(s, v); pos.push(p[0] - j.x, p[1] - j.y, p[2] - j.z); const t = s / n; c.copy(p[1] < 0.13 ? white : p[1] < 0.19 ? hot : body); if (p[1] > 0.19 && t < 0.13) c.copy(hot); col.push(c.r, c.g, c.b); }
  for (let s = 0; s < n; s++) for (let v = 0; v < m; v++) { const k = s * (m + 1) + v; idx.push(k, k + 1, k + m + 1, k + 1, k + m + 2, k + m + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const o = new THREE.Group(), mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })); mesh.castShadow = mesh.receiveShadow = true; o.add(mesh);
  const lace = new THREE.MeshStandardMaterial({ color: 0x27333b, roughness: 0.9 });
  for (let i = 0; i < 4; i++) { const s = Math.round(n * (0.42 + i * 0.065)), p = at(s, m / 2), l = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.42, 3, 8), lace); l.rotation.z = Math.PI / 2; l.position.set(p[0] - j.x, p[1] - j.y + 0.015, p[2] - j.z); o.add(l); }
  o.userData.free = () => { g.dispose(); mesh.material.dispose(); lace.dispose(); o.children.slice(1).forEach((l) => l.geometry.dispose()); };
  return o;
}

export function neighbours(model) {
  const { geo, tri } = model.a, L = Array.from({ length: model.meta.nv }, () => new Set());
  for (let t = 0; t < tri.length; t += 3) { const [x, y, z] = [geo[tri[t]], geo[tri[t + 1]], geo[tri[t + 2]]]; L[x].add(y).add(z); L[y].add(x).add(z); L[z].add(x).add(y); }
  return L.map((s) => [...s]);
}
