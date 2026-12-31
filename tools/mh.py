"""Shared loaders for the MakeHuman CC0 body assets."""
import os, json
import numpy as np

DATA = os.environ.get('MAKEHUMAN_DATA', '/home/user/makehumancommunity/makehuman/makehuman/data') + '/'

def load_obj():
    V, VT, groups, faces = [], [], {}, {}
    g = None
    for line in open(DATA + '3dobjs/base.obj'):
        p = line.split()
        if not p: continue
        if p[0] == 'v': V.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': VT.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': g = p[1]
        elif p[0] == 'f':
            f = [tuple(int(x) - 1 for x in q.split('/')[:2]) for q in p[1:]]
            faces.setdefault(g, []).append(f)
            groups.setdefault(g, set()).update(a for a, _ in f)
    return np.array(V), np.array(VT), {k: sorted(v) for k, v in groups.items()}, faces

def load_target(name, n):
    d = np.zeros((n, 3))
    for line in open(DATA + 'targets/' + name + '.target'):
        if line.startswith('#') or not line.strip(): continue
        i, x, y, z = line.split()
        d[int(i)] = float(x), float(y), float(z)
    return d

def weights():
    return json.load(open(DATA + 'rigs/default_weights.mhw'))['weights']
