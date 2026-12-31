"""Builds public/assets/body.{json,bin} and textures from MakeHuman's CC0 assets.
usage: MAKEHUMAN_DATA=/path/to/makehuman/data python3 tools/build_body.py"""
import json, sys
from regions import *
from PIL import Image, ImageFilter

OUT = __file__.rsplit('/', 2)[0] + '/public/assets/' if '/' in __file__ else '../public/assets/'
S = 2048
V, VT, Gr, F = load_obj(); N0 = len(V)

# ---------- skeleton ----------
BONES = [  # name, parent, joint helper group
 ('root', None, 'joint-pelvis'), ('spine', 'root', 'joint-spine-4'), ('chest', 'spine', 'joint-spine-2'),
 ('neck', 'chest', 'joint-neck'), ('head', 'neck', 'joint-head')]
for s_ in 'LR':
    l = s_.lower()
    BONES += [('clav'+s_, 'chest', f'joint-{l}-clavicle'), ('uarm'+s_, 'clav'+s_, f'joint-{l}-shoulder'), ('farm'+s_, 'uarm'+s_, f'joint-{l}-elbow'),
              ('hand'+s_, 'farm'+s_, f'joint-{l}-hand'), ('thigh'+s_, 'root', f'joint-{l}-upper-leg'), ('shin'+s_, 'thigh'+s_, f'joint-{l}-knee'),
              ('foot'+s_, 'shin'+s_, f'joint-{l}-ankle')]
names = [b[0] for b in BONES]
def merged(b):
    side = b[-1] if b[-2] == '.' else ''
    k = b.split('.')[0]
    for pre, to in [('clavicle','clav'),('shoulder','clav'),('upperarm','uarm'),('lowerarm','farm'),('wrist','hand'),('metacarpal','hand'),('finger','hand'),
                    ('upperleg','thigh'),('lowerleg','shin'),('foot','foot'),('toe','foot')]:
        if k.startswith(pre): return to + side
    if k in ('root', 'pelvis'): return 'root'
    if k in ('spine05', 'spine04'): return 'spine'
    if k in ('spine03', 'spine02', 'spine01', 'breast'): return 'chest'
    if k in ('neck01', 'neck02'): return 'neck'
    return 'head'
WM = np.zeros((N0, len(names)))
for b, l in weights().items():
    j = names.index(merged(b))
    for i, w in l: WM[i, j] += w

# ---------- geometry ----------
faces = F['body'] + F['helper-l-eye'] + F['helper-r-eye']
eyes = set(Gr['helper-l-eye'] + Gr['helper-r-eye'])
T = tris(faces)
keep = sorted(set(T[:, :, 0].ravel()))
joint_idx = [Gr[b[2]] for b in BONES] + [Gr['joint-l-foot-1'], Gr['joint-r-foot-1']]
geo = {v: i for i, v in enumerate(keep)}
rv, rmap = [], {}
tri = []
for t in T:
    for v, vt in t:
        key = (v, -1 if v in eyes else vt)
        if key not in rmap: rmap[key] = len(rv); rv.append(key)
        tri.append(rmap[key])
gi = np.array([geo[v] for v, _ in rv], np.uint16)
uv = np.array([[.004, .004] if vt < 0 else VT[vt] for _, vt in rv])
NV = len(keep); NJ = len(joint_idx)
def pack(A):   # body verts followed by joint centres
    return np.vstack([A[keep], [A[j].mean(0) for j in joint_idx]])
WM[list(eyes)] = 0; WM[list(eyes), names.index('head')] = 1
wk = WM[keep]; o = np.argsort(-wk, 1)[:, :4]; ww = np.take_along_axis(wk, o, 1); ww /= ww.sum(1, keepdims=True)

