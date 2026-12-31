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
open(OUT + 'body.bin', 'wb').write(blob)

# ---------- textures ----------
P = neutral(V, 'male'); TB = tris(F['body'])
idx, bar = raster(TB, VT, S); m, pos = interp(P, TB, idx, bar)
part = lambda *ks: interp(sum(WM[:, names.index(k + s_)] for k in ks for s_ in 'LR')[:, None], TB, idx, bar)[1][:, 0]
W = {k: part(k) for k in ('uarm', 'farm', 'hand', 'thigh', 'shin', 'foot')}
W['head'] = interp(WM[:, names.index('head')][:, None], TB, idx, bar)[1][:, 0]
bid, s, bellies, _ = paint(pos, W)
img = np.zeros((S, S), int) - 1; img[m] = bid
edge = np.zeros((S, S), bool)
for ax in (0, 1):
    a = np.roll(img, 1, ax); e = (a != img) & (a >= 0) & (img >= 0); edge |= e
E3 = np.zeros((S, S, 3)); E3[m] = pos
d, _ = cKDTree(E3[edge]).query(pos, workers=-1, distance_upper_bound=1.2); d = np.minimum(d, 1.2)
dome = np.where(bid > 0, 1 - np.exp(-(d / .12) ** 1.4), .62)
dome = np.where(bid > 0, .25 + .75 * dome, .62)
fib = .6 * noise1(s * 1.0 + bid * 37 + 200, 3) + .4 * noise1(s * 2.7 + bid * 11 + 90, 4)
fib = np.where(bid > 0, fib, .5)

def fill(a, bg):          # bleed colours past UV borders so mip-maps have no seams
    from scipy.ndimage import distance_transform_edt
    I = np.full((S, S) + a.shape[1:], bg, float); I[m] = a
    j = distance_transform_edt(~m, return_distances=False, return_indices=True)
    return I[j[0], j[1]]
from scipy.ndimage import gaussian_filter
soft = lambda a, bg, r: gaussian_filter(fill(a.astype(np.float32), bg).astype(np.float32), r)
x, y, z = np.abs(pos[:, 0]), pos[:, 1], pos[:, 2]

# Skin relief: only the grooves that really show through skin, wide and shallow, on the trunk, shoulders and thighs.
groups = np.array([b[0] for b in bellies])
seen = np.isin(groups[img.clip(0)], [G[g] for g in ('chest', 'abs', 'obliques', 'shoulders', 'back', 'traps', 'lowerback', 'biceps', 'triceps', 'quads', 'glutes', 'hamstrings', 'calves')]) & (img > 0)
both_ = np.zeros((S, S), bool)
for ax in (0, 1):
    a = np.roll(img, 1, ax); both_ |= (a != img) & (a > 0) & (img > 0) & seen & np.roll(seen, 1, ax)
ds, _ = cKDTree(E3[both_]).query(pos, workers=-1, distance_upper_bound=1.); ds = np.minimum(ds, 1.)
wide = np.where(W['thigh'] + W['shin'] + W['uarm'] + W['farm'] > .5, .20, .15)
groove = np.exp(-(ds / wide) ** 2) * np.interp(W['shin'] + W['farm'], [0, 1], [1, .35])
groove *= 1 - .75 * ((x > .72) & (y < 3.9) & (y > .5) & (z > 0) & (W['thigh'] < .5))      # flanks stay smooth
groove = np.maximum(groove, .9 * np.exp(-(x / .07) ** 2) * ((z > .8) & (y > 2.6) & (y < 5.6)))   # midline
skin_h = 1 - groove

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
aot = np.interp(interp(ao[:, None], TB, idx, bar)[1][:, 0], [.05, .85], [0, 1])
relief = np.dstack([soft(dome, .6, 3.2), soft(skin_h, 1, 6), soft(aot, 1, 2)])
Image.fromarray((relief.clip(0, 1) * 255).astype(np.uint8)).save(OUT + 'relief.jpg', quality=88, subsampling=0)

