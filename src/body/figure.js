// Renders the figure: skin or muscle view, tappable muscles, exercise moves, and the press-and-hold projection morph.
import * as THREE from 'three';
import { POSES } from './poses.js';

const V = (a) => new THREE.Vector3(...a);
const RAD = Math.PI / 180;
const X = V([1, 0, 0]), Y = V([0, 1, 0]), Z = V([0, 0, 1]);
const ease = (t) => t * t * (3 - 2 * t);
const loadTex = (url, srgb) => new Promise((ok, no) => new THREE.TextureLoader().load(url, (t) => { t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; ok(t); }, undefined, no));
const loadImg = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });

export class Figure {
  constructor(canvas, model) {
    this.canvas = canvas; this.model = model; this.groups = model.meta.groups;
    this.yaw = -0.45; this.targetYaw = null; this.auto = true; this.zoom = 1; this.morph = 0; this.morphTo = 0;
    this.selected = 0; this.move = null; this.moveBlend = 0; this.visible = true; this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  async init(base) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12;
    const [relief, fibre, layers, groupImg] = await Promise.all([loadTex(base + 'relief.jpg'), loadTex(base + 'fibre.jpg'), loadTex(base + 'layers.png'), loadImg(base + 'groups.png')]);
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(24, 1, 1, 200);
    this.turn = new THREE.Group(); this.scene.add(this.turn);
    this.scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x2a211c, 1.15));
    const light = (c, i, p) => { const l = new THREE.DirectionalLight(c, i); l.position.set(...p); this.scene.add(l); };
    light(0xfff1e2, 2.6, [6, 11, 12]); light(0xbfd4ff, 1.1, [-10, 5, 6]); light(0xffffff, 2.4, [-5, 9, -12]); light(0xffd9c0, 1.2, [9, 4, -9]);

    const c = document.createElement('canvas'); c.width = groupImg.width; c.height = groupImg.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(groupImg, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data; this.idSize = c.width; this.ids = new Uint8Array(c.width * c.height);
    for (let i = 0; i < this.ids.length; i++) this.ids[i] = px[i * 4];
    this.selSize = 1024; this.selData = new Uint8Array(this.selSize ** 2 * 2); // R selected muscle, G any muscle
    for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) this.selData[(y * 1024 + x) * 2 + 1] = this.#cover(x, y, (v) => v > 0);
    this.selTex = new THREE.DataTexture(this.selData, 1024, 1024, THREE.RGFormat);
    Object.assign(this.selTex, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }); this.selTex.needsUpdate = true;

    this.u = {
      tRelief: { value: relief }, tFibre: { value: fibre }, tLayers: { value: layers }, tSel: { value: this.selTex }, uMode: { value: 0 }, uSel: { value: 0 }, uDef: { value: new THREE.Vector2(.4, .7) }, uMorph: { value: 0 },
      uSkin: { value: new THREE.Color('#b98563') }, uHair: { value: new THREE.Color('#2a1d16') }, uHairOn: { value: 1 }, uTop: { value: 0 }, uCloth: { value: new THREE.Color('#23272b') }, uBand: { value: new THREE.Color('#d9ddd8') }, uTime: { value: 0 },
    };
    this.#mesh(); this.#props(); this.resize();
    new ResizeObserver(() => this.resize()).observe(this.canvas.parentElement);
    new IntersectionObserver((e) => { this.visible = e[0].isIntersecting; }).observe(this.canvas);
    let last = performance.now();
    const tick = (t) => { requestAnimationFrame(tick); const dt = Math.min(0.05, (t - last) / 1000); last = t; if (this.visible && !this.paused && !document.hidden) this.frame(dt); };
    requestAnimationFrame(tick);
  }

  #cover(x, y, f) { let n = 0; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (f(this.ids[(this.idSize - 1 - (y * 2 + b)) * this.idSize + x * 2 + a])) n++; return Math.min(255, n * 64); }

  #mesh() {
    const { meta, a } = this.model, geo = this.geo = new THREE.BufferGeometry(), nr = meta.nr;
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nr * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nr * 3), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(a.uv.slice(), 2, true));
    const si = new Uint16Array(nr * 4), sw = new Float32Array(nr * 4);
    for (let i = 0; i < nr; i++) for (let k = 0; k < 4; k++) { si[i * 4 + k] = a.skinIndex[a.geo[i] * 4 + k]; sw[i * 4 + k] = a.skinWeight[a.geo[i] * 4 + k] / 255; }
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    geo.setIndex(new THREE.BufferAttribute(a.tri.slice(), 1));
    geo.morphTargetsRelative = true;
    geo.morphAttributes.position = [new THREE.BufferAttribute(new Float32Array(nr * 3), 3)];
    geo.morphAttributes.normal = [new THREE.BufferAttribute(new Float32Array(nr * 3), 3)];
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);
    this.bones = meta.bones.map(([n]) => { const b = new THREE.Bone(); b.name = n; return b; });
    meta.bones.forEach(([, p], i) => { if (p >= 0) this.bones[p].add(this.bones[i]); });
    this.B = Object.fromEntries(this.bones.map((b) => [b.name, b]));
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.58, metalness: 0 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = 'varying vec2 vU;\n' + s.vertexShader.replace('#include <uv_vertex>', 'vU = uv;');
      s.fragmentShader = `varying vec2 vU; uniform sampler2D tRelief,tFibre,tLayers,tSel; uniform float uMode,uSel,uMorph,uHairOn,uTop,uTime; uniform vec2 uDef; uniform vec3 uSkin,uHair,uCloth,uBand;
        float gCloth; float gM; float gDef;
        float relief(vec2 uv){ float r=texture2D(tRelief,uv).r; float f=texture2D(tFibre,uv).r;
          float skin=(r-.6)*mix(.08,.88,gDef); float mus=(r-.6)*1.5+(f-.5)*.34; return mix(skin,mus,uMode*gM)*(1.-gCloth*.82); }
        vec3 bump(vec3 p, vec3 n, float s, float fd){ vec2 dx=dFdx(vU), dy=dFdy(vU); float h=relief(vU); vec2 dh=vec2(relief(vU+dx)-h, relief(vU+dy)-h)*s;
          vec3 sx=dFdx(p), sy=dFdy(p); vec3 r1=cross(sy,n), r2=cross(n,sx); float det=dot(sx,r1)*fd; vec3 g=sign(det)*(dh.x*r1+dh.y*r2); return normalize(abs(det)*n-g); }
      ` + s.fragmentShader
        .replace('#include <map_fragment>', `
          vec4 L=texture2D(tLayers,vU); vec4 S=texture2D(tSel,vU); float R=texture2D(tRelief,vU).r, Fb=texture2D(tFibre,vU).r;
          gDef=mix(uDef.x,uDef.y,uMorph); gM=smoothstep(.25,.75,S.g);
          float lower=smoothstep(.42,.58,L.r), topC=smoothstep(.42,.58,L.g)*uTop; gCloth=max(lower,topC);
          float band=smoothstep(.42,.58,L.b)*gCloth; float hair=smoothstep(.4,.62,L.b)*uHairOn*step(L.r+L.g,.02);
          vec3 skin=uSkin*mix(1.,mix(.74,1.06,smoothstep(.25,.95,R)),gDef*.85); skin=mix(skin,uHair,hair*.94);
          vec3 red=mix(vec3(.11,.006,.008),vec3(.36,.022,.02),smoothstep(.25,.95,R))*mix(.72,1.22,Fb); red=mix(red,vec3(.85,.62,.5),smoothstep(.86,.98,Fb)*.12);
          vec3 bare=vec3(.20,.19,.18); vec3 col=mix(skin,mix(bare,red,gM),uMode);
          vec3 cloth=mix(uCloth,uBand,band); col=mix(col,cloth,gCloth);
          float sel=smoothstep(.3,.8,S.r)*uSel; vec3 hot=mix(vec3(.75,.05,.02),vec3(.95,.12,.06),R)*mix(.88,1.1,Fb);
          col=mix(col,hot,sel*(gCloth>.5?.55:.86)); diffuseColor.rgb=col;`)
        .replace('#include <normal_fragment_maps>', 'normal = bump(-vViewPosition, normal, .085, faceDirection);')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(.6,.4,uMode*gM), .92, max(gCloth,hair));')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(.22,.012,.004)*sel*(.75+.25*sin(uTime*2.6));');
    };
    const mesh = this.mesh = new THREE.SkinnedMesh(geo, mat); mesh.frustumCulled = false; mesh.add(this.bones[0]);
    this.rig = new THREE.Group(); this.rig.add(mesh); this.turn.add(this.rig);
    // soft contact shadow
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(9, 7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); this.shadow.rotation.x = -Math.PI / 2; this.turn.add(this.shadow);
  }

  #props() {
    const steel = new THREE.MeshStandardMaterial({ color: 0x8d9499, roughness: 0.35, metalness: 0.7 }), rub = new THREE.MeshStandardMaterial({ color: 0x1b1e20, roughness: 0.8 });
    const cyl = (r, l, m) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 20), m); o.rotation.z = Math.PI / 2; return o; };
    const P = this.P = {};
    const db = () => { const g = new THREE.Group(); g.add(cyl(0.11, 1.5, steel)); for (const s of [-1, 1]) { const w = cyl(0.42, 0.42, rub); w.position.x = s * 0.72; g.add(w); } return g; };
    P.dbL = db(); P.dbR = db();
    P.bb = new THREE.Group(); P.bb.add(cyl(0.1, 13, steel)); for (const s of [-1, 1]) { const w = cyl(1.5, 0.35, rub); w.position.x = s * 5.4; P.bb.add(w); }
    P.bar = cyl(0.13, 9, steel);
    P.bars = new THREE.Group(); for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 6, 16), steel); b.rotation.x = Math.PI / 2; b.position.x = s; P.bars.add(b); }
    P.bench = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.4, 9.5), rub); P.seat = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.4, 3.2), rub);
    for (const o of Object.values(P)) { o.visible = false; this.turn.add(o); }
  }

  // Rebuild the surface. `now` and `later` are vertex arrays from BodyModel.shape.
  setBodies(now, later, sex, defNow, defLater) {
    const { meta, a } = this.model, geo = this.geo, nr = meta.nr, [lo, hi] = this.model.extent(now), k = 17 / (hi - lo);
    const [lo2, hi2] = this.model.extent(later), k2 = 17 / (hi2 - lo2);
    const nA = this.#normals(now), nB = this.#normals(later), pos = geo.attributes.position.array, nor = geo.attributes.normal.array, mp = geo.morphAttributes.position[0].array, mn = geo.morphAttributes.normal[0].array;
    for (let i = 0; i < nr; i++) for (let c = 0; c < 3; c++) {
      const g = a.geo[i] * 3 + c, o = i * 3 + c, off = c === 1;
      pos[o] = (now[g] - (off ? lo : 0)) * k; mp[o] = (later[g] - (off ? lo2 : 0)) * k2 - pos[o]; nor[o] = nA[g]; mn[o] = nB[g] - nA[g];
    }
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
    // morph targets live in a texture that three builds once per geometry; dispose to rebuild it
    geo.dispose();
    const J = meta.bones.map((_, i) => { const j = this.model.joint(now, i); return V([j[0] * k, (j[1] - lo) * k, j[2] * k]); });
    this.J = Object.fromEntries(meta.bones.map(([n], i) => [n, J[i]]));
    const inv = J.map((j) => new THREE.Matrix4().makeTranslation(-j.x, -j.y, -j.z));
    meta.bones.forEach(([, p], i) => { this.bones[i].position.copy(p >= 0 ? J[i].clone().sub(J[p]) : J[i]); this.bones[i].quaternion.identity(); });
    this.mesh.bind(new THREE.Skeleton(this.bones, inv), new THREE.Matrix4());
    this.mesh.updateMorphTargets();
    this.u.uTop.value = sex === 'female' ? 1 : 0; this.u.uDef.value.set(defNow, defLater);
    this.pose(0, POSES.stand);
  }

  #normals(P) {
    const { geo, tri } = this.model.a, N = new Float32Array(this.model.meta.nv * 3);
    for (let t = 0; t < tri.length; t += 3) {
      const a = geo[tri[t]] * 3, b = geo[tri[t + 1]] * 3, c = geo[tri[t + 2]] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (const o of [a, b, c]) { N[o] += x; N[o + 1] += y; N[o + 2] += z; }
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
    return N;
  }

  pose(t, mv, from = 1) {
    if (!this.J) return;
    const A = mv.a, B = mv.b, S = POSES.stand.a, J = this.J, bones = this.B, W = {};
    const num = (k) => { const v = (A[k] || 0) + ((B[k] || 0) - (A[k] || 0)) * t; return (S[k] || 0) + (v - (S[k] || 0)) * from; };
    const get = (o, k, right) => (right && o[k + 'R'] ? o[k + 'R'] : o[k]);
    const dir = (k, right) => {
      const m = (a) => { const v = V(a).normalize(); if (right) v.x *= -1; return v; };
      const slerp = (p, q, s) => { const e = new THREE.Quaternion().setFromUnitVectors(p, q); return p.clone().applyQuaternion(new THREE.Quaternion().slerp(e, s)); };
      return slerp(m(S[k]), slerp(m(get(A, k, right)), m(get(B, k, right)), t), from);
    };
    const q = (ax, d) => new THREE.Quaternion().setFromAxisAngle(ax, d * RAD);
    const set = (n, world) => { W[n] = world; const p = this.model.meta.bones[this.model.boneIndex[n]][1]; bones[n].quaternion.copy(p < 0 ? world : W[this.model.meta.bones[p][0]].clone().invert().multiply(world)); };
    const lean = q(X, num('p')), tw = num('tw'), sb = num('sb'), c = num('c');
    set('root', lean.clone());
    set('spine', lean.clone().multiply(q(Y, tw * .5)).multiply(q(Z, sb * .5)).multiply(q(X, c * .5)));
    set('chest', lean.clone().multiply(q(Y, tw)).multiply(q(Z, sb)).multiply(q(X, c)));
    set('neck', W.chest.clone().multiply(q(X, num('hd') * .5)).multiply(q(Z, num('hs') * .5)));
    set('head', W.chest.clone().multiply(q(Y, -tw * .6)).multiply(q(X, num('hd'))).multiply(q(Z, num('hs'))));
    const spin = q(Y, tw).multiply(q(Z, sb * .9));
    for (const s of ['L', 'R']) {
      const R = s === 'R', sg = R ? -1 : 1;
      const seg = (bone, child, k, extra) => { const rest = J[child].clone().sub(J[bone]).normalize(), d = dir(k, R); if (extra) d.applyQuaternion(extra); set(bone, new THREE.Quaternion().setFromUnitVectors(rest, d)); return d; };
      set('clav' + s, W.chest.clone().multiply(q(Z, sg * num('clav'))));
      const ua = seg('uarm' + s, 'farm' + s, 'ua', spin), fa = seg('farm' + s, 'hand' + s, 'fa', spin);
      // keep the hand in line with the forearm
      set('hand' + s, q(new THREE.Vector3().crossVectors(fa, Math.abs(fa.y) > .8 ? V([0, 0, 1]) : Y).normalize(), num('hand')).multiply(W['farm' + s]));
      seg('thigh' + s, 'shin' + s, 'th'); seg('shin' + s, 'foot' + s, 'sh');
      const ft = R && (A.ftR != null || B.ftR != null) ? (A.ftR ?? A.ft) + ((B.ftR ?? B.ft) - (A.ftR ?? A.ft)) * t : num('ft');
      set('foot' + s, q(X, ft * (R ? from : 1)));
    }
    // place the body: tip it, then pin whatever should stay still
    this.rig.position.set(0, 0, 0); this.rig.quaternion.copy(q(X, num('g'))); this.rig.updateMatrixWorld(true);
    const inv = this.turn.matrixWorld.clone().invert();
    const at = (n) => bones[n].getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    const mid = (a, b) => at(a).add(at(b)).multiplyScalar(.5);
    const an = A.anchor || 'feet', r = this.rig.position, ankle = J.footL.y;
    const toe = (s) => at('foot' + s).add(V([0, -ankle * .75, 1.5]).applyQuaternion(bones['foot' + s].getWorldQuaternion(new THREE.Quaternion()).premultiply(this.turn.quaternion.clone().invert())));
    let p;
    if (an === 'feet') { p = mid('footL', 'footR'); r.set(-p.x * .0, ankle - Math.min(at('footL').y, at('footR').y), -p.z + J.footL.z); }
    else if (an === 'leftfoot' || an === 'rightfoot') { p = at(an === 'leftfoot' ? 'footL' : 'footR'); r.set(0, ankle - p.y, J.footL.z - p.z); }
    else if (an === 'frontfoot') { p = at('footL'); r.set(0, ankle - p.y, 2.6 - p.z); }
    else if (an === 'toes') { p = toe('L'); r.set(0, .2 - p.y, 1.5 - p.z); }
    else if (an === 'hands' && num('g') > 20) { p = mid('handL', 'handR'); r.set(0, .35 - p.y, 3.4 - p.z); }
    else if (an === 'hands') { p = mid('handL', 'handR'); r.set(0, (this.move?.key === 'dip' ? 9.2 : 18.6) - p.y, -p.z); }
    else if (an === 'elbows') { p = mid('farmL', 'farmR'); r.set(0, .45 - p.y, 3.6 - p.z); }
    else if (an === 'back') { p = at('chest'); r.set(0, (mv.bench ? 4.9 : 1.25) - p.y, -3 - p.z); }
    else if (an === 'shoulders') { p = at('neck'); r.set(0, .95 - p.y, -5 - p.z); }
    else if (an === 'belly') { p = at('spine'); r.set(0, (mv.bench ? 5.2 : 1.35) - p.y, -p.z); }
    else if (an === 'root') { const low = Math.min(at('footL').y, at('shinL').y - (num('g') > 45 ? .1 : 9), at('shinR').y - (num('g') > 45 ? .1 : 9)); p = at('root'); r.set(0, (mv.seat ? 5.9 : num('g') > 45 ? .55 + p.y - low : 1.3) - p.y, -p.z - (num('g') > 45 ? 1 : 0)); }
    if (from < 1) { const stand = V([0, 0, 0]); r.lerpVectors(stand, r.clone(), from); }
    this.rig.updateMatrixWorld(true);
    this.#place(mv, from, at, mid);
  }

  #place(mv, from, at, mid) {
    const P = this.P, on = from > .6; for (const o of Object.values(P)) o.visible = false;
    if (!on) return;
    const grip = (s) => { const h = at('hand' + s), f = h.clone().sub(at('farm' + s)).normalize(); return h.addScaledVector(f, .85); };
    if (mv.load === 'db') for (const s of ['L', 'R']) { const o = P['db' + s]; o.visible = true; o.position.copy(grip(s)); const f = at('hand' + s).sub(at('farm' + s)).normalize(); const ax = Math.abs(f.y) > .8 && mv.a.p < 40 && !mv.a.g ? Z : X; o.quaternion.setFromUnitVectors(X, ax); }
    if (mv.load === 'bb') { P.bb.visible = true; P.bb.position.copy(grip('L').add(grip('R')).multiplyScalar(.5)); }
    if (mv.bar) { P.bar.visible = true; P.bar.position.copy(grip('L').add(grip('R')).multiplyScalar(.5)); }
    if (mv.bars) { P.bars.visible = true; const a = grip('L'); P.bars.position.set(0, a.y, a.z); P.bars.children.forEach((b, i) => { b.position.x = (i ? 1 : -1) * Math.abs(a.x); }); }
    if (mv.bench) { P.bench.visible = true; const c = mid('chest', 'root'); P.bench.position.set(0, 3.55, c.z + (mv.a.g > 0 ? -.5 : -.6)); }
    if (mv.seat) { P.seat.visible = true; const c = at('root'); P.seat.position.set(0, c.y - 1.45, c.z + .4); }
  }

  play(key) { this.move = key && POSES[key] ? { key, mv: POSES[key], t: 0 } : null; if (this.move) { this.lastMove = this.move; this.targetYaw = this.yaw - (((this.yaw % 6.2832) + 9.4248) % 6.2832 - 3.1416) - .95; } }
  select(id) {
    this.selected = id;
    for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) this.selData[(y * 1024 + x) * 2] = id ? this.#cover(x, y, (v) => v === id) : 0;
    this.selTex.needsUpdate = true; this.u.uSel.value = id ? 1 : 0;
  }
  face(yaw) { const cur = this.yaw; let d = (yaw - cur) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; this.targetYaw = cur + d; this.auto = false; }
  setMode(m) { this.modeTo = m === 'muscle' ? 1 : 0; }
  setLook({ skin, hair, hairOn }) { if (skin) this.u.uSkin.value.set(skin); if (hair) this.u.uHair.value.set(hair); if (hairOn != null) this.u.uHairOn.value = hairOn ? 1 : 0; }

  resize() { const p = this.canvas.parentElement, w = p.clientWidth, h = p.clientHeight; if (!w || !h) return; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  frame(dt) {
    if (!this.J) return;
    if (this.targetYaw != null) { this.yaw += (this.targetYaw - this.yaw) * Math.min(1, dt * 7); if (Math.abs(this.targetYaw - this.yaw) < .004) this.targetYaw = null; }
    else if (this.auto && !this.move && !this.holding && !this.reduced) this.yaw += dt * .32;
    this.turn.rotation.y = this.yaw; this.turn.updateMatrixWorld();
    this.morph += (this.morphTo - this.morph) * (1 - Math.exp(-dt * 7)); if (Math.abs(this.morphTo - this.morph) < .002) this.morph = this.morphTo;
    this.mesh.morphTargetInfluences[0] = this.morph; this.u.uMorph.value = this.morph; this.u.uSel.value = this.selected ? 1 - this.morph * .9 : 0;
    this.u.uMode.value += ((this.modeTo || 0) - this.u.uMode.value) * Math.min(1, dt * 8); this.u.uTime.value += dt;
    this.moveBlend += ((this.move ? 1 : 0) - this.moveBlend) * Math.min(1, dt * 6); if (this.moveBlend < .004 && !this.move) { this.moveBlend = 0; this.lastMove = null; }
    const m = this.move || this.lastMove;
    if (m) { if (this.move && !this.reduced) m.t += dt * 1000 / m.mv.beat; const s = this.reduced ? 1 : 1 - Math.abs((m.t % 2) - 1); this.pose(ease(s), m.mv, Math.min(1, this.moveBlend * 1.02)); }
    else { this.breath = (this.breath || 0) + dt; this.pose(0, POSES.stand); }
    // camera frames the standing body, or pulls back for wide moves
    const wide = this.moveBlend, asp = this.camera.aspect, mm = m?.mv, floor = mm?.floor, mix = (a, b) => a + (b - a) * wide;
    const fit = Math.max(mix(20.4, mm?.bar ? 28 : floor ? 15 : 24), mix(11.6, floor || mm?.bench ? 21 : 14) / asp) / (2 * Math.tan(12 * RAD)) / mix(this.zoom, 1);
    this.dist = this.dist ? this.dist + (fit - this.dist) * Math.min(1, dt * 6) : fit;
    const cy = mix(8.6 + Math.max(0, this.zoom - 1) * 2.6, mm?.bar ? 11 : floor ? 4.2 : mm?.bench ? 6 : 9.8);
    this.camera.position.set(0, cy + 1.2 + wide * 3, this.dist); this.camera.lookAt(0, cy, 0);
    this.renderer.render(this.scene, this.camera);
  }

  // Which muscle is under a screen point? returns group id, 0 for body without a muscle, -1 for a miss.
  pick(cx, cy) {
    const r = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2), this.camera);
    const saved = this.geo.boundingSphere; this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), 30); this.mesh.boundingBox = null;
    const hit = ray.intersectObject(this.mesh, false)[0]; this.geo.boundingSphere = saved;
    if (!hit) return -1;
    const S = this.idSize, x = Math.floor(hit.uv.x * S), y = Math.floor((1 - hit.uv.y) * S);
    for (let rad = 0; rad < 26; rad += 5) for (let a = 0; a < 6.28; a += .8) { const id = this.ids[Math.min(S - 1, Math.max(0, Math.round(y + Math.sin(a) * rad))) * S + Math.min(S - 1, Math.max(0, Math.round(x + Math.cos(a) * rad)))]; if (id) return id; }
    return 0;
  }
}