blob = bytearray(); meta = {'bones': [[b[0], names.index(b[1]) if b[1] else -1] for b in BONES], 'nv': NV, 'nj': NJ, 'nr': len(rv), 'nt': len(tri) // 3, 'arrays': {}, 'targets': {}}
def add(name, a):
    while len(blob) % 4: blob.append(0)
    meta['arrays'][name] = [len(blob), int(a.size), a.dtype.name]; blob.extend(a.tobytes())
add('geo', gi); add('uv', np.round(uv * 65535).astype(np.uint16)); add('tri', np.array(tri, np.uint16))
add('skinIndex', o.astype(np.uint8)); add('skinWeight', np.round(ww * 255).astype(np.uint8))
def target(name, D):
    D = pack(D); nz = np.nonzero(np.abs(D).max(1) > 2e-3)[0]; sc = max(np.abs(D).max(), 1e-6) / 32767
    q = np.round(D / sc).astype(np.int16)
    dense = len(nz) > .75 * len(D)
    add('t:' + name, q if dense else q[nz])
    if not dense: add('i:' + name, nz.astype(np.uint16))
    meta['targets'][name] = float(sc)
L = lambda n: load_target(n, N0)
both = lambda a: L(a.replace('?', 'l')) + L(a.replace('?', 'r'))
for sex in ('male', 'female'):
    B = V + sum(L(f'macrodetails/{r}-{sex}-young') for r in ('african', 'asian', 'caucasian')) / 3
    add('base:' + sex, pack(B).astype(np.float32))
    for mu in ('min', 'average', 'max'):
        for we in ('min', 'average', 'max'):
            target(f'{sex}:{mu[:3]}:{we[:3]}', L(f'macrodetails/universal-{sex}-young-{mu}muscle-{we}weight'))
# Local shape controls. Each one changes a whole segment smoothly, never a single ring.
PAIRS = {'neck': ['measure/measure-neck-circ-#'], 'shoulders': ['measure/measure-shoulder-dist-#'], 'torsoW': ['torso/torso-scale-horiz-#'], 'torsoD': ['torso/torso-scale-depth-#'],
         'vshape': ['torso/torso-vshape-#'], 'waist': ['measure/measure-waist-circ-#'], 'belly': ['stomach/stomach-pregnant-#'], 'hipW': ['hip/hip-scale-horiz-#'], 'hipD': ['hip/hip-scale-depth-#'],
         'butt': ['buttocks/buttocks-volume-#'], 'bust': ['measure/measure-bust-circ-#'], 'pecs': ['torso/torso-muscle-pectoral-#'],
         'thigh': ['armslegs/?-upperleg-scale-horiz-#', 'armslegs/?-upperleg-scale-depth-#'], 'thighFat': ['armslegs/?-upperleg-fat-#'], 'calf': ['armslegs/?-lowerleg-scale-horiz-#', 'armslegs/?-lowerleg-scale-depth-#'],
         'calfFat': ['armslegs/?-lowerleg-fat-#'], 'arm': ['armslegs/?-upperarm-scale-horiz-#', 'armslegs/?-upperarm-scale-vert-#'], 'armFat': ['armslegs/?-upperarm-fat-#'], 'forearm': ['armslegs/?-lowerarm-fat-#']}
for k, fs in PAIRS.items():
    for d in ('decr', 'incr'):
        target(f'{k}:{d}', sum(both(f.replace('#', d)) if '?' in f else L(f.replace('#', d)) for f in fs))

# ---------- textures ----------
# Muscle shapes come from the Écorché anatomy model (CC BY-SA 4.0), so everything baked from it carries that licence.
from scipy.ndimage import gaussian_filter, distance_transform_edt
from sculpt import Anatomy, Seg, transfer, fibres, group_of, nrm, smooth
import os
P = neutral(V, 'male'); TB = tris(F['body']); NN = normals(P, TB); used = np.unique(TB[:, :, 0])
idx, bar = raster(TB, VT, S); m, pos = interp(P, TB, idx, bar); nor = nrm(interp(NN, TB, idx, bar)[1])
tex = lambda a: interp(a[:, None] if a.ndim == 1 else a, TB, idx, bar)[1].squeeze()
PV = {k: sum(WM[:, names.index(k + s_)] for s_ in 'LR') for k in ('uarm', 'farm', 'hand', 'thigh', 'shin', 'foot', 'clav')}
W = {k: tex(v) for k, v in PV.items()}; W['head'] = tex(WM[:, names.index('head')]); W['neck'] = tex(WM[:, names.index('neck')])
near_i = distance_transform_edt(~m, return_distances=False, return_indices=True)
def fill(a, bg):          # bleed colours past UV borders so mip-maps have no seams
    I = np.full((S, S) + a.shape[1:], bg, float); I[m] = a; return I[near_i[0], near_i[1]]
soft = lambda a, bg, r: gaussian_filter(fill(a.astype(np.float32), bg).astype(np.float32), r)
save = lambda n, ch, q=90: Image.fromarray((np.dstack(ch).clip(0, 1) * 255 + .5).astype(np.uint8)).save(OUT + n, quality=q, subsampling=0)
sm = lambda a, lo, hi: np.clip((a - lo) / (hi - lo), 0, 1) ** 2 * (3 - 2 * np.clip((a - lo) / (hi - lo), 0, 1))
x, y, z = np.abs(pos[:, 0]), pos[:, 1], pos[:, 2]; flip = np.where(pos[:, :1] < 0, -1., 1.) * [1, 0, 0] + [0, 1, 1]; XP, XN = pos * flip, nor * flip

A = Anatomy(os.environ.get('ECORCHE', '/home/user/charleeh/ecorche/model/ecorche.glb'))
jt = lambda n: P[Gr['joint-l-' + n]].mean(0)
J_ = dict(sh=jt('shoulder'), el=jt('elbow'), wr=jt('hand'), hip=jt('upper-leg'), kn=jt('knee'), an=jt('ankle'), thumb=nrm(jt('finger-1-1') - jt('finger-5-1')))
vv = np.zeros(len(P), bool); vv[used] = 1
dep, mi, flesh, Q = transfer(A, XP, XN, W, P[vv], {k: v[vv] for k, v in PV.items()}, J_)
fib = fibres(A, Q, mi)
gname = np.array([group_of(q['name'], 'foot' in q['name'].lower()) if q['layer'] != 'skeleton' else 'none' for q in A.M] + ['none']); gid = np.array([G[g] for g in gname])[mi]
bony = np.array([q['layer'] == 'skeleton' for q in A.M] + [True])[mi]
bare_ = sm(W['hand'], .3, .7) + sm(W['foot'], .35, .75) + sm(W['head'], .35, .7); bare_ = bare_.clip(0, 1)     # hands, feet and head keep the figure's own surface
# depth relative to the surrounding surface = the muscle relief
UNIT = .1047; good = ~np.isnan(dep) & (np.abs(dep) < .034)
def tovert(a, w):
    s0 = np.zeros(len(P)); n0 = np.zeros(len(P)); T_ = TB[idx[m]][:, :, 0]; b = bar[m]
    for k in range(3): np.add.at(s0, T_[:, k], a * w * b[:, k]); np.add.at(n0, T_[:, k], w * b[:, k])
    return s0, n0
ed = np.unique(np.sort(np.vstack([TB[:, [0, 1], 0], TB[:, [1, 2], 0], TB[:, [2, 0], 0]]), 1), axis=0); el = np.linalg.norm(P[ed[:, 0]] - P[ed[:, 1]], axis=1)
def spread(s0, n0, radius):      # gaussian-like smoothing over the mesh, in figure units
    s0, n0 = s0.copy(), n0.copy(); it = 40; w = np.exp(-(el / (radius * .35)) ** 2) + 1e-3; deg = np.ones(len(P)); np.add.at(deg, ed[:, 0], w); np.add.at(deg, ed[:, 1], w)
    for _ in range(it):
        a, b = s0 / deg, n0 / deg; s1, n1 = a.copy(), b.copy()
        for i, j in ((0, 1), (1, 0)): np.add.at(s1, ed[:, i], w * a[ed[:, j]]); np.add.at(n1, ed[:, i], w * b[ed[:, j]])
        s0, n0 = s1, n1
    return s0 / np.maximum(n0, 1e-9)
h = -np.where(good, dep, 0) / UNIT; s0, n0 = tovert(h, good.astype(float)); base = spread(s0, n0, .55); h = np.where(good, h - tex(base), 0); h = np.where(h < 0, .10 * np.tanh(h / .10), .07 * np.tanh(h / .07))
h = np.clip(h, -.13, .10) * (1 - bare_)
fine = spread(*tovert(h, np.ones(len(h))), .16); fine -= spread(fine, np.ones(len(P)), .6)                    # vertex relief, for the outline of the body

# slopes of a height image, in each texel's own tangent frame
T3 = TB[idx[m]]; pa, pb, pc = (P[T3[:, k, 0]] for k in range(3)); ua, ub, uc = (VT[T3[:, k, 1]] for k in range(3)); d1, d2 = ub - ua, uc - ua; det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; det = np.where(np.abs(det) < 1e-12, 1e-12, det)
Pu = ((pb - pa) * d2[:, 1:] - (pc - pa) * d1[:, 1:]) / det[:, None]; Pv = ((pc - pa) * d1[:, :1] - (pb - pa) * d2[:, :1]) / det[:, None]
Tn = nrm(Pu - nor * (Pu * nor).sum(1)[:, None]); Bn = np.cross(nor, Tn)
a11, a12, a21, a22 = (Pu * Tn).sum(1), (Pu * Bn).sum(1), (Pv * Tn).sum(1), (Pv * Bn).sum(1); dt = a11 * a22 - a12 * a21; dt = np.where(np.abs(dt) < 1e-6, 1e-6, dt)
def slopes(I):
    gy, gx = np.gradient(I); hu, hv = gx[m] * S, -gy[m] * S; return (hu * a22 - hv * a12) / dt, (hv * a11 - hu * a21) / dt
enc = lambda I, k: [fill(np.clip(.5 - .5 * q / k, 0, 1), .5) for q in slopes(I)]

# Ambient occlusion: how much open sky each vertex sees, from depth maps in many directions.
def occlusion(P, T, dirs=72, R=360):
    tr_ = T[:, :, 0]; used = np.unique(tr_); N = normals(P, T); vis = np.zeros(len(P)); tot = np.zeros(len(P))
    cen = P[used].mean(0); rad = np.linalg.norm(P[used] - cen, axis=1).max() * 1.02
    # dense surface points stand in for triangles
    rng = np.random.RandomState(1); ar = np.linalg.norm(np.cross(P[tr_[:, 1]] - P[tr_[:, 0]], P[tr_[:, 2]] - P[tr_[:, 0]]), axis=1); k = rng.choice(len(tr_), 700000, p=ar / ar.sum()); r1, r2 = rng.rand(2, len(k)); f = r1 + r2 > 1; r1[f], r2[f] = 1 - r1[f], 1 - r2[f]
    Q = P[tr_[k, 0]] * (1 - r1 - r2)[:, None] + P[tr_[k, 1]] * r1[:, None] + P[tr_[k, 2]] * r2[:, None]
    for i in range(dirs):
        yy = 1 - 2 * (i + .5) / dirs; ph = i * 2.399963; r = (1 - yy * yy) ** .5; d = np.array([r * np.cos(ph), yy, r * np.sin(ph)])
        u = np.cross(d, [0, 1, .01]); u /= np.linalg.norm(u); v = np.cross(d, u)
        pix = lambda A: tuple(((A - cen) @ q / rad * .5 * R + R / 2).astype(int).clip(0, R - 1) for q in (u, v))
        Zb = np.full((R, R), -1e9); a_, b_ = pix(Q); np.maximum.at(Zb, (a_, b_), Q @ d)
        c = np.maximum(N[used] @ d, 0) * (1.15 + .35 * yy); a_, b_ = pix(P[used] + N[used] * .06); ok = (P[used] + N[used] * .06) @ d > Zb[a_, b_] - .16
        vis[used] += c * ok; tot[used] += c
    return vis / np.maximum(tot, 1e-6)
ao = occlusion(P, TB)
for _ in range(2):       # smooth over neighbours
    acc = np.zeros(len(P)); cnt = np.zeros(len(P))
    for i_ in range(3):
        for j_ in range(3): np.add.at(acc, TB[:, i_, 0], ao[TB[:, j_, 0]]); np.add.at(cnt, TB[:, i_, 0], 1)
    ao = acc / np.maximum(cnt, 1)
aot = np.interp(tex(ao), [.05, .85], [0, 1])

# ---- without skin: muscle colour, slopes and cavities
Hm = soft(h, 0, 1.3); cav = (Hm - gaussian_filter(Hm, 14))
lit = flesh.max(1); flat = gaussian_filter(fill(np.where(mi < 0, .5, lit), .5), 26)[m]; flesh = flesh * (np.clip(lit / flat, .5, 1.5) ** .6 * .62 / np.maximum(lit, .08))[:, None]     # even out the model's own shading, keep its detail
ii = cKDTree(pos[mi >= 0]).query(pos[mi < 0], workers=-1)[1]; flesh[mi < 0] = flesh[mi >= 0][ii] * .7
redness = (flesh[:, 0] - flesh[:, 1]).clip(0, 1); fl_ = np.where(bony[:, None], [.62, .55, .44], flesh)
fl_ = fl_ * (1 + (fib[:, None] - .5) * np.where(bony, 0, .55)[:, None])
grey = np.array([.47, .455, .44]); fl_ = fl_ * (1 - bare_[:, None]) + grey * bare_[:, None]
save('flesh.jpg', [soft(fl_[:, k], .2, .8) for k in range(3)], 88)
Hf = soft(h, 0, 1.3) + soft((fib - .5) * .0065 * (1 - bare_) * ~bony * (.35 + redness.clip(0, .65)), 0, .7)
save('mnorm.jpg', enc(Hf, 1.3) + [np.clip(.72 + cav * 9, 0, 1)], 90)

# ---- with skin: the same relief seen through skin and fat, plus veins, folds and creases
uS, fS = Seg(J_['sh'], J_['el'], np.array([0, 0, 1.])), Seg(J_['el'], J_['wr'], -(J_['el'] - J_['sh']), J_['thumb']); tS, sS = Seg(J_['hip'], J_['kn'], np.array([0, 0, 1.])), Seg(J_['kn'], J_['an'], np.array([0, 0, 1.]))
vein = np.zeros(len(pos))
def trace(seg, w, path, width, amp, seed):      # path: (t, degrees) pairs along a limb
    global vein; L = seg.local(XP); t = L[:, 2]; r = np.hypot(L[:, 0], L[:, 1]); a = np.degrees(np.arctan2(L[:, 0], L[:, 1])); p = np.array(path, float)
    c = np.interp(t, p[:, 0], p[:, 1]) + 11 * (noise1(t * 9, seed) - .5) + 5 * (noise1(t * 26, seed + 9) - .5); d_ = np.abs((a - c + 180) % 360 - 180) * np.pi / 180 * r
    fade = sm(t, p[0, 0], p[0, 0] + .08) * (1 - sm(t, p[-1, 0] - .08, p[-1, 0])); vein = np.maximum(vein, amp * fade * np.exp(-(d_ / width) ** 2) * sm(w, .3, .7))
Uw, Fw, Tw, Sw = W['uarm'], W['farm'] + .3 * W['hand'], W['thigh'], W['shin']
trace(uS, Uw, [(.15, 62), (.6, 48), (1.05, 40)], .034, .9, 11); trace(uS, Uw, [(.6, -72), (1.05, -58)], .03, .55, 12)
trace(fS, Fw, [(-.05, 42), (.35, 58), (1.05, 96)], .034, 1, 13); trace(fS, Fw, [(-.05, -40), (.4, -62), (1.05, -88)], .03, .8, 14); trace(fS, Fw, [(.08, -34), (.3, 8), (.75, 12), (1.02, 4)], .026, .8, 15); trace(fS, Fw, [(.25, 50), (.5, 20), (.7, 14)], .022, .6, 16); trace(fS, Fw, [(.4, 120), (.7, 150), (1.05, 165)], .026, .6, 17)
trace(tS, Tw, [(.55, -62), (1.05, -80)], .034, .45, 18); trace(sS, Sw, [(-.02, -78), (.5, -58), (1.0, -42)], .034, .7, 19); trace(sS, Sw, [(.2, -100), (.5, -84), (.75, -56)], .026, .5, 20); trace(sS, Sw, [(.35, 60), (.7, 40), (1.0, 20)], .024, .4, 21)
# thickness of the fat under the skin: 1 hides muscle, 0 shows it early
fat = np.full(len(pos), .72); belly = sm(y, .6, 1.4) * (1 - sm(y, 3.4, 4.3)); fat += .28 * belly
arm_ = Uw + W['farm'] + W['hand']; fat = np.where(arm_ > .02, fat * (1 - arm_.clip(0, 1)) + (.38 * Uw + .12 * W['farm'] + .08 * W['hand']), fat); leg_ = Tw + Sw + W['foot']; fat = fat * (1 - leg_.clip(0, 1)) + (.58 * Tw + .20 * Sw + .1 * W['foot'])
fat = np.where(W['clav'] > 0, fat * (1 - .6 * W['clav']), fat); fat = np.where((y > 5.6) & (W['head'] < .5) & (arm_ < .5), np.minimum(fat, .35), fat); fat += .2 * np.exp(-(((x - .8) / .7) ** 2 + ((y - .3) / 1.2) ** 2)) * (z < 0)
hs = np.where(bony, h * .5, h); under = soft(hs, 0, 5.5) * .85 + soft(hs, 0, 2.4) * .15
navel = np.exp(-((x / .055) ** 2 + ((y - 2.36) / .075) ** 2)) * (z > .8)
sk = under + soft(vein * .021, 0, 1.2) - soft(navel * .05, 0, 1.5)
# creases on elbows, knees and wrists
def crease(c, r, d, n): q = (XP - np.array(c)); f = np.exp(-(q ** 2).sum(1) / r ** 2); return f * (np.sin((q @ nrm(np.array(d, float))) * n + 2 * noise1(XP[:, 0] * 3 + XP[:, 2] * 4, 5)) * .5)
elb = J_['el'] - fS.basis(np.zeros(1))[1][0] * .45; sk += soft(crease(elb, .3, J_['wr'] - J_['el'], 55) * .006 + crease(J_['kn'] + [0, .05, .6], .5, (0, 1, 0), 42) * .006 + crease(J_['wr'] + fS.basis(np.ones(1))[1][0] * .2, .22, J_['wr'] - J_['el'], 60) * .006, 0, .8)
save('snorm.jpg', enc(sk, .75) + [soft(fat.clip(0, 1), .7, 10)], 91)

# Skin colour: R tone (.5 = the person's own), G warm below .5 and lip or areola above, B body hair
touched = lambda *ns: tex(sum(np.linalg.norm(L(n), axis=1) / np.linalg.norm(L(n), axis=1).max() for n in ns)).clip(0, 1)
mouth = (y - 7.305 - .02 * np.cos(x * 16)); lipw = np.clip(1 - (x / .27) ** 2, 0, 1) ** .55
lips = sm(1 - np.abs(mouth) / (.125 * lipw + 1e-6), 0, .35) * (z > 1.3) * (W['head'] > .5) * (x < .27)
nip = np.hypot(np.hypot(x - .99, y - 4.43), (z - 1.4) * .6) + .02 * (noise1(np.arctan2(y - 4.43, x - .99) * 3, 8) - .5); areola = (sm(-nip, -.155, -.115) * .75 + sm(-nip, -.055, -.03) * .25) * (z > .8)
ears = touched('ears/l-ear-trans-up', 'ears/r-ear-trans-up')
near = lambda c, r: np.exp(-(((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) / r ** 2))
warm = .55 * sm(ears, .3, .7) + .6 * near((0, 7.62, 1.65), .22) + .4 * near((.45, 7.6, 1.2), .3) + .4 * near(J_['kn'] + [.05, .1, .6], .5) + .5 * near(elb, .38) + .4 * W['hand'] + .35 * W['foot'] + .25 * near((0, 5.6, 1.), .7) + .2 * near((1.9, 5.9, .2), .6)
def cloud3(f, seed):        # smooth blotches
    q = XP * [1, 1, 1] * f + pos[:, :1] * f * [3.1, 0, 0]; g = np.zeros(len(q)); i = np.floor(q).astype(int); fr = q - i; fr = fr * fr * (3 - 2 * fr)
    H = lambda a: (np.sin(a @ np.array([127.1, 311.7, 74.7]) + seed) * 43758.5453) % 1
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): g += H(i + [a, b, c]) * np.abs(1 - a - fr[:, 0]) * np.abs(1 - b - fr[:, 1]) * np.abs(1 - c - fr[:, 2])
    return g
tone = .5 + .10 * (cloud3(1.3, 1) - .5) + .10 * (cloud3(4.5, 2) - .5) + .09 * (cloud3(13, 3) - .5) + .07 * (cloud3(36, 4) - .5)
tone -= .10 * near(elb, .32) + .07 * near(J_['kn'] + [0, .05, .6], .42) + .10 * near(J_['sh'] + [-.05, -.75, .0], .45) + .06 * W['foot'] * (nor[:, 1] > .2) + .05 * W['hand']
fr1 = fS.basis(np.ones(1))[1][0]; palm = W['hand'] * sm(XN @ fr1, .1, .5); sole = W['foot'] * sm(-nor[:, 1], .5, .8); tone += .20 * palm + .20 * sole
tone -= .06 * vein * (1 - palm); tone += .05 * sm(XN @ fr1, .2, .8) * W['farm'] - .04 * sm(y, 5.2, 6.4) * (W['head'] < .5)
rng = np.random.RandomState(4); k = rng.choice(len(pos), 95); mole = np.zeros(len(pos)); tr_ = cKDTree(pos)
for q in k: i_ = tr_.query_ball_point(pos[q], .05); r_ = rng.uniform(.010, .026); mole[i_] = np.maximum(mole[i_], np.exp(-(np.linalg.norm(pos[i_] - pos[q], axis=1) / r_) ** 2) * rng.uniform(.3, 1))
tone -= .20 * mole * (W['head'] < .5); tone -= .10 * navel
# body hair: single strands drawn along the direction they grow
dens = .95 * np.exp(-(((x - .42) / .62) ** 2 + ((y - 4.75) / .62) ** 2)) * (z > .7) + .8 * np.exp(-(x / .16) ** 2) * (z > .8) * sm(y, 1.2, 1.7) * (1 - sm(y, 4.2, 4.6)) + .55 * W['farm'] * (1 - .75 * sm(XN @ fr1, -.1, .5)) + .6 * Sw + .38 * Tw * (y < .3) + .1 * Uw + .5 * near(J_['sh'] + [-.05, -.75, .0], .4)
dens *= (1 - bare_) * (1 - areola.clip(0, 1)); texel = np.abs(dt) / S ** 2; pr = dens * texel; n_h = 30000; pick_ = rng.choice(len(pos), n_h, p=pr / pr.sum())
from PIL import ImageDraw
hi = Image.new('L', (S * 2, S * 2)); dr = ImageDraw.Draw(hi); rc = np.argwhere(m)
grow = np.tile([0., -1, 0], (len(pick_), 1)); far = W['farm'][pick_] > .5; grow[far] = (nrm(J_['wr'] - J_['el']) * .7 + [.0, -.6, 0]) * np.where(pos[pick_][far][:, :1] < 0, [-1, 1, 1], [1, 1, 1]); ch = (y[pick_] > 4.1) & (W['uarm'][pick_] < .3); grow[ch, 0] = -np.sign(pos[pick_][ch, 0]) * .8
grow += rng.normal(0, .38, grow.shape); gt, gb = (grow * Tn[pick_]).sum(1), (grow * Bn[pick_]).sum(1); du = (gt * a22[pick_] - gb * a21[pick_]) / dt[pick_]; dv = (gb * a11[pick_] - gt * a12[pick_]) / dt[pick_]; ln = rng.uniform(.06, .17, len(pick_)) / np.maximum(np.hypot(gt, gb), .3)
for (r_, c_), a, b, l_, w_ in zip(rc[pick_], du * S * 2, dv * S * 2, ln, rng.randint(90, 230, len(pick_))):
    if abs(a * l_) + abs(b * l_) < 60: dr.line([(c_ * 2, r_ * 2), (c_ * 2 + a * l_, r_ * 2 - b * l_)], fill=int(w_), width=1)
bodyhair = np.asarray(hi.resize((S, S), Image.BOX)).astype(float) / 255 * 1.7
save('skin.jpg', [soft(tone, .5, .7), soft(np.where(np.maximum(lips, areola) > .02, .5 + .5 * np.maximum(lips, areola), .5 * warm.clip(0, 1)), 0, 1.6), bodyhair], 90)

# ---- which muscle a tap hits
g2 = np.where(bare_ > .5, 0, gid); hole = (g2 == 0) & (bare_ < .5) & (W['neck'] < .4)
dd_, ii_ = cKDTree(pos[g2 > 0]).query(pos[hole], workers=-1); g3 = g2.copy(); g3[hole] = np.where(dd_ < .3, g2[g2 > 0][ii_], 0)
low_c = (g3 == G['chest']) & (y < 4.05 - .12 * x); g3[low_c] = np.where(x[low_c] < .62, G['abs'], G['obliques']); g3[(g3 == G['back']) & (x < .62 - .1 * (y - 1.6)) & (y < 3.3) & (z < 0)] = G['lowerback']; g3[(g3 == G['lowerback']) & (y > 3.3)] = G['back']
votes = [gaussian_filter(fill((g3 == k_).astype(np.float32), 0).astype(np.float32), 15) for k_ in range(len(GROUPS))]      # smooth, tidy borders
votes[0] *= 1.35; I = np.argmax(votes, 0).astype(np.uint8); body_ = fill(((bare_ > .6) | ((W['neck'] > .5) & (g2 == 0))).astype(float), 0) > .5; I[body_] = 0
Image.fromarray(I).save(OUT + 'groups.png', optimize=True)
add('relief', np.round(np.clip(fine[keep] / .1, -1, 1) * 127).astype(np.int8))
low, band, top, tband = underwear(pos, W)
x, y, z = np.abs(pos[:, 0]), pos[:, 1], pos[:, 2]
hl = np.interp(z, [-1, 0, .18, .34, .5, .62, .72, .95, 1.6], [7.12, 7.22, 7.45, 7.7, 7.62, 7.7, 8.25, 8.56, 8.66]) + .02 * np.sin(x * 40)
notear = sm(-ears, -.93, -.7)
hair = (W['head'] > .4) * sm(y - hl, -.02, .12) * notear
by = 8.13 + .10 * np.sin((x - .12) * 4.2); bt = np.interp(x, [.1, .2, .45, .6], [.030, .055, .05, .015])
brow = sm(-np.abs(y - by) / bt, -1.3, -.2) * (x > .11) * (x < .6) * (z > .9)
hi_ = np.interp(z, [.35, .55, .8, 1.05, 1.25, 1.42, 1.6], [8.0, 8.0, 7.62, 7.36, 7.33, 7.49, 7.53]); lo_ = np.interp(z, [.2, .5, .9, 1.4], [7.25, 7.02, 6.86, 6.80])
beard = sm(hi_ - y, -.03, .10) * sm(y - lo_, -.04, .10) * sm(z, .42, .52) * notear * (1 - sm(lips, .1, .5)) * ((W['head'] > .15) | (y > 6.7)) * (W['uarm'] < .1) * sm(aot, .04, .14)
C = np.dstack([soft(low * 255., 0, 3), soft(top * 255., 0, 3), soft(aot * 255., 255, 2)])
Image.fromarray(C.clip(0, 255).astype(np.uint8)).resize((S // 2, S // 2), Image.BOX).save(OUT + 'layers.png', optimize=True)
C = np.dstack([soft(brow * 255., 0, 1.2), soft(beard * 255., 0, 5), soft(hair * 255., 0, 6)])
face = (W['head'] > .02) | (beard > 0); im = np.zeros((S, S), bool); im[m] = face; q = np.argwhere(im); y0_, x0_ = q.min(0); y1_, x1_ = q.max(0)
print('head uv box', x0_, y0_, x1_, y1_)
Image.fromarray(C.clip(0, 255).astype(np.uint8)).save(OUT + 'hair.png', optimize=True)
# triangles that carry hair and beard shells
tv = np.array(tri).reshape(-1, 3); mk = np.zeros((2, len(TB)))
for k, a in enumerate((hair, beard)): np.maximum.at(mk[k], idx[m], a)
nb = len(TB)
for k, n in enumerate(('scalp', 'beard')): add(n, tv[:nb][mk[k] > .03].ravel().astype(np.uint16)); print(n, (mk[k] > .03).sum())
open(OUT + 'body.bin', 'wb').write(blob)
meta['groups'] = GROUPS
yy_, zz_, xx_ = P[keep][:, 1], P[keep][:, 2], np.abs(P[keep][:, 0]); trunk_ = WM[keep][:, [names.index(n + s_) for n in ('uarm', 'farm', 'hand') for s_ in 'LR']].sum(1) < .3
wl = np.interp(zz_, [-1, 1], [1.72, 1.42]); meta['belt'] = np.nonzero(trunk_ & (np.abs(yy_ - wl) < .16) & (xx_ < 2.2))[0].tolist(); meta['under'] = np.nonzero(trunk_ & (np.abs(yy_ - 3.75) < .16))[0].tolist()
json.dump(meta, open(OUT + 'body.json', 'w'), separators=(',', ':'))
print('verts', NV, 'render', len(rv), 'bin', len(blob))
