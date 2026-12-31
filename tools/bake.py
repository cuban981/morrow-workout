"""Rasterise the body into UV space so regions can be painted from 3D positions."""
import numpy as np
from mh import *

def neutral(V, sex):
    n = len(V)
    d = sum(load_target(f'macrodetails/{r}-{sex}-young', n) for r in ('african', 'asian', 'caucasian')) / 3
    return V + d + load_target(f'macrodetails/universal-{sex}-young-averagemuscle-averageweight', n)

def tris(faces):
    out = []
    for f in faces:
        out.append((f[0], f[1], f[2]))
        if len(f) == 4: out.append((f[0], f[2], f[3]))
    return np.array(out)          # T,3,2 (vertex, uv)

def raster(T, VT, S):
    """returns per-texel tri index and barycentrics"""
    idx = np.full((S, S), -1, int); bar = np.zeros((S, S, 3), np.float32)
    uv = VT[T[:, :, 1]] * S
    for t in range(len(T)):
        a, b, c = uv[t]
        x0, y0 = np.floor(uv[t].min(0) - 1).astype(int); x1, y1 = np.ceil(uv[t].max(0) + 1).astype(int)
        x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, S), min(y1, S)
        if x1 <= x0 or y1 <= y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        den = (b[1]-c[1])*(a[0]-c[0]) + (c[0]-b[0])*(a[1]-c[1])
        if abs(den) < 1e-9: continue
        l0 = ((b[1]-c[1])*(X-c[0]) + (c[0]-b[0])*(Y-c[1])) / den
        l1 = ((c[1]-a[1])*(X-c[0]) + (a[0]-c[0])*(Y-c[1])) / den
        l2 = 1 - l0 - l1
        m = (l0 >= -1e-4) & (l1 >= -1e-4) & (l2 >= -1e-4)
        r = S - 1 - np.arange(y0, y1)            # image row 0 = v 1
        yy, xx = np.nonzero(m)
        idx[r[yy], x0 + xx] = t
        bar[r[yy], x0 + xx] = np.stack([l0[yy, xx], l1[yy, xx], l2[yy, xx]], -1)
    return idx, bar

def normals(P, T):
    a, b, c = P[T[:, 0, 0]], P[T[:, 1, 0]], P[T[:, 2, 0]]
    fn = np.cross(b - a, c - a); N = np.zeros_like(P)
    for k in range(3): np.add.at(N, T[:, k, 0], fn)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)

def interp(A, T, idx, bar):
    m = idx >= 0
    t = T[idx[m]][:, :, 0]
    return m, (A[t] * bar[m][:, :, None]).sum(1)

def splat(pos, nor, col, view, ppu, box):
    """orthographic preview from texel points; view: +1 front, -1 back; 'l' side"""
    if view == 'l': u, d, nz = -pos[:, 2], pos[:, 0], nor[:, 0]
    else: u, d, nz = pos[:, 0] * view, pos[:, 2] * view, nor[:, 2] * view
    W, H = int((box[1]-box[0])*ppu), int((box[3]-box[2])*ppu)
    x = ((u - box[0]) * ppu).astype(int); y = ((box[3] - pos[:, 1]) * ppu).astype(int)
    k = (x >= 0) & (x < W) & (y >= 0) & (y < H) & (nz > -.05)
    o = np.argsort(d[k]); img = np.full((H, W, 3), 25, np.uint8)
    sh = (.35 + .65 * np.clip(nz[k], 0, 1))[:, None]
    img[y[k][o], x[k][o]] = np.clip(col[k] * sh, 0, 255)[o]
    return img
