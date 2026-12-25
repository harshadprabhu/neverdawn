"""What isn't in MakeHuman's wardrobe, made to measure on each head and chest: caps' linings, beanies, headbands, top hats, sunglasses,
chains, headphones, wristbands, a scarf. Each piece: points, triangles, uv, weights, and a flat colour with its own shine."""
import numpy as np, math
from mathutils import Vector
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
ease = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
class Gear:
    def __init__(s, bones, S, N, W, F, headtris, tree, mid, AT, SA_of):
        s.b, s.S, s.N, s.W, s.F, s.tris, s.tree, s.at = bones, S, N, W, F, headtris, tree, SA_of; s.parts = []; from mathutils.bvhtree import BVHTree; s.head = BVHTree.FromPolygons([Vector(x) for x in S], [tuple(map(int, f)) for f in F[headtris]])
        s.eye = (mid['Left'] + mid['Right']) / 2; s.eyes = mid; H = S[F[headtris]].reshape(-1, 3); s.top = H[:, 1].max(); up = H[H[:, 1] > s.eye[1] + .02]; s.back, s.front = up[:, 2].min(), up[:, 2].max(); s.half = np.abs(up[(np.abs(up[:, 1] - s.eye[1] - .05) < .03)][:, 0]).max(); s.cz = (s.back + s.front) / 2
    def put(s, P, F, colour, rough=.6, metal=0, on='Head', kind='cloth', W=None, UV=None, folds=None):
        if W is None: W = np.zeros((len(P), len(s.b))); W[:, s.b.index(on)] = 1
        s.parts.append(dict(P=np.asarray(P, float), F=np.asarray(F, int), W=W, colour=colour, rough=rough, metal=metal, kind=kind, UV=UV))
    def grid(s, P, loop=False, flip=False):
        r, c = P.shape[:2]; F = []
        for i in range(r - 1):
            for j in range(c if loop else c - 1):
                a, b, d, e = i * c + j, i * c + (j + 1) % c, (i + 1) * c + j, (i + 1) * c + (j + 1) % c; F += [(a, b, e), (a, e, d)] if not flip else [(a, e, b), (a, d, e)]
        return P.reshape(-1, 3), np.array(F)
    def tube(s, path, r, colour, sides=6, closed=False, twist=0, W=None, **k):
        path = np.asarray(path, float); t = unit(np.gradient(path, axis=0) if not closed else np.roll(path, -1, 0) - np.roll(path, 1, 0)); ref = np.array([0, 1.0, 0]) if abs(t[:, 1]).mean() < .8 else np.array([0, 0, 1.0]); n1 = unit(np.cross(t, ref)); n2 = np.cross(t, n1); r = np.broadcast_to(r, len(path))
        a = np.arange(sides) / sides * 2 * math.pi; ang = a[None] + twist * np.arange(len(path))[:, None]; P = path[:, None] + r[:, None, None] * (np.cos(ang)[..., None] * n1[:, None] + np.sin(ang)[..., None] * n2[:, None])
        if closed: P = np.concatenate([P, P[:1]])
        q, F = s.grid(P, loop=True, flip=True); s.put(q, F, colour, W=None if W is None else np.repeat(W if not closed else np.concatenate([W, W[:1]]), sides, 0), **k)
    def shell(s, inside, gap, colour, rough=.9, smooth=6, on=None, edge=(), **k):
        """cloth over the head: its own shape a little bigger, the ears smoothed away"""
        T = s.F[s.tris]; c = s.S[T].mean(1); T = T[inside(c)]; u, inv = np.unique(T, return_inverse=True); T = inv.reshape(-1, 3); P, N = s.S[u].copy(), s.N[u].copy()
        nb = [set() for _ in u]; [nb[a].update((b, d)) or nb[b].update((a, d)) or nb[d].update((a, b)) for a, b, d in T]
        ed = np.array([len(x) for x in nb]); cnt = {}
        for a, b, d in T:
            for e in ((a, b), (b, d), (d, a)): e = tuple(sorted(e)); cnt[e] = cnt.get(e, 0) + 1
        rim = np.zeros(len(u), bool); [rim.__setitem__(list(e), True) for e, n in cnt.items() if n == 1]
        if on is not None: e_ = np.array([on(p) for p in P])[:, None]; gap = gap * e_
        P += N * gap
        for _ in range(smooth):
            P = np.stack([P[i] if rim[i] and _ > 1 else P[list(x)].mean(0) for i, x in enumerate(nb)])
            if _ % 2: 
                for i in range(len(P)):
                    a, n, _i, d = s.head.find_nearest(Vector(P[i])); o = (P[i] - np.array(a)) @ np.array(n)
                    g_ = float(np.ravel(gap)[i]) if np.size(gap) > 1 else gap
                    if o < g_: P[i] += np.array(n) * (g_ - o)
        # a straight hem
        if edge:
            y_ = np.stack([e(P[:, 2]) for e in edge], 1); j_ = np.abs(y_ - P[:, 1:2]).argmin(1); P[rim, 1] = y_[np.arange(len(P)), j_][rim]
        # the hem turns in to the skin
        out = unit(P - np.array([0, s.eye[1] + .04, s.cz])); s.put(P + out * gap * .6, T, colour, rough, **k)
    def line(s, rise, tilt=.25): return lambda c: c[:, 1] > s.eye[1] + rise - tilt * (c[:, 2] - s.cz) * -1 * .5
    def beanie(s, colour): s.shell(lambda c: c[:, 1] > s.eye[1] + .030 + .22 * (c[:, 2] - s.cz), .0085, colour, 1.0, edge=[lambda z: s.eye[1] + .030 + .22 * (z - s.cz)])
    def band(s, colour, wide=.045, knot=False, rise=.040, gap=.004):
        s.shell(lambda c: (lambda y: (y > 0) & (y < wide))(c[:, 1] - s.eye[1] - rise - .30 * (c[:, 2] - s.cz)), gap, colour, .95, smooth=3, edge=[lambda z: s.eye[1] + rise + .30 * (z - s.cz), lambda z: s.eye[1] + rise + wide + .30 * (z - s.cz)], on=lambda p: 1 - .62 * float(ease(p[1] - s.eye[1] - rise - .30 * (p[2] - s.cz), wide * .45, wide)))
        if knot: z = s.back - .006; y = s.eye[1] + rise + wide / 2 + .3 * (s.back - s.cz); [s.tube([[0, y, z], [d * .012, y - .02, z - .016], [d * .022, y - .07, z - .012]], [.009, .008, .004], colour, rough=.95) for d in (-1, 1)]; 
    def tophat(s, colour, trim):
        y0 = s.eye[1] + .062; a = np.linspace(0, 2 * math.pi, 33)[:-1]; rx, rz = s.half + .008, (s.front - s.back) / 2 + .010
        ring = lambda k, y, w=0: np.stack([np.cos(a) * (rx * k + w), y + .012 * np.cos(2 * a) * (w > .02) + 0 * a - .18 * np.sin(a) * (rz * k + w) * -.35, s.cz + np.sin(a) * (rz * k + w)], 1)
        P = np.stack([ring(1, y0, .052), ring(1, y0 + .004, .052), ring(1, y0 + .003, .004), ring(1.0, y0 + .03), ring(1.03, y0 + .10), ring(1.10, y0 + .155), ring(1.08, y0 + .160), ring(.02, y0 + .160)]); q, F = s.grid(P, True, True); s.put(q, F, colour, .85)
        P = np.stack([ring(1.0, y0 + .006, .0035), ring(1.005, y0 + .030, .0035)]); q, F = s.grid(P, True, True); s.put(q, F, trim, .35, .8, kind='plain')
    def glasses(s, kind='aviator', colour='#0c0c0e', frame='#9a9ca2', clear=False):
        w, h, sq = {'aviator': (.0275, .0215, 2.4), 'round': (.0215, .0205, 2.0), 'square': (.027, .019, 4.0)}[kind]; a = np.linspace(0, 2 * math.pi, 29)[:-1]
        nose = max(p[2] for p in s.S[s.F[s.tris]].reshape(-1, 3) if abs(p[0]) < .012 and abs(p[1] - s.eye[1]) < .012)
        for d in (-1, 1):
            c = np.array([d * (.0335 if kind != 'round' else .032), s.eye[1] - .003, max(s.eye[2] + .024, nose - .004)]); e = lambda t: np.sign(t) * np.abs(t) ** (2 / sq)
            x, y = w * e(np.cos(a)), h * e(np.sin(a)); 
            if kind == 'aviator': y = y - .004 * (y < 0) * (x * d < .02); x = x * (1 + .10 * np.sin(a))
            rim = np.stack([c[0] + x, c[1] + y, c[2] - .20 * np.abs(c[0] + x) ** 1.4 * .9], 1); s.tube(rim, .0011 if kind != 'square' else .0021, frame, 5, True, rough=.25, metal=.9 if kind != 'square' else 0, kind='plain')
            if not clear: P = np.concatenate([rim * 0 + rim, [rim.mean(0) + [0, 0, .003]]]); n = len(rim); s.put(P, [(i, (i + 1) % n, n) for i in range(n)], colour, .06, .0, kind='plain')
            o = rim[np.argmax(rim[:, 0] * d)]; ear = np.array([d * (s.half + .004), s.eye[1] + .004, s.cz + .006]); s.tube([o, o + [d * .004, .001, -.012], (o + ear) / 2 + [d * .003, 0, 0], ear, ear + [-d * .002, -.02, -.016]], .0014, frame, 5, rough=.3, metal=.8 if kind != 'square' else 0, kind='plain')
        b = np.array([0, s.eye[1] + .005, max(s.eye[2] + .024, nose - .003)]); s.tube([b + [-.012, 0, -.001], b + [0, .002, .003], b + [.012, 0, -.001]], .0013, frame, 5, rough=.3, metal=.8, kind='plain')
    def loop(s, drop, wide, above, gap, n=64):
        """a loop round the neck, laid on whatever they wear"""
        nk = s.at['Neck']; a = np.linspace(0, 2 * math.pi, n + 1)[:-1]; f = (1 + np.cos(a)) / 2; x = np.sin(a) * wide * (.55 + .45 * np.sin(np.pi * np.clip(f, 0, 1)) ** .6); y = nk[1] + above - (drop + above) * f ** 1.25; z = nk[2] - .055 + .16 * f; P = np.stack([x, y, z], 1); out = []
        for p, k in zip(P, f):
            o = np.array([0, p[1], nk[2] - .01]); d = unit(p - o); hit = s.tree.ray_cast(Vector(o + d * .4), Vector(-d), .42); q = np.array(hit[0]) if hit[0] is not None else p; out.append(q + d * gap)
        P = np.array(out)
        for _ in range(3): P = .5 * P + .25 * (np.roll(P, 1, 0) + np.roll(P, -1, 0))
        return P
    def chest(s, n): W = np.zeros((n, len(s.b))); W[:, s.b.index('Spine2')] = 1; return W
    def chain(s, colour='#d9a93c', drop=.22, size=.0032, hang='disc', hangSize=.022, above=.035, wide=.070):
        P = s.loop(drop, wide, above, size + .0015, 90); s.tube(P, size * (1 + .28 * np.cos(np.arange(len(P)) * math.pi)), colour, 6, True, twist=.55, W=s.chest(len(P)), rough=.24, metal=1, kind='plain')
        i = np.argmin(P[:, 1]); c = P[i] + [0, -hangSize * 1.05, .004]; r = hangSize
        def slab(xy, t=.0028):
            xy = np.array(xy, float); n = len(xy); A = np.stack([c[0] + xy[:, 0], c[1] + xy[:, 1], np.full(n, c[2] + t)], 1); B = A - [0, 0, 2 * t]; m = np.array([[c[0], c[1], c[2] + t * 1.5]]); Q = np.concatenate([A, B, m]); s.put(Q, [(i, (i + 1) % n, 2 * n) for i in range(n)] + [f for i in range(n) for f in ((i, n + i, n + (i + 1) % n), (i, n + (i + 1) % n, (i + 1) % n))], colour, .22, 1, W=s.chest(len(Q)), kind='plain')
        if hang == 'disc': a = np.linspace(0, 2 * math.pi, 25)[:-1]; slab(np.stack([np.cos(a), np.sin(a)], 1) * r)
        elif hang == 'tag': slab([(-.5 * r, r), (-.5 * r, -r), (.5 * r, -r), (.5 * r, r)])
        elif hang == 'cross': t = r * .24; slab([(t, r), (-t, r), (-t, .45 * r), (-.72 * r, .45 * r), (-.72 * r, .45 * r - 2 * t), (-t, .45 * r - 2 * t), (-t, -1.3 * r), (t, -1.3 * r), (t, .45 * r - 2 * t), (.72 * r, .45 * r - 2 * t), (.72 * r, .45 * r), (t, .45 * r)])
    def scarf(s, colour):
        P = s.loop(.05, .075, .045, .012, 48); s.tube(P, .013 + .003 * np.sin(np.arange(48) * 1.7), colour, 9, True, twist=.2, W=s.chest(48), rough=.95); i = np.argmin(P[:, 1]); [s.tube([P[i], P[i] + [d * .012, -.03, .008], P[i] + [d * .026, -.085, .004]], [.012, .013, .017], colour, 7, W=s.chest(3), rough=.95) for d in (-1, 1)]
    def headphones(s, colour, on='ears'):
        a = np.linspace(-1.42, 1.42, 25)
        if on == 'neck':
            nk = s.at['Neck']; P = s.loop(.02, .085, .03, .016, 48); s.tube(P[8:-7], .008, colour, 7, W=s.chest(33), rough=.5); C = [P[8], P[-8]]; W = s.chest; 
        else: P = np.stack([np.sin(a) * (s.half + .022), s.eye[1] - .012 + np.cos(a) * (s.top - s.eye[1] + .034), np.full(25, s.cz - .002)], 1); s.tube(P, .0085, colour, 7, rough=.5); C = [P[0], P[-1]]; W = lambda n: None
        for d, c in zip((-1, 1), C):
            r = np.array([.0, .030, .036, .036, .030]); x = np.array([.016, .016, .012, -.004, -.010]); t = np.linspace(0, 2 * math.pi, 21)[:-1]; Q = np.stack([np.stack([np.full(20, c[0] + (d if on != 'neck' else 1) * (xx if on != 'neck' else 0) - 0), c[1] + rr * np.cos(t) * (1.1 if on != 'neck' else .5), c[2] + rr * np.sin(t)] if on != 'neck' else [c[0] + rr * np.cos(t), c[1] + np.full(20, xx * .9), c[2] + rr * np.sin(t)], 1) for rr, xx in zip(r, x)]); q, F = s.grid(Q, True, d > 0); s.put(q, F, colour, .45, W=W(len(q)))
    def cuff(s, side, colour, at=.80, wide=.05, thick=.004, rough=.95, metal=0, kind='cloth'):
        A, B = s.at[side + 'ForeArm'], s.at[side + 'Hand']; ax = unit(B - A); n1 = unit(np.cross(ax, [0, 0, 1.0])); n2 = np.cross(ax, n1); L = np.linalg.norm(B - A); t = np.linspace(0, 2 * math.pi, 21)[:-1]; R = []
        for k, g in ((-.5, .0005), (-.48, thick), (.48, thick), (.5, .0005)):
            c = A + ax * (L * at + wide * k); row = []
            for q in t:
                d = np.cos(q) * n1 + np.sin(q) * n2; h = s.tree.ray_cast(Vector(c + d * .09), Vector(-d), .09); row.append((np.array(h[0]) if h[0] is not None else c + d * .03) + d * g)
            R.append(row)
        q, F = s.grid(np.array(R), True); W = np.zeros((len(q), len(s.b))); W[:, s.b.index(side + 'ForeArm')] = 1; s.put(q, F, colour, rough, metal, W=W, kind=kind)
    def bucket(s, colour):
        t = np.linspace(0, 2 * math.pi, 41)[:-1]; y0, y1 = s.eye[1] - .135, s.top + .045; r = s.half + .062; ring = lambda k, y: np.stack([np.cos(t) * r * k, np.full(40, y), s.cz + .008 + np.sin(t) * r * k], 1); q, F = s.grid(np.stack([ring(.9, y0), ring(1, y0 + .006), ring(1, y1 - .008), ring(.95, y1), ring(.02, y1 + .001)]), True, True); s.put(q, F, colour, .5, kind='plain')
        def on(x, y): a = x / r; return np.array([math.sin(a) * (r + .0015), y, s.cz + .008 + math.cos(a) * (r + .0015)])
        for d in (-1, 1):
            for e in (-1, 1): s.tube([on(d * .048 + k * .018, s.eye[1] + .012 + e * k * .018) for k in np.linspace(-1, 1, 7)], .0042, '#0b0b0d', 6, rough=.5, kind='plain')
        s.tube([on(k * .055, s.eye[1] - .055 + .022 * k * k) for k in np.linspace(-1, 1, 17)], .0040, '#0b0b0d', 6, rough=.5, kind='plain')
    def earrings(s, colour):
        E = s.S[s.F[s.tris]].reshape(-1, 3)
        for d in (-1, 1):
            e = E[(E[:, 0] * d > s.half - .004) & (E[:, 1] < s.eye[1] - .02) & (E[:, 1] > s.eye[1] - .06)]
            if len(e): c = e[np.argmin(e[:, 1])]; t = np.linspace(0, 2 * math.pi, 17)[:-1]; s.tube(np.stack([np.full(16, c[0]), c[1] - .004 + .0075 * np.cos(t), c[2] + .0075 * np.sin(t)], 1), .0012, colour, 5, True, rough=.2, metal=1, kind='plain')