# Colour marks: deeper (lips, areolae), warmer (knuckles, knees, elbows, ears, nose, cheeks)
def touched(*ns):
    t = sum(np.linalg.norm(L(n), axis=1) / np.linalg.norm(L(n), axis=1).max() for n in ns); return interp(t[:, None], TB, idx, bar)[1][:, 0].clip(0, 1)
sm = lambda a, lo, hi: np.clip((a - lo) / (hi - lo), 0, 1) ** 2 * (3 - 2 * np.clip((a - lo) / (hi - lo), 0, 1))
mouth = (y - 7.305 - .02 * np.cos(x * 16)); lipw = np.clip(1 - (x / .27) ** 2, 0, 1) ** .55
lips = sm(1 - np.abs(mouth) / (.125 * lipw + 1e-6), 0, .35) * (z > 1.3) * (W['head'] > .5) * (x < .27)
nip = np.hypot(np.hypot(x - .99, y - 4.43), (z - 1.4) * .6); areola = sm(-nip, -.17, -.12) * .8 + sm(-nip, -.06, -.03) * .2
areola = areola * (z > .8)
ears = touched('ears/l-ear-trans-up', 'ears/r-ear-trans-up')
near = lambda c, r: np.exp(-(((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) / r ** 2))
warm = .55 * sm(ears, .3, .7) + .6 * near((0, 7.62, 1.65), .22) + .4 * near((.45, 7.6, 1.2), .3) + .5 * near((1.62, -2.95, .7), .6) + .55 * near((3.6, 3.75, -.35), .45) + .45 * W['hand'] * (z < 9) + .4 * W['foot']
marks = np.dstack([soft(fib, .5, .6), soft(np.maximum(lips, areola), 0, 2), soft(warm.clip(0, 1), 0, 10)])
Image.fromarray((marks.clip(0, 1) * 255).astype(np.uint8)).save(OUT + 'fibre.jpg', quality=82, subsampling=0)
grp = np.array([b[0] for b in bellies])[bid]
Image.fromarray(fill(grp.astype(float), 0).astype(np.uint8)).save(OUT + 'groups.png', optimize=True)
low, band, top, tband = underwear(pos, W)
x, y, z = np.abs(pos[:, 0]), pos[:, 1], pos[:, 2]
hl = np.interp(z, [-1, 0, .18, .34, .5, .62, .72, .95, 1.6], [7.12, 7.22, 7.45, 7.7, 7.62, 7.7, 8.25, 8.56, 8.66]) + .02 * np.sin(x * 40)
notear = sm(-ears, -.93, -.7)
hair = (W['head'] > .4) * sm(y - hl, -.02, .12) * notear
by = 8.13 + .10 * np.sin((x - .12) * 4.2); bt = np.interp(x, [.1, .2, .45, .6], [.030, .055, .05, .015])
brow = sm(-np.abs(y - by) / bt, -1.3, -.2) * (x > .11) * (x < .6) * (z > .9)
hi_ = np.interp(z, [.35, .55, .8, 1.05, 1.25, 1.42, 1.6], [8.0, 8.0, 7.62, 7.36, 7.33, 7.49, 7.53]); lo_ = np.interp(z, [.2, .5, .9, 1.4], [7.25, 7.02, 6.86, 6.80])
beard = sm(hi_ - y, -.03, .10) * sm(y - lo_, -.04, .10) * sm(z, .42, .52) * notear * (1 - sm(lips, .1, .5)) * ((W['head'] > .15) | (y > 6.7)) * (W['uarm'] < .1) * sm(aot, .04, .14)
C = np.dstack([soft(low * 255., 0, 3), soft(top * 255., 0, 3), soft(np.maximum(hair, band | tband) * 255., 0, 3)])
Image.fromarray(C.clip(0, 255).astype(np.uint8)).save(OUT + 'layers.png', optimize=True)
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
print('bellies', len(bellies), 'verts', NV, 'render', len(rv), 'bin', len(blob))
