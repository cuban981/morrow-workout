"""Transfers the muscle surface of the Écorché anatomy model onto the figure.
Every point on the figure's skin is carried to the same place on the anatomy model (matching joints, then matching
girth level by level), and a ray finds the muscle underneath: which one, its colour, and how far in it sits."""
import numpy as np, trimesh
from scipy.ndimage import gaussian_filter1d
from ecorche import load
from bake import *

nrm = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True)
ARM = ('biceps brachii', 'triceps', 'brachialis', 'brachioradialis', 'carpi', 'digitorum superf', 'digitorum prof', 'pollicis', 'digiti minimi of left hand', 'extensor digitorum', 'extensor digiti', 'anconeus', 'supinator', 'pronator', 'palmaris', 'indicis', 'flexor retinaculum', 'interossei', 'lumbricals of left hand')
def group_of(n, foot):
    n = n.lower(); has = lambda *k: any(q in n for q in k)
    if foot or has('hand', 'pollicis', 'frontalis', 'orbicularis', 'zygom', 'labii', 'oris', 'nasalis', 'procerus', 'mentalis', 'risorius', 'temporalis', 'masseter'): return 'none'
    for g, k in dict(chest=('pectoralis',), shoulders=('deltoid',), traps=('trapezius', 'levator scap'), back=('latissimus', 'teres', 'infraspinatus', 'rhomboid', 'supraspinatus'), lowerback=('thoracolumbar', 'iliocostalis', 'longissimus', 'spinalis', 'multifidus', 'quadratus lumb'),
                     triceps=('triceps', 'anconeus'), biceps=('biceps brachii', 'brachialis', 'coracobrach'), abs=('rectus abdominis', 'linea alba'), obliques=('oblique', 'serratus anterior', 'transversus abd', 'intercostal'), glutes=('glute', 'tensor fasc'),
                     adductors=('adductor', 'gracilis', 'pectineus'), quads=('rectus femoris', 'vastus', 'sartorius', 'iliotibial'), hamstrings=('biceps femoris', 'semi',), calves=('gastroc', 'soleus', 'calcaneal', 'tibialis', 'fibularis', 'hallucis', 'plantaris', 'extensor digitorum longus', 'flexor digitorum longus'),
                     forearms=('brachioradialis', 'carpi', 'digitorum', 'digiti', 'palmaris', 'pronator', 'supinator', 'indicis')).items():
        if has(*k): return g
    return 'none'

class Anatomy:
    def __init__(self, path):
        M = [m for m in load(path) if m.get('side') != 'right']; self.M = M
        # The outer sheath of the external oblique covers the abs in white; the figure shows the abs under it instead.
        by = {m['name']: m for m in M}; B = lambda n: by[n]['V']
        hum, fem = B('Left humerus'), B('Left femur'); top = hum[hum[:, 1] > hum[:, 1].max() - .045]
        c = lambda V, lo, hi: V[(V[:, 1] >= V[:, 1].min() + lo) & (V[:, 1] <= V[:, 1].min() + hi)].mean(0)
        head = fem[(fem[:, 0] < fem[fem[:, 1] > fem[:, 1].max() - .05][:, 0].min() + .04) & (fem[:, 1] > fem[:, 1].max() - .07)]
        fore = np.vstack([B('Left radius'), B('Left ulna')])
        self.J = dict(sh=top.mean(0), el=c(hum, 0, .03), wr=c(fore, 0, .02), hip=head.mean(0), kn=c(fem, 0, .04), an=B('Left talus').mean(0))
        self.thumb = nrm(c(B('Left radius'), 0, .02) - c(B('Left ulna'), 0, .02))
        self.sets = {}
        for k in ('torso', 'arm', 'leg'):
            V, F, C, I = [], [], [], []; n = 0
            for i, m in enumerate(M):
                nm = m['name'].lower(); a = any(q in nm for q in ARM) or nm in ('left radius', 'left ulna', 'left humerus') or m['V'][:, 0].min() > .175
                leg = m['V'][:, 1].max() < .9 and not a or any(q in nm for q in ('femoris', 'sartorius', 'gracilis', 'vastus', 'iliotibial', 'femur'))
                if k == 'torso' and (a or (m['V'][:, 1].max() < .7)): continue
                if k == 'arm' and not (a or any(q in nm for q in ('deltoid', 'pectoralis major', 'latissimus', 'teres', 'infraspin', 'coracobr', 'trapezius'))): continue
                if k == 'leg' and (a or m['V'][:, 1].min() > 1.05): continue
                f = m['F']
                if any(q in nm for q in ('oblique', 'transversus')):      # its pale sheath covers the abs: cut it away so they show
                    c = m['C'][f].mean(1); p = m['V'][f].mean(1); f = f[~((c[:, 0] - c[:, 1] < .32) & (p[:, 2] > .03) & (p[:, 0] < .1))]
                V.append(m['V']); F.append(f + n); C.append(m['C']); I.append(np.full(len(f), i)); n += len(m['V'])
            V, F, C, I = np.vstack(V), np.vstack(F), np.vstack(C), np.concatenate(I)
            self.sets[k] = (trimesh.Trimesh(V, F, process=False), C, I)

    def cast(self, k, O, D, reach):
        """first hit of each ray: distance, muscle index, colour"""
        mesh, C, I = self.sets[k]; r = trimesh.ray.ray_pyembree.RayMeshIntersector(mesh)
        loc, ray, tri = r.intersects_location(O, D, multiple_hits=False)
        d = np.full(len(O), np.nan); mid = np.full(len(O), -1); col = np.zeros((len(O), 3)); t = np.linalg.norm(loc - O[ray], axis=1); ok = t < reach
        ray, tri, loc, t = ray[ok], tri[ok], loc[ok], t[ok]; d[ray] = t; mid[ray] = I[tri]
        b = trimesh.triangles.points_to_barycentric(mesh.triangles[tri], loc); b = np.nan_to_num(b).clip(0, 1); b /= b.sum(1, keepdims=True) + 1e-9
        col[ray] = (C[mesh.faces[tri]] * b[:, :, None]).sum(1); return d, mid, col

