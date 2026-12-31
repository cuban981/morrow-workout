"""Paint muscle bellies, fibre detail and underwear in UV space.
Coordinates: average male rest pose, x mirrored, front/back decided against the limb axis."""
import numpy as np
from scipy.spatial import cKDTree
from bake import *

GROUPS = ['none','chest','shoulders','traps','back','lowerback','biceps','triceps','forearms','abs','obliques','glutes','quads','adductors','hamstrings','calves']
G = {g: i for i, g in enumerate(GROUPS)}

def inpoly(x, y, poly):
    p = np.array(poly, float); r = np.zeros(len(x), bool); j = len(p) - 1
    for i in range(len(p)):
        a, b = p[i], p[j]
        c = (a[1] > y) != (b[1] > y)
        with np.errstate(divide='ignore', invalid='ignore'):
            r ^= c & (x < (b[0]-a[0]) * (y-a[1]) / (b[1]-a[1] + 1e-12) + a[0])
        j = i
    return r

def limb(p, A, B):
    A, B = np.array(A), np.array(B); u = (B - A) / np.linalg.norm(B - A)
    f = np.array([0, 0, 1.]) - u * u[2]; f /= np.linalg.norm(f); o = np.cross(f, u)
    if o[0] < 0: o = -o
    q = p - A; t = q @ u / np.linalg.norm(B - A)
    return t, np.degrees(np.arctan2(q @ o, q @ f)), np.hypot(q @ o, q @ f)

def noise1(s, seed):
    rng = np.random.RandomState(seed); tab = rng.rand(4096)
    i = np.floor(s).astype(int); f = s - i; f = f * f * (3 - 2 * f)
    return tab[i % 4096] * (1 - f) + tab[(i + 1) % 4096] * f

