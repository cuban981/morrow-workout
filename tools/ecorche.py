"""Loads the Écorché anatomy model (CC BY-SA 4.0, github.com/Charleeh/ecorche) as named numpy meshes, in metres."""
import json, struct
import numpy as np
def load(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n]); B = b[28 + n:]
    T = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; C = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    def acc(i):
        a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; t = np.dtype(T[a['componentType']]); c = C[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', t.itemsize * c)
        r = np.lib.stride_tricks.as_strided(np.frombuffer(B, t, count=(st // t.itemsize) * (a['count'] - 1) + c, offset=o), (a['count'], c), (st, t.itemsize)).astype(np.float64)
        if a.get('normalized'): r /= np.iinfo(t).max
        return r
    out = []
    def walk(i, M):
        d = J['nodes'][i]; m = np.eye(4)
        if 'matrix' in d: m = np.array(d['matrix']).reshape(4, 4).T
        else:
            m[:3, :3] = np.diag(d.get('scale', [1, 1, 1])); x, y, z, w = d.get('rotation', [0, 0, 0, 1])
            R = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]]); m[:3, :3] = R @ m[:3, :3]; m[:3, 3] = d.get('translation', [0, 0, 0])
        M = M @ m
        if 'mesh' in d:
            for p in J['meshes'][d['mesh']]['primitives']:
                V = acc(p['attributes']['POSITION']); c = acc(p['attributes']['COLOR_0'])[:, :3] if 'COLOR_0' in p['attributes'] else np.ones((len(V), 3))
                out.append(dict(d.get('extras', {}), node=d.get('name'), V=V @ M[:3, :3].T + M[:3, 3], F=acc(p['indices']).astype(int).reshape(-1, 3), C=c))
        for k in d.get('children', []): walk(k, M)
    for r in J['scenes'][J.get('scene', 0)]['nodes']: walk(r, np.eye(4))
    return out