def frame(a, b, ref):
    u = nrm(b - a); f = nrm(ref - u * (ref @ u)); return np.stack([np.cross(f, u), f, u])   # side, front, along
def radii(P, n=40, pad=(0, 1), bins=24, ts=None):
    """outer radius by angle and level; P = (side, front, t)"""
    ang = np.arctan2(P[:, 0], P[:, 1]); r = np.hypot(P[:, 0], P[:, 1]); T = np.linspace(pad[0], pad[1], n); G = np.full((n, bins), np.nan)
    i = np.round((P[:, 2] - pad[0]) / (pad[1] - pad[0]) * (n - 1)).astype(int); j = np.floor((ang + np.pi) / (2 * np.pi) * bins).astype(int) % bins; ok = (i >= 0) & (i < n)
    G = np.full((n, bins), 0.); np.maximum.at(G, (i[ok], j[ok]), r[ok]); G[G == 0] = np.nan
    for a in range(n):          # fill gaps around, then along
        g = G[a]; k = ~np.isnan(g)
        if k.sum() > 3: x = np.arange(bins); G[a] = np.interp(x, np.concatenate([x[k] - bins, x[k], x[k] + bins]), np.tile(g[k], 3))
    for b in range(bins):
        g = G[:, b]; k = ~np.isnan(g)
        if k.any(): G[:, b] = np.interp(np.arange(n), np.nonzero(k)[0], g[k])
    G = gaussian_filter1d(gaussian_filter1d(G, 1.2, axis=1, mode='wrap'), 1.6, axis=0, mode='nearest'); return T, G
def look(TG, P):
    from scipy.ndimage import map_coordinates
    T, G = TG; n, bins = G.shape; ang = np.arctan2(P[:, 0], P[:, 1]); j = (ang + np.pi) / (2 * np.pi) * bins - .5; i = (P[:, 2] - T[0]) / (T[-1] - T[0]) * (n - 1)
    H = np.concatenate([G[:, -2:], G, G[:, :2]], 1); return map_coordinates(H, [i.clip(0, n - 1), j + 2], order=1, mode='nearest')

def rot2(E, a):              # turn a (side, front, along) frame about its length, per point
    c, s = np.cos(a)[:, None], np.sin(a)[:, None]; return c * E[0] + s * E[1], -s * E[0] + c * E[1]