def paint(pos, W):
    """pos: texel rest positions, W: dict of part weights per texel. returns belly id, fibre coord"""
    x, y, z = np.abs(pos[:, 0]), pos[:, 1], pos[:, 2]; p = np.stack([x, y, z], 1)
    n = len(x); bid = np.zeros(n, int); s = y * 20; bellies = [(0, 'none')]
    def put(mask, group, sc=None, over=True):
        k = len(bellies); bellies.append((G[group], group))
        m = mask if over else mask & (bid == 0)
        bid[m] = k
        if sc is not None: s[m] = sc[m]
        return k
    fan = lambda cx, cy, k=1: np.degrees(np.arctan2(y - cy, x - cx)) * .55 * k
    arm = W['uarm'] + W['farm'] + W['hand']; leg = W['thigh'] + W['shin'] + W['foot']
    # --- torso ---
    zc = np.interp(y, [0, 1.5, 3, 4.5, 6], [0, .1, .15, .05, -.1])
    fr = z > zc; bk = ~fr; T = (arm < .5) & (W['head'] < .5)
    ing = .95 - .85 * np.clip((1.45 - x), 0, 1.6) + .55 * np.clip(x - 1.2, 0, 1)
    put(T & fr & (y > ing + .12) & (y < 4.5) & (x >= .5), 'obliques', (y + x * .9) * 7)
    put(T & bk & (y > 1.75) & (y < 4.6) & (x > .75), 'obliques', (y + x * .9) * 7)
    # serratus: finger-like slips above the obliques
    put(T & fr & (y > 3.35) & (y < 4.6) & (x > 1.02 - (y - 3.35) * .05), 'obliques', (y + x * .5) * 5)
    rows = [4.35, 3.62, 3.02, 2.42, .35]
    for a, b in zip(rows, rows[1:]):
        for side in (1, -1):
            w = np.interp(y, [.35, 1.4, 2.6, 4.3], [.28, .55, .64, .66])
            put(T & fr & (x < w) & (y < a + .1 * x) & (y >= b + .1 * x) & (pos[:, 0] * side > 0), 'abs', x * 24)
    put(T & fr & inpoly(x, y, [(.0,5.7),(.5,5.88),(1.0,5.98),(1.5,5.95),(1.9,5.6),(2.0,5.0),(1.72,4.62),(1.3,4.28),(.8,4.12),(.35,4.12),(.0,4.3)]) & (pos[:, 0] > 0), 'chest', fan(2.1, 5.25))
    put(T & fr & inpoly(x, y, [(.0,5.7),(.5,5.88),(1.0,5.98),(1.5,5.95),(1.9,5.6),(2.0,5.0),(1.72,4.62),(1.3,4.28),(.8,4.12),(.35,4.12),(.0,4.3)]) & (pos[:, 0] <= 0), 'chest', fan(2.1, 5.25))
    put(T & bk & inpoly(x, y, [(.0,3.9),(.5,4.6),(1.2,4.95),(2.2,5.05),(1.72,4.4),(1.5,3.6),(1.15,2.9),(.75,2.2),(.3,1.95),(0,1.9)]), 'back', fan(2.0, 5.3, .9))
    put(T & bk & inpoly(x, y, [(.45,4.55),(1.2,4.95),(2.1,5.05),(2.1,5.75),(1.2,5.72),(.8,5.3)]), 'back', (y - x * .35) * 9)
    put(T & bk & inpoly(x, y, [(-.1,3.75),(.42,3.4),(.55,2.6),(.62,1.9),(.3,1.55),(-.1,1.35)]), 'lowerback', x * 20)
    tr = [(-.1,7.05),(.5,6.95),(.75,6.5),(1.6,6.3),(1.95,6.1),(1.75,5.85),(1.1,5.55),(.62,4.9),(.3,4.1),(0,3.5),(-.1,3.5)]
    put(T & bk & inpoly(x, y, tr), 'traps', fan(2.0, 5.95, .9))
    put(T & fr & inpoly(x, y, [(.55,6.95),(.62,6.35),(.95,6.12),(1.5,6.08),(1.95,6.05),(1.95,6.4),(.9,6.8)]), 'traps', (y - x * .3) * 9)
    put(T & fr & (y > 6.0) & (y < 6.95) & (x < .62) & inpoly(x, y, [(.02,5.95),(.2,6.0),(.62,6.6),(.62,7.0),(.35,7.0)]), 'none', (x + y * .4) * 12)
    # --- legs ---
    lx = np.interp(y, [-7.47, -3.14, 1.0], [1.98, 1.51, 1.12]); lz = np.interp(y, [-7.47, -3.14, 1.0], [.1, .2, .0])
    ph = np.where(arm > .5, 1e3, np.degrees(np.arctan2(x - lx, z - lz)))
    y0 = y; y = np.where(arm > .5, 99., y)     # 0 front, 90 outer, 180 back, -90 inner
    th = (y < 1.3) & (y > -2.95)
    top = .95 - .85 * np.clip((1.45 - x), 0, 1.6)    # inguinal line
    front = th & (y < top + .55 * np.clip(x - 1.2, 0, 1)) & (ph > -75) & (ph < 105)
    knee = -2.72
    put(front & (ph > 28) & (y > knee + .1 + ((ph - 56) / 30) ** 2 * .22), 'quads', ph * .16 + y * 1.2)
    put(front & (ph <= 28) & (ph > -26) & (y > knee + .36 + ((ph - 2) / 28) ** 2 * .3), 'quads', ph * .16)
    tear = ((ph + 42) / 44) ** 2 + ((y + 2.05) / .86) ** 2 < 1
    put(th & tear, 'quads', ph * .16 - y * 1.5)
    add = th & (y < top) & (ph <= -26) & (ph > -125) & (bid == 0)
    put(add & (y > -1.9), 'adductors', ph * .15 - y * 1.0)
    ham = th & (y < .1) & (y > -2.85) & (bid == 0)
    put(ham & (((ph > 105) & (ph < 183)) | (ph < -178)), 'hamstrings', ph * .16)
    put(ham & (ph < -82), 'hamstrings', ph * .16)
    glu = bk & T & (y > -.12) & (y < np.interp(x, [0, .3, 1.0, 1.7], [1.45, 1.75, 2.0, 1.75])) 
    put(glu, 'glutes', (y + x * .75) * 7)
    put((y > -.0) & (y < 1.75) & (x > 1.2) & fr & (ph > 40) & (bid == 0), 'glutes', (y * .3 + x) * 9)
    # calves
    c = (y < -3.45) & (y > -7.0) & (leg > .3)
    mid = 172
    back = (np.abs(ph) > 78)
    low = np.interp(np.abs(np.abs(ph) - 180), [0, 100], [-5.35, -5.0])
    put(c & (y > -6.75), 'none', ph * .15)
    put(c & (y > -6.55 + .9 * np.clip((112 - np.abs(ph)) / 50, 0, 1) ** 2) & (np.abs(ph) > 60), 'calves', ph * .15)
    put(c & back & (y > low) & ((ph > 0) & (ph < mid)), 'calves', ph * .17)
    put(c & back & (y > low - .2) & ((ph < 0) | (ph >= mid)), 'calves', ph * .17)
    put(c & (ph > 8 + 9 * np.clip(-4.6 - y, 0, 2)) & (ph <= 60) & (y > -6.45 + ((ph - 46) / 34) ** 2 * 1.3) & (y < -3.52 - ((ph - 36) / 28) ** 2 * .25), 'calves', ph * .16)
    y = y0
    # --- arms ---
    A, E, H = (1.86,5.61,.18), (3.52,3.71,.16), (4.87,2.42,2.08)
    t, a, r = limb(p, A, E); U = (W['uarm'] > .5) & (W['farm'] < .5)
    put(U & (t < .93) & (a > -78) & (a < 42), 'biceps', a * .17)
    put(U & (t < .97) & (t > .42) & (a >= 42) & (a < 72), 'biceps', a * .17)
    put(U & (t < .88) & ((a >= 72) & (a < 158)), 'triceps', a * .17)
    put(U & (t < .84) & ((a >= 158) | (a < -78)), 'triceps', a * .17)
    dmax = .62 * np.clip(np.cos(np.radians((a - 85) / 1.28)), 0, 1)
    sh = ((W['uarm'] > .5) & (t < dmax)) | ((W['uarm'] <= .5) & T & (((x > 1.72 - .3*np.clip(y-5.5,0,1)) & (y > 5.12 + .9 * np.clip(2.05 - x, 0, 1)) & (y < 6.4))))
    sh &= x > 1.35
    trp = bk & inpoly(x, y, tr)
    sh &= ~trp
    for lo, hi in ((-200, 45), (45, 125), (125, 400)):
        put(sh & (a > lo) & (a <= hi), 'shoulders', a * .13 * (1 + 0 * t))
    t2, b, r2 = limb(p, E, H); Fm = (W['farm'] >= .5) & (W['hand'] < .5)
    ft = .74 - .16 * (.5 + .5 * np.cos(np.radians(b * 3))); put(Fm & (t2 < ft) & (t2 > .0), 'forearms', b * .17)
    put(Fm & (t2 < .72 - ((b - 55) / 45) ** 2 * .16) & (t2 > -.05) & (b > 10) & (b < 100), 'forearms', b * .17)
    put(Fm & (t2 < ft - .05) & (t2 > .02) & ((b < -110) | (b > 170)), 'forearms', b * .17)
    return bid, s, bellies, dict(ph=ph, top=top)

def underwear(pos, W):
    x, y, z = np.abs(pos[:, 0]), pos[:, 1], pos[:, 2]
    leg = W['thigh'] + W['shin'] + W['foot']; arm = W['uarm'] + W['farm'] + W['hand']
    hem = -.75 + .3 * (x - 1.1)
    wb = np.interp(z, [-1, 1], [1.72, 1.42])
    low = (y < wb + .5) & (y > hem) & (arm < .5)      # the waistline itself is cut in the shader, so it stays straight on every body
    band = low & False
    # sports top
    neckline = np.interp(x, [0, .55, .8, 1.15, 1.3], [4.95, 5.15, 6.5, 6.5, 5.3]); neckline = np.where(z < 0, np.interp(x, [0, .5, .8, 1.15, 1.35], [5.3, 5.5, 6.5, 6.5, 5.3]), neckline)
    arm_o = np.interp(y, [4.6, 5.0, 5.5, 6.5], [9, 1.62, 1.25, 1.15])
    top = (y > 3.35) & (y < neckline) & (x < arm_o) & (arm < .5)
    tband = top & False
    return low, band, top, tband
