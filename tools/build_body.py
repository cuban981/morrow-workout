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
for k in ('neck-circ', 'bust-circ', 'underbust-circ', 'waist-circ', 'hips-circ', 'upperarm-circ', 'thigh-circ', 'calf-circ', 'shoulder-dist'):
    for d in ('decr', 'incr'): target(f'{k}:{d}', L(f'measure/measure-{k}-{d}'))
target('dorsi:incr', L('torso/torso-muscle-dorsi-incr')); target('pectoral:incr', L('torso/torso-muscle-pectoral-incr'))
target('delts:incr', both('armslegs/?-upperarm-shoulder-muscle-incr')); target('arms:incr', both('armslegs/?-upperarm-muscle-incr'))
target('forearms:incr', both('armslegs/?-lowerarm-muscle-incr')); target('quads:incr', both('armslegs/?-upperleg-muscle-incr'))
target('calves:incr', both('armslegs/?-lowerleg-muscle-incr')); target('glutes:incr', L('buttocks/buttocks-volume-incr'))
target('belly:incr', L('stomach/stomach-pregnant-incr') * .5); target('stomach:tone', L('stomach/stomach-tone-incr'))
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
Image.fromarray((fill(dome, .6) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3.2)).save(OUT + 'relief.jpg', quality=86)
Image.fromarray((fill(fib, .5) * 255).astype(np.uint8)).resize((S, S)).save(OUT + 'fibre.jpg', quality=78)
grp = np.array([b[0] for b in bellies])[bid]
Image.fromarray(fill(grp.astype(float), 0).astype(np.uint8)).save(OUT + 'groups.png', optimize=True)
low, band, top, tband = underwear(pos, W)
x, y, z = np.abs(pos[:, 0]), pos[:, 1], pos[:, 2]
hl = np.interp(z, [-1, 0, .45, .7, .95, 1.6], [7.2, 7.4, 7.9, 8.2, 8.62, 8.72]) + .02 * np.sin(x * 40)
hair = (W['head'] > .4) & (y > hl) & ~((x > .68) & (y < 8.15))
brow = (np.abs(y - (8.13 + .10 * np.sin((x - .12) * 4.2))) < .035) & (x > .15) & (x < .56) & (z > 1.0)
C = np.stack([np.where(low, 255, 0), np.where(top, 255, 0), np.where(hair | band | tband, 255, np.where(brow, 190, 0))], 1)
Image.fromarray(fill(C, 0).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.2)).save(OUT + 'layers.png', optimize=True)
meta['groups'] = GROUPS
json.dump(meta, open(OUT + 'body.json', 'w'), separators=(',', ':'))
print('bellies', len(bellies), 'verts', NV, 'render', len(rv), 'bin', len(blob))