smooth = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
class Seg:
    """one limb segment: turns points into (side, front, t) and back"""
    def __init__(s, a, b, ref, thumb=None):
        s.a, s.L, s.E = a, np.linalg.norm(b - a), frame(a, b, ref); s.tw = 0.
        if thumb is not None: u = s.E[2]; sd = nrm(thumb - u * (thumb @ u)); s.tw = np.arctan2(sd @ s.E[1], sd @ s.E[0])
    def basis(s, t): return rot2(s.E, s.tw * smooth(t))
    def local(s, P): q = P - s.a; t = q @ s.E[2] / s.L; S, Fr = s.basis(t); return np.stack([(q * S).sum(1), (q * Fr).sum(1), t], 1)
    def world(s, Q): S, Fr = s.basis(Q[:, 2]); return s.a + Q[:, :1] * S + Q[:, 1:2] * Fr + (Q[:, 2:] * s.L) * s.E[2]
    def turn(s, N, t, o): S, Fr = s.basis(t); S2, F2 = o.basis(t); return (N * S).sum(1)[:, None] * S2 + (N * Fr).sum(1)[:, None] * F2 + (N @ s.E[2])[:, None] * o.E[2]

def transfer(A, P0, N0_, Wt, vP, vW, J):
    """P0,N0_: points and normals on the figure (+x half). Wt/vW: part weights at points/vertices. J: joints of the figure."""
    z = np.array([0, 0, 1.]); e = A.J
    S = {'uarm': (Seg(J['sh'], J['el'], z), Seg(e['sh'], e['el'], z)), 'farm': (Seg(J['el'], J['wr'], -(J['el'] - J['sh']), J['thumb']), Seg(e['el'], e['wr'], z, A.thumb)),
         'thigh': (Seg(J['hip'], J['kn'], z), Seg(e['hip'], e['kn'], z)), 'shin': (Seg(J['kn'], J['an'], z), Seg(e['kn'], e['an'], z))}
    cloud = lambda *ks: np.vstack([m['V'] for m in A.M if m['layer'] != 'skeleton' and any(k in m['name'].lower() for k in ks)])
    EC = dict(uarm=cloud('biceps brachii', 'triceps', 'brachialis', 'deltoid', 'brachioradialis'), farm=cloud(*ARM), thigh=cloud('femoris', 'vastus', 'sartorius', 'gracilis', 'adductor', 'semi', 'iliotib', 'glute', 'tensor'), shin=cloud('gastroc', 'soleus', 'tibialis', 'fibularis', 'calcaneal', 'digitorum longus of', 'left extensor digitorum longus', 'hallucis longus', 'semi', 'sartorius'))
    span = dict(uarm=(-.1, 1.1), farm=(-.12, 1.02), thigh=(-.1, 1.05), shin=(-.05, 1.))
    Q = np.zeros_like(P0); D = np.zeros_like(P0); tot = np.zeros(len(P0)); half = vP[:, 0] > -.05
    def add(w, q, d):
        nonlocal tot; Q[:] += w[:, None] * q; D[:] += w[:, None] * d; tot += w
    for k, (m, a) in S.items():
        kin = {'uarm': ('uarm',), 'farm': ('farm', 'uarm', 'hand'), 'thigh': ('thigh',), 'shin': ('shin', 'thigh', 'foot')}[k]
        g1 = radii(m.local(vP[half & (sum(vW[j] for j in kin) > .5)]), pad=span[k]); g2 = radii(a.local(EC[k]), pad=span[k])
        w = Wt[k] + (Wt['hand'] if k == 'farm' else 0) + (Wt['foot'] if k == 'shin' else 0); i = np.nonzero(w > .001)[0]
        L = m.local(P0[i]); s = look(g2, L) / look(g1, L); L2 = L.copy(); L2[:, 0] *= s; L2[:, 1] *= s
        q = np.zeros_like(P0); d = np.zeros_like(P0); q[i] = a.world(L2); d[i] = m.turn(N0_[i], L[:, 2], a); add(w, q, d)
    # trunk: level by level around the spine
    ylo = lambda y: np.interp(y, [-.8, 1.0, 5.61, 5.91, 6.65, 6.9, 9.1], [.70, .89, 1.394, 1.415, 1.478, 1.505, 1.72])
    tr = np.vstack([m['V'] for m in A.M if not any(k in m['name'].lower() for k in ARM + ('humerus', 'radius', 'ulna', 'hand')) and m['V'][:, 0].min() < .15 and m['V'][:, 1].max() > .85]); tr = np.vstack([tr, tr * [-1, 1, 1]])
    armv = vW['uarm'] + vW['farm'] + vW['hand']; vt = vP[(armv < .45) & (vP[:, 1] > -1)]
    loc = lambda P, y0, y1, zc: np.stack([P[:, 0], P[:, 2] - zc, (P[:, 1] - y0) / (y1 - y0)], 1)
    g1 = radii(loc(np.column_stack([vt[:, 0], ylo(vt[:, 1]), vt[:, 2]]), .76, 1.52, .15), n=60, bins=36); g2 = radii(loc(tr, .76, 1.52, .01), n=60, bins=36)
    L = loc(np.column_stack([P0[:, 0], ylo(P0[:, 1]), P0[:, 2]]), .76, 1.52, .15); s = look(g2, L) / look(g1, L)
    w = (1 - tot).clip(0, 1); add(w, np.column_stack([L[:, 0] * s, ylo(P0[:, 1]), L[:, 1] * s + .01]), N0_)
    Q /= tot[:, None]; D = nrm(D)
    arm = Wt['uarm'] + Wt['farm'] + Wt['hand']; leg = Wt['thigh'] + Wt['shin'] + Wt['foot']
    out = [np.full(len(P0), np.nan), np.full(len(P0), -1), np.zeros((len(P0), 3))]
    for k, sel in (('arm', arm > .5), ('leg', (leg > .5) & (arm <= .5)), ('torso', (arm <= .5) & (leg <= .5))):
        i = np.nonzero(sel)[0]; r = A.cast(k, Q[i] + D[i] * .035, -D[i], .10 if k == 'torso' else .075)
        for o, v in zip(out, r): o[i] = v
    out[0] -= .035; return (*out, Q)

