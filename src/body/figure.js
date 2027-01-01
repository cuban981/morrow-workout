// Renders the figure: skin or muscle view, tappable muscles, exercise moves, and the press-and-hold projection morph.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { POSES, N as STANCE } from './poses.js';
import { CUT, garment, shoe, neighbours } from './gym.js';
import { LongHair, soft } from './hair.js';
import { HAIR, BEARD, GROW } from './styles.js';

const V = (a) => new THREE.Vector3(...a);
const RAD = Math.PI / 180;
const X = V([1, 0, 0]), Y = V([0, 1, 0]), Z = V([0, 0, 1]);
const ease = (t) => t * t * (3 - 2 * t);
const loadTex = (url, srgb) => new Promise((ok, no) => new THREE.TextureLoader().load(url, (t) => { t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; ok(t); }, undefined, no));
const loadImg = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });

// Smooth 3D noise shared by skin and hair
const NOISE = `float h3(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float vn(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
export class Figure {
  constructor(canvas, model) {
    this.canvas = canvas; this.model = model; this.groups = model.meta.groups;
    this.yaw = -0.45; this.targetYaw = null; this.auto = true; this.zoom = 1; this.morph = 0; this.morphTo = 0;
    this.selected = 0; this.move = null; this.moveBlend = 0; this.visible = true; this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  async init(base) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = .98;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    const [flesh, mnorm, snorm, skinTex, layers, hair, groupImg] = await Promise.all([loadTex(base + 'flesh.jpg?4', true), loadTex(base + 'mnorm.jpg?4'), loadTex(base + 'snorm.jpg?4'), loadTex(base + 'skin.jpg?4'), loadTex(base + 'layers.png?4'), loadTex(base + 'hair.png?4'), loadImg(base + 'groups.png?4')]);
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(24, 1, 1, 200);
    this.turn = new THREE.Group(); this.scene.add(this.turn);
    // Studio light: a soft room for reflections, one large key light with real shadows, a cool fill and two rim lights.
    const room = new THREE.PMREMGenerator(r), env = new RoomEnvironment(); this.scene.environment = room.fromScene(env, 0.04).texture; this.scene.environmentIntensity = 0.34; env.dispose(); room.dispose();
    this.scene.add(new THREE.HemisphereLight(0xe6ecff, 0x3a2a22, 0.5));
    const light = (c, i, p) => { const l = new THREE.DirectionalLight(c, i); l.position.set(...p); this.scene.add(l); return l; };
    const key = light(0xfff0e0, 2.7, [7, 19, 15]); light(0xbccfff, 0.75, [-12, 7, 9]); light(0xffffff, 1.25, [-8, 13, -13]); light(0xffd2b0, 1.0, [11, 7, -11]);
    key.target.position.set(0, 8, 0); this.scene.add(key.target); key.castShadow = true; this.key = key; key.shadow.mapSize.set(1536, 1536); key.shadow.radius = 5; key.shadow.bias = -0.0012; key.shadow.normalBias = 0.09;
    Object.assign(key.shadow.camera, { left: -11, right: 11, top: 12, bottom: -11, near: 2, far: 48 });

    const c = document.createElement('canvas'); c.width = groupImg.width; c.height = groupImg.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(groupImg, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data; this.idSize = c.width; this.ids = new Uint8Array(c.width * c.height);
    for (let i = 0; i < this.ids.length; i++) this.ids[i] = px[i * 4];
    this.selSize = 1024; this.selData = new Uint8Array(this.selSize ** 2 * 2); // R main muscle, G muscles that help
    this.selTex = new THREE.DataTexture(this.selData, 1024, 1024, THREE.RGFormat);
    Object.assign(this.selTex, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }); this.selTex.needsUpdate = true;

    this.u = {
      tFlesh: { value: flesh }, tMN: { value: mnorm }, tSN: { value: snorm }, tSkin: { value: skinTex }, uFuzz: { value: 0 }, uWash: { value: 1 }, tLayers: { value: layers }, tHair: { value: hair }, uBz: { value: new THREE.Vector4() }, uBl: { value: new THREE.Vector4() }, uCut: { value: new THREE.Vector4() }, uCut2: { value: new THREE.Vector3(1, 1, 0) }, uBeardC: { value: new THREE.Color('#2a1d16') }, uBelt: { value: new THREE.Vector3() }, uUnder: { value: new THREE.Vector3() }, uIris: { value: new THREE.Color('#3b2212') }, tSel: { value: this.selTex }, uMode: { value: 0 }, uSel: { value: 0 }, uDef: { value: new THREE.Vector2(.4, .7) }, uMorph: { value: 0 },
      uSkin: { value: new THREE.Color('#b98563') }, uHair: { value: new THREE.Color('#2a1d16') }, uHairOn: { value: 1 }, uTop: { value: 0 }, uCloth: { value: new THREE.Color('#23272b') }, uBand: { value: new THREE.Color('#d9ddd8') }, uTime: { value: 0 }, uGym: { value: 0 }, uBra: { value: 0 }, uG0: { value: new THREE.Vector4() }, uG1: { value: new THREE.Vector4() },
    };
    this.#mesh(); this.#props(); this.setLook({ hairStyle: 'short' }); this.resize();
    new ResizeObserver(() => this.resize()).observe(this.canvas.parentElement);
    new IntersectionObserver((e) => { this.visible = e[0].isIntersecting; }).observe(this.canvas);
    let last = performance.now();
    const tick = (t) => { requestAnimationFrame(tick); const dt = Math.min(0.05, (t - last) / 1000); last = t; if (this.visible && !this.paused && !document.hidden) this.frame(dt); };
    requestAnimationFrame(tick);
  }

  #cover(x, y, f) { let n = 0; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (f(this.ids[(this.idSize - 1 - (y * 2 + b)) * this.idSize + x * 2 + a])) n++; return Math.min(255, n * 64); }

  // Widens the border of the selected muscle, so its outline is an even line.
  #soften(r) {
    const n = 1024, D = this.selData, A = new Float32Array(n * n), W = 2 * r + 1;
    for (let y = 0; y < n; y++) { let s = 0; for (let x = -r; x < n; x++) { if (x + r < n) s += D[(y * n + x + r) * 2]; if (x - r - 1 >= 0) s -= D[(y * n + x - r - 1) * 2]; if (x >= 0) A[y * n + x] = s / W; } }
    for (let x = 0; x < n; x++) { let s = 0; for (let y = -r; y < n; y++) { if (y + r < n) s += A[(y + r) * n + x]; if (y - r - 1 >= 0) s -= A[(y - r - 1) * n + x]; if (y >= 0) D[(y * n + x) * 2] = s / W; } }
  }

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
    { const B = a['base:male'], R = new Float32Array(nr * 3); for (let i = 0; i < nr; i++) for (let c = 0; c < 3; c++) R[i * 3 + c] = B[a.geo[i] * 3 + c]; geo.setAttribute('aBase', new THREE.BufferAttribute(R, 3)); }
    geo.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(nr * 2), 2)); geo.setAttribute('aEye', new THREE.BufferAttribute(new Float32Array(nr * 3), 3));
    const arm = new Float32Array(nr); for (let i = 0; i < nr; i++) arm[i] = this.model.armWeight[a.geo[i]]; geo.setAttribute('aArm', new THREE.BufferAttribute(arm, 1));
    const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.5, metalness: 0, sheen: 0 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = 'attribute vec3 aBase; varying vec3 vB; attribute float aArm; varying float vArm; varying vec2 vU; varying vec3 vP; varying vec3 vEye; varying vec2 vS; attribute vec2 aS; attribute vec3 aEye;\n' + s.vertexShader.replace('#include <uv_vertex>', 'vB = aBase; vU = uv; vP = position; vEye = aEye; vS = aS; vArm = aArm;');
      s.fragmentShader = `varying vec3 vB; varying vec2 vU; varying vec3 vP; varying vec3 vEye; varying vec2 vS; uniform sampler2D tFlesh,tMN,tSN,tSkin,tLayers,tSel,tHair; uniform float uMode,uSel,uMorph,uFuzz,uWash,uHairOn,uTop,uTime; uniform vec2 uDef; uniform vec3 uBelt,uUnder,uSkin,uHair,uBeardC,uCloth,uBand,uIris; uniform float uGym,uBra; varying float vArm;
        float gCloth, gM, gDef, gEye, gLip, gWet;
        ${NOISE}
        ${CUT}
        ${GROW}
        float gSee;
        // Slopes are stored in the surface's own frame, so they stay steady at grazing angles and never sparkle.
        vec3 detail(vec3 p, vec3 n, vec2 slope){ vec3 px=dFdx(p), py=dFdy(p); vec2 ux=dFdx(vU), uy=dFdy(vU); float det=ux.x*uy.y-uy.x*ux.y; vec3 T=(px*uy.y-py*ux.y)*(det<0.?-1.:1.); T-=n*dot(n,T); float l=length(T); if(l<1e-9) return n; T/=l; vec3 B=cross(n,T); return normalize(n+T*slope.x+B*slope.y); }
        vec3 grain(vec3 p, vec3 n, float h){ vec3 sx=dFdx(p), sy=dFdy(p); vec3 r1=cross(sy,n), r2=cross(n,sx); float det=dot(sx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(max(abs(det),1e-9)*n-clamp(g,-abs(det)*.5,abs(det)*.5)); }
      ` + s.fragmentShader
        .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', `
          // light bleeds a little past the shadow line on skin, red the furthest
          float rawNL = dot( geometryNormal, directLight.direction ); vec3 wrap = vec3(.20,.10,.07) * gWet;
          vec3 irradiance = mix( vec3(dotNL), saturate( (rawNL + wrap) / ((1.+wrap)*(1.+wrap)) ), step(.001,gWet) ) * directLight.color;`))
        .replace('#include <map_fragment>', `
          // skin well under the clothes is left out, so it can't poke through them
          float sock=uGym*step(0.,sockIn(vP)); if(uGym>.5&&(max(topIn(vP,vArm,vS),shortsIn(vP,vArm,vS))>.3||vP.y<uG1.z*.72)) discard; if(uBra>.5&&braIn(vP,vArm,vS)>.45) discard;
          vec4 L=texture2D(tLayers,vU); vec4 S=texture2D(tSel,vU); vec3 A3=texture2D(tSkin,vU).rgb, H=texture2D(tHair,vU).rgb; vec4 M3=texture2D(tMN,vU), K3=texture2D(tSN,vU);
          gEye=step(.2,dot(vEye,vEye)); gDef=mix(uDef.x,uDef.y,uMorph); gM=1.-gEye;
          // muscle shows through where the fat is thin, and more as the body gets leaner
          gSee=clamp(mix(.62,.05,K3.b)+gDef*mix(.55,1.05,K3.b),.05,1.)*mix(1.,.42,uTop);
          float by=vS.x-(uBelt.x+uBelt.y*vS.y), uy=vS.x-(uUnder.x+uUnder.y*vS.y), e1=fwidth(vS.x)*.8+.004; float hemY=mix(uG1.y,uG1.x,mix(.47,.74,uTop)), hemD=vS.x-hemY; float lower=(1.-smoothstep(.3,.34,vArm))*smoothstep(-e1,e1,hemD)*(1.-smoothstep(-e1,e1,by)), topC=smoothstep(.42,.58,L.g)*uTop*(1.-uBra)*smoothstep(-e1,e1,uy); gCloth=max(lower,topC)*(1.-gEye)*(1.-uGym);
          float band=max(lower*smoothstep(-.27-e1,-.27+e1,by)*mix(1.,.9,uTop),topC*(1.-smoothstep(.22-e1,.22+e1,uy)))*gCloth; float ao=mix(L.b,1.,gEye*.55);
          float deep=smoothstep(.5,.95,A3.g), warm=min(A3.g*2.,1.)*(1.-deep); gLip=deep*(1.-gCloth)*(1.-gEye);
          float n2=vn(vP*6.5), n3=vn(vP*24.), n4=vn(vP*70.);
          float tone=(A3.r-.5)*1.9+(n3-.5)*.07+(n4-.5)*.09; vec3 skin=uSkin*exp2(tone*1.15); skin=mix(skin,skin*vec3(.93,1.,1.07),clamp(-tone*1.2,0.,.6)); // darker spots are also a little cooler
          skin*=mix(vec3(1.),vec3(1.12,.87,.83),warm*(.55+.4*n2)); skin=mix(skin,skin*vec3(.66,.42,.39)+vec3(.03,.004,.004),gLip*.82);
          skin*=mix(vec3(1.),mix(vec3(.72,.56,.50),vec3(1.05,1.03,1.02),smoothstep(.45,.95,M3.b)),gSee*.42);   // blood and shade gather in the grooves
          skin*=mix(vec3(.46,.31,.26),vec3(1.),smoothstep(0.,.95,ao));
          skin=mix(skin,uHair*.55+skin*.12,A3.b*uFuzz);
          float strand=smoothstep(.25,.75,vn(vec3(vP.x*38.,vP.y*70.,vP.z*20.)));
          float brow=smoothstep(.12,.75,H.r)*(.55+.45*strand); float head=step(7.,vB.y)*step(abs(vB.x),.95); float scalp=smoothstep(.02,.5,H.b)*scalpAt(vB)*rowsAt(vB)*uHairOn*head; float bd=smoothstep(.1,.8,H.g)*beardAmt(vB);
          skin=mix(skin,uHair*.8,(brow*mix(.8,.6,uTop))*(1.-gEye)); skin=mix(skin,uHair*.55,scalp*(.86+.14*strand)*(1.-gEye)); skin=mix(skin,uBeardC*.7+skin*.06,mix(bd*(.35+.75*smoothstep(.35,.75,vn(vP*55.))),.95*(.75+.25*strand),smoothstep(.7,.95,bd))*(1.-gEye));
          vec3 red=texture2D(tFlesh,vU).rgb; red=red*(red*.95+.10)*vec3(1.,.92,.82); red*=mix(.30,1.12,smoothstep(.25,.85,M3.b))*mix(.4,1.,smoothstep(0.,.8,ao))*(.9+.2*n2);
          vec3 col=mix(skin,red,uMode);
          vec3 cloth=mix(uCloth,uBand,band)*mix(.35,1.,ao)*(.95+.1*n3); col=mix(col,cloth,gCloth); col=mix(col,vec3(.72,.73,.70)*mix(.5,1.,ao)*(.9+.1*sin(vP.x*60.)),sock); gCloth=max(gCloth,sock);
          if(gEye>.5){ vec3 e=normalize(vEye); float a=acos(clamp(e.z,-1.,1.)); float an=atan(e.y,e.x); vec3 white=vec3(.66,.60,.56)*mix(1.,.82,uTop)*(1.-.35*smoothstep(.5,1.1,a)); float big=.08*uTop, ir=1.-smoothstep(.46+big,.50+big,a);
            vec3 iris=uIris*(.6+1.3*vn(vec3(cos(an)*9.,sin(an)*9.,a*5.)))*(1.-.6*smoothstep(.36+big,.49+big,a)); col=mix(white,iris,ir); col=mix(col,vec3(.006),1.-smoothstep(.17+big*.4,.20+big*.4,a)); col*=mix(.35,1.,smoothstep(.0,.42,.34-e.y+.35)); }
          // selected muscle: a glowing edge and a light wash, so the body stays visible underneath
          float sw=S.r, edge=smoothstep(.12,.42,sw)*(1.-smoothstep(.58,.92,sw)), sel=smoothstep(.35,.65,sw)*(1.-gEye), wash=mix(.24*uWash,.58,uMode); edge*=1.-gEye;
          vec3 hot=mix(col*vec3(2.1,.62,.42)+vec3(.10,.008,.004),vec3(.85,.075,.035)*(.45+.75*smoothstep(.3,.9,M3.b)),uMode); col=mix(col,hot,sel*uSel*wash*(gCloth>.5?.6:1.));
          float also=smoothstep(.35,.65,S.g)*(1.-sel)*(1.-gEye); col=mix(col,col*vec3(1.7,.95,.42)+vec3(.07,.022,0.),also*uSel*.5); vec3 glow=(vec3(1.1,.13,.045)*edge*(.75+.25*sin(uTime*2.6))+vec3(.06,.004,.001)*sel*max(uWash,uMode))*uSel;
          gWet=(1.-gCloth)*(1.-gEye)*(1.-uMode*.6); diffuseColor.rgb=col;`)
        .replace('#include <normal_fragment_maps>', `
          { vec2 ms=(texture2D(tMN,vU).rg-.5)*2.6, ss=(texture2D(tSN,vU).rg-.5)*1.5*gSee*1.3; vec2 sl=mix(ss,ms*1.15,uMode)*(1.-gCloth*.8)*(1.-gEye); vec3 q=-vViewPosition;
            normal=detail(q,normal,sl); float nf=1.-smoothstep(.004,.02,fwidth(vP.y)); float po=vn(vP*34.)*.5+vn(vP*85.)*.5; float w=gCloth>.5?sin(vP.y*95.)*.0011:po*.0062*(1.-uMode)*(1.-gEye)*(.35+.65*nf); normal=grain(q,normal,w); vec3 vd=normalize(vViewPosition); float nv=dot(normal,vd); if(nv<.12) normal=normalize(normal+vd*(.12-nv)); }`)
        .replace('#include <roughnessmap_fragment>', 'float oil=vn(vP*7.)*.6+vn(vP*31.)*.4; float roughnessFactor = mix(mix(mix(.72,.50,oil),.40,gLip), mix(.44,.30,oil), uMode); roughnessFactor=mix(roughnessFactor,.95,max(gCloth,max(scalp,bd)*(1.-uMode))); roughnessFactor=mix(roughnessFactor,.06,gEye);')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=ao; reflectedLight.indirectSpecular*=ao*ao; reflectedLight.directSpecular*=mix(.3,1.,ao);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow;');
    };
    const mesh = this.mesh = new THREE.SkinnedMesh(geo, mat); mesh.frustumCulled = false; mesh.add(this.bones[0]); mesh.castShadow = mesh.receiveShadow = true;
    this.rig = new THREE.Group(); this.rig.add(mesh); this.turn.add(this.rig);
    this.scalp = this.#shells('scalp', 30); this.beard = this.#shells('beard', 22);
    this.gym = ['shorts', 'top'].map((n) => { const m = garment(n, this.model, geo, this.u, NOISE); this.rig.add(m); return m; }); this.bra = garment('bra', this.model, geo, this.u, NOISE); this.rig.add(this.bra); this.shoes = []; this.gymStale = true;
    this.strands = new LongHair(this.model, this.u, NOISE); this.rig.add(this.strands.mesh);
    // soft contact shadow
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(9, 7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); this.shadow.rotation.x = -Math.PI / 2; this.turn.add(this.shadow);
  }

  // Hair as thin layers of the body's own surface, each cut to strands. Follows the head in every pose and body shape.
  #shells(name, layers) {
    const { a } = this.model, src = a[name], map = new Map(), ids = []; for (const v of src) if (!map.has(v)) { map.set(v, ids.length); ids.push(v); }
    const n = ids.length, g = new THREE.BufferGeometry(), layer = new Float32Array(n * layers), idx = new Uint32Array(src.length * layers);
    for (let l = 0; l < layers; l++) { layer.fill((l + 0.5) / layers, l * n, (l + 1) * n); for (let i = 0; i < src.length; i++) idx[l * src.length + i] = map.get(src[i]) + l * n; }
    const copy = (k, size, A) => { const s = this.geo.attributes[k], o = new THREE.BufferAttribute(new A(n * layers * size), size, s.normalized); for (let i = 0; i < n * layers; i++) for (let c = 0; c < size; c++) o.array[i * size + c] = s.array[ids[i % n] * size + c]; g.setAttribute(k, o); };
    copy('uv', 2, Uint16Array); copy('aBase', 3, Float32Array); copy('skinIndex', 4, Uint16Array); copy('skinWeight', 4, Float32Array);
    for (const k of ['position', 'normal']) { g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * layers * 3), 3)); g.morphAttributes[k] = [new THREE.BufferAttribute(new Float32Array(n * layers * 3), 3)]; }
    g.morphTargetsRelative = true; g.setAttribute('aL', new THREE.BufferAttribute(layer, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);
    const u = { uLen: { value: 0.2 }, uFreq: { value: 9 }, uCurl: { value: 1 }, tHair: this.u.tHair, uHair: name === 'scalp' ? this.u.uHair : this.u.uBeardC, uCut: this.u.uCut, uCut2: this.u.uCut2, uBz: this.u.uBz, uBl: this.u.uBl, uCenter: { value: new THREE.Vector3() } }, scalp = name === 'scalp';
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.12 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = `attribute float aL; attribute vec3 aBase; varying vec3 vB; varying float vL; varying vec2 vU; varying vec3 vP; uniform float uLen; uniform vec3 uCenter; uniform sampler2D tHair;\n${GROW}` + s.vertexShader.replace('#include <uv_vertex>', `vU = uv; vL = aL; vB = aBase; float grow = ${scalp ? 'scalpAt(aBase) * scalpLen(aBase)' : 'smoothstep(0., .85, texture2D(tHair, uv).g) * beardLen(aBase)'};`)
        .replace('#include <morphtarget_vertex>', `#include <morphtarget_vertex>
          vec3 dirN = normalize(mix(normal, normalize(position - uCenter), ${scalp ? '.6' : '.1'})${scalp ? '' : ' + vec3(0.,-.55,.12)'}); vec3 off = dirN * aL * uLen * ${scalp ? 'max(.05, grow)' : 'max(.02, grow)'}; vP = position + off; transformed += off;`);
      s.fragmentShader = `varying float vL; varying vec3 vB; varying vec2 vU; varying vec3 vP; uniform sampler2D tHair; uniform vec3 uHair; uniform float uFreq,uCurl;
        ${NOISE}
        ${GROW}
        float cutAt; float dens(vec3 p){ vec3 w=vec3(vn(p*uFreq*.5+3.1),vn(p*uFreq*.5+9.7),vn(p*uFreq*.5+17.3))-.5; vec3 q=p*uFreq+w*2.6*uCurl; float a=vn(q), b=vn(q*2.3+5.); float r1=1.-abs(2.*a-1.), r2=1.-abs(2.*b-1.); return mix(vn(vec3(p.x*uFreq*4.,p.y*uFreq*1.3,p.z*uFreq*4.)), r1*.5+r2*.5, uCurl); }
        ` + s.fragmentShader
        .replace('#include <map_fragment>', `float m=${scalp ? 'scalpAt(vB)*smoothstep(0.,.3,texture2D(tHair,vU).b)*rowsAt(vB)' : 'beardAmt(vB)*smoothstep(0.,.5,texture2D(tHair,vU).g)'}; float d=dens(vP); float cut=mix(.10,${scalp ? '.80' : '.74'},pow(vL,1.3)), fw=fwidth(d)*.7+.02; float keep=smoothstep(cut-fw,cut+fw,d)*smoothstep(${scalp ? '.15,.5' : '.45,.85'},m-.25*vn(vP*30.)); if(keep<.08) discard; diffuseColor.a=keep;
          diffuseColor.rgb=uHair*mix(.10,1.15,vL*vL*.8+.2*vL)*mix(.45,1.5,d);`)
        .replace('#include <normal_fragment_maps>', 'vec3 nq=vec3(vn(vP*uFreq*1.6),vn(vP*uFreq*1.6+31.),vn(vP*uFreq*1.6+67.))-.5; normal=normalize(normal*sign(dot(normal,normalize(vViewPosition)))+nq*.75);');
    };
    soft(mat); mat.customProgramCacheKey = () => name;
    const mesh = new THREE.SkinnedMesh(g, mat); mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.userData = { ids, layers, u }; this.rig.add(mesh); return mesh;
  }

  #fillShells(mesh) {
    const { ids, layers, u } = mesh.userData, g = mesh.geometry, G = this.geo, n = ids.length;
    for (const [to, from] of [['position', 0], ['normal', 0], ['position', 1], ['normal', 1]].map(([k, m]) => m ? [g.morphAttributes[k][0], G.morphAttributes[k][0]] : [g.attributes[k], G.attributes[k]])) { for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const v = from.array[ids[i] * 3 + c]; for (let l = 0; l < layers; l++) to.array[(l * n + i) * 3 + c] = v; } to.needsUpdate = true; }
    g.dispose(); u.uCenter.value.copy(this.J.head).add(V([0, 0.75, 0.05])); mesh.bind(this.mesh.skeleton, this.mesh.bindMatrix); mesh.updateMorphTargets();
  }

  // Clothes are only worked out when they are worn, and again when the body changes.
  #fit(m) { const { now, later, J } = this.surface; this.links ||= neighbours(this.model); this.norms ||= [this.#normals(now), this.#normals(later)]; m.userData.fill(now, later, ...this.norms, J, this.links, (P) => this.#normals(P), this.sex); m.bind(this.mesh.skeleton, this.mesh.bindMatrix); }
  setGym(on) {
    this.gymOn = on; this.u.uGym.value = on ? 1 : 0; const bra = !on && this.sex === 'female';
    if (this.J && bra && this.braStale) { this.braStale = false; this.#fit(this.bra); }
    if (on && this.gymStale && this.J) {
      this.gymStale = false; for (const m of this.gym) this.#fit(m);
      for (const o of this.shoes) { o.removeFromParent(); o.userData.free(); } this.shoes = ['L', 'R'].map((s) => { const o = shoe(this.surface.now, this.model, this.J, s); this.B['foot' + s].add(o); return o; });
    }
    for (const m of [...this.gym, ...this.shoes]) m.visible = on;
    this.bra.visible = bra; this.u.uBra.value = bra ? 1 : 0; this.#style();
  }

  // Long loose hair is tied back for a workout, so it doesn't hide the back and shoulders.
  #style() {
    const H = this.hair || HAIR.short, loose = H.strands === 'loose', O = loose && this.gymOn ? { ...H, strands: 'pony' } : H, h = this.strands; h.mesh.visible = !!O.strands && !!this.J; if (!O.strands || !this.J) return;
    const key = [O.strands, O.end, O.front, O.vol, O.wave, O.tight, O.bangs, O.line].join(); if (h.key !== key || h.from !== this.surface) { h.from = this.surface; h.key = key; h.build(O, this.surface, this.#normals(this.surface.now)); h.mesh.bind(this.mesh.skeleton, this.mesh.bindMatrix); }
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
    now = this.#sculpt(now, sex, defNow); later = this.#sculpt(later, sex, defLater); const nA = this.#normals(now), nB = this.#normals(later), pos = geo.attributes.position.array, nor = geo.attributes.normal.array, mp = geo.morphAttributes.position[0].array, mn = geo.morphAttributes.normal[0].array;
    for (let i = 0; i < nr; i++) for (let c = 0; c < 3; c++) {
      const g = a.geo[i] * 3 + c, o = i * 3 + c, off = c === 1;
      pos[o] = (now[g] - (off ? lo : 0)) * k; mp[o] = (later[g] - (off ? lo2 : 0)) * k2 - pos[o]; nor[o] = nA[g]; mn[o] = nB[g] - nA[g];
    }
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
    // morph targets live in a texture that three builds once per geometry; dispose to rebuild it
    geo.dispose();
    const J = meta.bones.map((_, i) => { const j = this.model.joint(now, i); return V([j[0] * k, (j[1] - lo) * k, j[2] * k]); });
    this.J = Object.fromEntries(meta.bones.map(([n], i) => [n, J[i]]));
    const scaled = (P, low, s) => { const Q = new Float32Array(meta.nv * 3); for (let i = 0; i < Q.length; i++) Q[i] = (P[i] - (i % 3 === 1 ? low : 0)) * s; return Q; };
    this.surface = { now: scaled(now, lo, k), later: scaled(later, lo2, k2), J: this.J }; this.gymStale = this.braStale = true; this.norms = null; this.sex = sex; { const { uarmL, neck, thighL, shinL, footL } = this.J; this.u.uG0.value.set(uarmL.x, uarmL.y, neck.y, neck.z); this.u.uG1.value.set(thighL.y, shinL.y, footL.y, 0); }
    const inv = J.map((j) => new THREE.Matrix4().makeTranslation(-j.x, -j.y, -j.z));
    meta.bones.forEach(([, p], i) => { this.bones[i].position.copy(p >= 0 ? J[i].clone().sub(J[p]) : J[i]); this.bones[i].quaternion.identity(); });
    this.mesh.bind(new THREE.Skeleton(this.bones, inv), new THREE.Matrix4());
    this.mesh.updateMorphTargets();
    // eyes: direction of each eyeball vertex from its centre, for the iris
    const E = geo.attributes.aEye.array, eye = [[], []]; for (let i = 0; i < nr; i++) if (a.uv[i * 2] < 400 && a.uv[i * 2 + 1] < 400) eye[pos[i * 3] > 0 ? 0 : 1].push(i);
    for (const L of eye) { const lo3 = [9e9, 9e9, 9e9], hi3 = [-9e9, -9e9, -9e9]; for (const i of L) for (let c = 0; c < 3; c++) { lo3[c] = Math.min(lo3[c], pos[i * 3 + c]); hi3[c] = Math.max(hi3[c], pos[i * 3 + c]); } const r = (hi3[1] - lo3[1]) / 2; for (const i of L) for (let c = 0; c < 3; c++) E[i * 3 + c] = (pos[i * 3 + c] - (lo3[c] + hi3[c]) / 2) / r; }
    geo.attributes.aEye.needsUpdate = true; this.#fillShells(this.scalp); this.#fillShells(this.beard);
    this.u.uTop.value = sex === 'female' ? 1 : 0; this.key.shadow.intensity = sex === 'female' ? 0.45 : 1; // softer, so the chest doesn't leave a dark band on the stomach
    this.u.uDef.value.set(defNow, defLater);
    this.#stance(now, k, lo, sex); this.pose(0, POSES.stand);
    // waistband and top hem: straight lines on the standing body, wherever this body's waist is
    const st = geo.attributes.aS.array, v = new THREE.Vector3(), belt = new Set(meta.belt), under = new Set(meta.under), Q = [[], []]; this.rig.updateMatrixWorld(true); this.mesh.skeleton.update();
    for (let i = 0; i < nr; i++) { v.fromArray(pos, i * 3); this.mesh.applyBoneTransform(i, v); st[i * 2] = v.y; st[i * 2 + 1] = v.z; if (belt.has(a.geo[i])) Q[0].push([v.y, v.z]); if (under.has(a.geo[i])) Q[1].push([v.y, v.z]); }
    geo.attributes.aS.needsUpdate = true;
    const line = (P, u) => { let sy = 0, sz = 0, yz = 0, zz = 0; for (const [y, z] of P) { sy += y / P.length; sz += z / P.length; } for (const [y, z] of P) { yz += (y - sy) * (z - sz); zz += (z - sz) ** 2; } const b = yz / zz; u.set(sy - b * sz, b, 0); };
    line(Q[0], this.u.uBelt.value); line(Q[1], this.u.uUnder.value); this.setGym(!!this.gymOn);
  }

  // Feet under the hips, like a person standing at ease, and only as far apart as the thighs, knees and calves need.
  #stance(P, k, lo, sex) {
    const { thighL: h, shinL: n, footL: f } = this.J, inner = (y) => { const c = this.model.cut(P, y / k + lo, true), A = this.model.parts.trunk; let x = 9e9; for (let t = 0; t < A.length; t++) { const o = A[t] * 3; if (P[o] > 0 && Math.abs((P[o + 1] - lo) * k - y) < 0.25) x = Math.min(x, P[o] * k); } return c[0] ? x : 0; };
    const gap = (t) => { const y = t < 1 ? h.y + (n.y - h.y) * t : n.y + (f.y - n.y) * (t - 1), x = t < 1 ? h.x + (n.x - h.x) * t : n.x + (f.x - n.x) * (t - 1); return Math.max(0, x - inner(y)); }; // flesh between the bone line and the other leg
    const L1 = h.y - n.y, L2 = n.y - f.y, sl = (r, l, x) => (r - x) / l; let th = -0.055; for (const t of [0.35, 0.5, 0.7, 0.95]) th = Math.max(th, sl(gap(t) + 0.03, L1 * t, h.x)); th = Math.min(th, 0.06);
    const knee = h.x + th * L1; let sh = -0.022; for (const t of [1.2, 1.3, 1.45]) sh = Math.max(sh, sl(gap(t) + 0.06, L2 * (t - 1), knee)); sh = Math.min(sh, 0.05);
    STANCE.th.splice(0, 3, th, -1, 0.02); STANCE.sh.splice(0, 3, sh, -1, -0.03); STANCE.ua.splice(0, 3, sex === 'male' ? 0.2 : 0.17, -1, 0.0); STANCE.fa.splice(0, 3, sex === 'male' ? 0.1 : 0.12, -1, 0.2);
  }

  // Raises each muscle a little above its neighbours, more on a leaner body, so the outline shows them too.
  #sculpt(P, sex, def) {
    const N = this.#normals(P), R = this.model.a.relief, Q = P.slice(), k = (0.1 / 127) * (sex === 'female' ? 0.26 : 0.8) * (0.35 + 0.65 * def);
    for (let i = 0; i < this.model.meta.nv; i++) for (let c = 0; c < 3; c++) Q[i * 3 + c] += N[i * 3 + c] * R[i] * k; return Q;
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
  // id: the main muscle. also: others that help, shown in a softer colour.
  select(id, also = []) {
    const key = [id, ...also].join(); this.washT = 0; if (key === this.selKey) return; this.selKey = key; this.selected = id;
    for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) this.selData[(y * 1024 + x) * 2] = id ? this.#cover(x, y, (v) => v === id) : 0;
    for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) this.selData[(y * 1024 + x) * 2 + 1] = also.length ? this.#cover(x, y, (v) => also.includes(v)) : 0;
    if (id) this.#soften(3);
    this.selTex.needsUpdate = true; this.u.uSel.value = id ? 1 : 0;
  }
  face(yaw) { const cur = this.yaw; let d = (yaw - cur) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; this.targetYaw = cur + d; this.auto = false; }
  setMode(m) { this.modeTo = m === 'muscle' ? 1 : 0; }
  // fit: what the scan measured for this style (length, fullness, curl), on top of the style's own numbers
  setLook({ skin, hair, hairStyle, hairFit, beard, beardFit, beardColor, fuzz }) {
    const u = this.u; if (skin) u.uSkin.value.set(skin); if (hair) { u.uHair.value.set(hair); u.uBeardC.value.set(beardColor || hair); }
    const H = this.hair = { ...(HAIR[hairStyle] || HAIR.short), ...(hairFit || {}) }, B = { ...(BEARD[beard] || BEARD.none), ...(beardFit || {}) }; this.hairStyle = hairStyle;
    const set = (m, len, o) => { m.visible = len > 0.015; m.userData.u.uLen.value = len; m.userData.u.uFreq.value = o.freq; m.userData.u.uCurl.value = o.curl; };
    set(this.scalp, H.len, H); set(this.beard, Math.max(...B.len) > 0 ? 1 : 0, B); u.uHairOn.value = H.shade; u.uCut.value.set(H.line, H.bald, H.mohawk, H.rows); u.uCut2.value.set(H.top, H.sides, 0);
    u.uBz.value.fromArray(B.zones); u.uBl.value.fromArray(B.len); u.uFuzz.value = { none: 0, light: 0.42, full: 0.85 }[fuzz] ?? 0; this.#style();
  }

  resize() { const p = this.canvas.parentElement, w = p.clientWidth, h = p.clientHeight; if (!w || !h) return; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  frame(dt) {
    if (!this.J) return;
    if (this.targetYaw != null) { this.yaw += (this.targetYaw - this.yaw) * Math.min(1, dt * 7); if (Math.abs(this.targetYaw - this.yaw) < .004) this.targetYaw = null; }
    else if (this.auto && !this.move && !this.holding && !this.reduced) this.yaw += dt * .32;
    this.turn.rotation.y = this.yaw; this.turn.updateMatrixWorld();
    this.morph += (this.morphTo - this.morph) * (1 - Math.exp(-dt * 7)); if (Math.abs(this.morphTo - this.morph) < .002) this.morph = this.morphTo;
    this.mesh.morphTargetInfluences[0] = this.morph; for (const m of this.gym) if (m.visible) m.morphTargetInfluences[0] = this.morph; this.u.uMorph.value = this.morph; this.u.uSel.value = this.selected ? 1 - this.morph : 0;
    this.u.uMode.value += ((this.modeTo || 0) - this.u.uMode.value) * Math.min(1, dt * 8); this.u.uTime.value += dt;
    this.washT = (this.washT || 0) + dt; this.u.uWash.value = this.gymOn ? 1 : 0.12 + 0.88 * Math.min(1, Math.max(0, 3.2 - this.washT)); // the tint settles into an outline, so the skin shows
    this.moveBlend += ((this.move ? 1 : 0) - this.moveBlend) * Math.min(1, dt * 6); if (this.moveBlend < .004 && !this.move) { this.moveBlend = 0; this.lastMove = null; }
    const m = this.move || this.lastMove;
    if (m) { if (this.move && !this.reduced) m.t += dt * 1000 / m.mv.beat; const s = this.reduced ? 1 : 1 - Math.abs((m.t % 2) - 1); this.pose(ease(s), m.mv, Math.min(1, this.moveBlend * 1.02)); }
    else { this.breath = (this.breath || 0) + dt; this.pose(0, POSES.stand); }
    // camera frames the standing body, or pulls back for wide moves
    const wide = this.moveBlend, asp = this.camera.aspect, mm = m?.mv, floor = mm?.floor, mix = (a, b) => a + (b - a) * wide;
    const fit = Math.max(mix(20.4, mm?.bar ? 28 : floor ? 15 : this.gymOn ? 23 : 24), mix(11.6, floor || mm?.bench ? 21 : 14) / asp) / (2 * Math.tan(12 * RAD)) / mix(this.zoom, 1);
    this.dist = this.dist ? this.dist + (fit - this.dist) * Math.min(1, dt * 6) : fit;
    const cy = mix(8.6 + Math.max(0, this.zoom - 1) * 2.6, mm?.bar ? 11 : floor ? 4.2 : mm?.bench ? 6 : this.gymOn ? 9.2 : 9.8);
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