FAN = {'pectoralis major': (.185, 1.315, .012), 'deltoid': (.205, 1.27, -.005), 'latissimus': (.165, 1.33, -.005), 'trapezius': (.165, 1.415, -.03), 'gluteus maximus': (.125, .77, -.03), 'gluteus medius': (.135, .87, -.02), 'infraspinatus': (.185, 1.385, -.01), 'teres': (.18, 1.345, -.01), 'tensor': (.15, .82, .02)}
def fibres(A, H, mi, seed=7):
    """bundle pattern running along each muscle, 0..1, from hit points H (metres)"""
    rng = np.random.RandomState(seed); tab = rng.rand(8192); out = np.full(len(H), .5)
    def noise(x, k): x = x + k * 97.3; i = np.floor(x).astype(int); f = x - i; f = f * f * (3 - 2 * f); return tab[i % 8192] * (1 - f) + tab[(i + 1) % 8192] * f
    for i in np.unique(mi[mi >= 0]):
        m = A.M[i]; k = mi == i; p = H[k]; V = m['V']
        if m['layer'] == 'skeleton': continue
        c0 = V.mean(0); U = np.linalg.svd(V - c0, full_matrices=False)[2]; nm = m['name'].lower(); fan = next((q for n, q in FAN.items() if n in nm), None)
        if 'external oblique' in nm: s = (p[:, 1] - .75 * p[:, 0]) / .0022
        elif fan is not None:
            I = np.array(fan); n = U[2]; e1 = nrm((c0 - I) - n * ((c0 - I) @ n)); e2 = np.cross(n, e1); q = p - I; r = np.linalg.norm(c0 - I); s = np.arctan2(q @ e2, q @ e1) * r / .0021
        else:
            t = (V - c0) @ U[0]; b = np.linspace(t.min(), t.max(), 13); j = np.digitize(t, b).clip(1, 12) - 1; bc = (b[1:] + b[:-1]) / 2
            C = np.array([V[j == a].mean(0) if (j == a).any() else [np.nan] * 3 for a in range(12)]); ok = ~np.isnan(C[:, 0]); C = np.stack([np.interp(bc, bc[ok], C[ok, a]) for a in range(3)], 1); C = gaussian_filter1d(C, 1., axis=0, mode='nearest')
            tp = (p - c0) @ U[0]; q = p - np.stack([np.interp(tp, bc, C[:, a]) for a in range(3)], 1); r = np.sqrt(((V - c0) @ U[1]).std() * ((V - c0) @ U[2]).std()) * 1.8; s = np.arctan2(q @ U[1], q @ U[2]) * max(r, .006) / .0019
        out[k] = .5 * noise(s, i) + .3 * noise(s * 2.3, i + 40) + .2 * noise(s * .35, i + 80)
    return out
