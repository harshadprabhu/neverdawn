"""
Carries the 53 scanned expressions of the ICT Face Model (USC, MIT licence: https://github.com/USC-ICT/ICT-FaceKit)
over to one of our own heads, whose shape stays as it is.
  blender-python expressions.py FaceXModel_DIR HEAD.json OUT.npz      (HEAD.json: dump-head.mjs; needs bpy, numpy)
The names are the usual ones of face capture (ARKit's 52, some split left/right), so a head from elsewhere that has them
can be used in the same place.
"""
import json, os, sys
import bpy  # noqa: F401 (mathutils comes with it)
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ICT, head, out = sys.argv[1:4]


def verts(name):
    cache = os.path.join(os.path.dirname(os.path.abspath(out)), 'ict-' + name + '.npy')
    if not os.path.exists(cache):
        with open(os.path.join(ICT, name + '.obj')) as f:
            np.save(cache, np.array([l.split()[1:4] for l in f if l.startswith('v ')], dtype=np.float32))
    return np.load(cache).astype(float)


info = json.load(open(os.path.join(ICT, 'vertex_indices.json')))
N = verts('generic_neutral_mesh')
SHAPES = sorted(f[:-4] for f in os.listdir(ICT) if f.endswith('.obj') and not f.startswith(('identity', 'generic')))
D = {s: verts(s) - N for s in SHAPES}
tris = []
for l in open(os.path.join(ICT, 'generic_neutral_mesh.obj')):
    if l.startswith('f '):
        q = [int(x.split('/')[0]) - 1 for x in l.split()[1:]]
        if max(q) < 11248:
            tris += [(q[0], q[k], q[k + 1]) for k in range(1, len(q) - 1)]
tris = np.array(tris)

d = json.load(open(head))
P, U, F = np.array(d['P']), np.array(d['U']), np.array(d['I']).reshape(-1, 3)
weight = lambda *names: np.array([sum(b.get(n, 0) for n in names) for b in d['B']])
inner = (U[:, 0] < 0.205) & (U[:, 1] > 0.597)
eyeball = weight('Face_LEye', 'Face_REye') > 0.5
skin = ~inner & ~eyeball

# ---- the same points on both faces. Ours by their place on the skin map, which all our heads share (their left side;
# the right is its mirror image)
MARKS = {62: (.5, .403), 66: (.5, .404), 51: (.5, .389), 57: (.5, .422), 33: (.5, .363), 30: (.5, .340), 27: (.5, .283), 8: (.5, .466)}
SIDE = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'face-marks.json')))
PAIR = {54: 48, 53: 49, 52: 50, 63: 61, 65: 67, 55: 59, 56: 58, 42: 39, 43: 38, 44: 37, 45: 36, 46: 41, 47: 40, 22: 21, 24: 19, 26: 17, 35: 31, 16: 0, 14: 2, 12: 4, 10: 6}
for k, uv in SIDE.items():
    MARKS[int(k)] = tuple(uv)
    MARKS[PAIR[int(k)]] = (1 - uv[0], uv[1])
lm = info['idx_to_landmark_verts']
own = np.where(skin)[0]
a_ids, b_ids = [], []
for k, uv in MARKS.items():
    gap = np.hypot(*(U[own] - uv).T)
    # (lips and lids: several points can share a place, so the one with the right bone wins)
    a_ids.append(lm[k]); b_ids.append(own[np.argmin(gap)])
A, B = N[a_ids], P[b_ids]
L = np.linalg.lstsq(np.c_[A, np.ones(len(A))], B, rcond=None)[0]  # the plain stretch and shift between them
flat = lambda x: np.c_[x, np.ones(len(x))] @ L
turn = L[:3]  # for directions


def bend(ctrl, move, x, soft):
    """a smooth pull that brings ctrl to where it should be and takes everything between along"""
    k = lambda a, b: np.linalg.norm(a[:, None] - b[None], axis=2)
    n = len(ctrl)
    K = k(ctrl, ctrl) - np.eye(n) * soft  # (minus: this kernel is negative by nature, plus would make it wild)
    Q = np.c_[ctrl, np.ones(n)]
    M = np.block([[K, Q], [Q.T, np.zeros((4, 4))]])
    c = np.linalg.solve(M, np.r_[move, np.zeros((4, 3))])
    return np.concatenate([k(x[i:i + 2000], ctrl) @ c[:n] + np.c_[x[i:i + 2000], np.ones(len(x[i:i + 2000]))] @ c[n:] for i in range(0, len(x), 2000)])


face = np.arange(11248)
W = flat(N[face])
W = W + bend(flat(A), B - flat(A), W, 4e-3)
ours = BVHTree.FromPolygons([tuple(p) for p in P], [tuple(int(i) for i in t) for t in F if skin[t].all()])
outer = tris[(tris < 9409).all(1)]


def normals(x):
    n = np.zeros_like(x)
    c = np.cross(x[outer[:, 1]] - x[outer[:, 0]], x[outer[:, 2]] - x[outer[:, 0]])
    for k in range(3):
        np.add.at(n, outer[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


# (spread evenly, and only where the two surfaces look the same way: a loose fit folds the skin over itself)
used, rng = np.unique(outer), np.random.default_rng(1)
for step, (gap, soft) in enumerate(((0.009, 0.06), (0.007, 0.04), (0.005, 0.03), (0.005, 0.02))):
    nrm, pick, taken = normals(W), [], np.full(len(W), False)
    for i in rng.permutation(used):
        if not taken[i]:
            pick.append(i)
            taken |= np.linalg.norm(W - W[i], axis=1) < gap
    c, m = [], []
    for i in pick:
        at, n, _, dist = ours.find_nearest(Vector(W[i]), 0.02)
        if at is not None and np.dot(np.array(n), nrm[i]) > 0.6:
            c.append(W[i])
            m.append(np.array(at) - W[i])
    c, m = np.r_[np.array(c), W[a_ids]], np.r_[np.array(m), B - W[a_ids]]
    W = W + bend(c, m, W, soft)
folded = (np.einsum('ij,ij->i', np.cross(W[outer[:, 1]] - W[outer[:, 0]], W[outer[:, 2]] - W[outer[:, 0]]),
                    np.cross(flat(N[face])[outer[:, 1]] - flat(N[face])[outer[:, 0]], flat(N[face])[outer[:, 2]] - flat(N[face])[outer[:, 0]])) < 0).mean()

# ---- which side of the mouth and of the eyes a point belongs to, on both faces
low = np.linalg.norm(D['jawOpen'][face], axis=1)
open_y = low / low.max()
region = np.zeros(len(face), int)
mouth = np.linalg.norm((N[face] - N[lm[62]]) * [0.55, 1, 0.6], axis=1) < 1.9
region[mouth] = np.where(open_y[mouth] > 0.33, 2, 1)
for lid, e in (('L', 42), ('R', 36)):
    blink = D[f'eyeBlink_{lid}'][face]
    c = N[[lm[i] for i in range(e, e + 6)]].mean(0)
    by = np.linalg.norm((N[face] - c) * [0.8, 1, 0.5], axis=1) < 1.7
    line = np.interp(N[face][:, 0], *zip(*sorted(((N[lm[e]][0], N[lm[e]][1]), (N[lm[e + 3]][0], N[lm[e + 3]][1])))))
    region[by] = np.where((N[face][by, 1] > line[by]) | (blink[by, 1] < -0.08), 3, 4)
mine = np.zeros(len(P), int)
up, down = weight('Face_MUpperLip', 'Face_LUpperlip', 'Face_RUpperlip'), weight('Face_MBottomLip', 'Face_LMouthBottom', 'Face_RMouthBottom', 'Jaw')
m0 = P[b_ids[a_ids.index(lm[62])]]
by = np.linalg.norm((P - m0) * [0.55, 1, 0.6], axis=1) < 0.021
mine[by & skin] = np.where(up[by & skin] + 0.35 * weight('Head')[by & skin] >= down[by & skin], 1, 2)
corners = {k: P[b_ids[a_ids.index(lm[k])]] for k in (36, 39, 42, 45)}
for s, (p, q) in {1: (corners[42], corners[45]), -1: (corners[39], corners[36])}.items():
    by = (np.linalg.norm((P - (p + q) / 2) * [0.8, 1, 0.5], axis=1) < 0.02) & skin
    line = p[1] + (P[:, 0] - p[0]) * (q[1] - p[1]) / (q[0] - p[0])
    mine[by] = np.where(P[by, 1] > line[by], 3, 4)

trees = {}
for r in range(5):
    ok = (region[tris] == r).any(1) if r else np.ones(len(tris), bool)
    if r:
        other = {1: 2, 2: 1, 3: 4, 4: 3}[r]
        ok &= ~(region[tris] == other).any(1)
    t = tris[ok]
    trees[r] = (BVHTree.FromPolygons([tuple(p) for p in W], [tuple(int(i) for i in x) for x in t]), t)


def bary(p, t):
    a, b, c = W[t]
    v0, v1, v2 = b - a, c - a, p - a
    g = np.array([[v0 @ v0, v0 @ v1], [v0 @ v1, v1 @ v1]])
    x, y = np.linalg.lstsq(g, [v2 @ v0, v2 @ v1], rcond=None)[0]
    k = np.clip([1 - x - y, x, y], 0, 1)
    return k / k.sum()


R = {s: np.zeros_like(P) for s in SHAPES}
off = []
for i in np.where(skin)[0]:
    tree, t = trees[mine[i]]
    p, _, k, dist = tree.find_nearest(Vector(P[i]))
    if mine[i] and dist > 0.012:
        tree, t = trees[0]
        p, _, k, dist = tree.find_nearest(Vector(P[i]))
    off.append(dist)
    b = bary(np.array(p), t[k])
    # fading out below the jaw and at the back of the head, where the two meshes have little to do with one another
    keep = np.clip(1.6 - dist / 0.012, 0, 1)
    for s in SHAPES:
        R[s][i] = (b @ D[s][t[k]]) @ turn * keep

# ---- inside the mouth: the lower teeth, gums and tongue go with the jaw as one piece
teeth = np.arange(17039, 21451)
for s in ('jawOpen', 'jawLeft', 'jawRight', 'jawForward'):
    moving = teeth[np.linalg.norm(D[s][teeth], axis=1) > 0.3 * np.linalg.norm(D[s][teeth], axis=1).max()]
    a, b = flat(N[moving]), flat(N[moving] + D[s][moving])
    u, _, v = np.linalg.svd((a - a.mean(0)).T @ (b - b.mean(0)))
    rot = (v.T @ np.diag([1, 1, np.sign(np.linalg.det(v.T @ u.T))]) @ u.T).T
    w = np.clip(weight('Jaw', 'Face_MTongue') + 0.9 * weight('Face_MBottomLip', 'Face_LMouthBottom', 'Face_RMouthBottom'), 0, 1)
    R[s][inner] = (((P - a.mean(0)) @ rot + b.mean(0) - P) * w[:, None])[inner]

# ---- a shut eye is shut on every head: the upper lid goes exactly as far as this one's opening is high
lids = {}
for side, top, bottom in (('L', (43, 44), (47, 46)), ('R', (37, 38), (41, 40))):
    s = f'eyeBlink_{side}'
    vt, vb = [b_ids[a_ids.index(lm[k])] for k in top], [b_ids[a_ids.index(lm[k])] for k in bottom]
    gap = (P[vt][:, 1] - P[vb][:, 1]).mean()
    now = (R[s][vb][:, 1] - R[s][vt][:, 1]).mean()
    lids[side] = round(gap / now, 2)
    R[s] *= np.clip(gap / now, 0.6, 1.9)

# points that share a place move together
key = {}
for i, p in enumerate(np.round(P, 5)):
    key.setdefault((tuple(p), bool(inner[i])), []).append(i)
for v in key.values():
    if len(v) > 1:
        for s in SHAPES:
            R[s][v] = R[s][v].mean(0)
np.savez_compressed(out, names=np.array(SHAPES), shapes=np.stack([R[s] for s in SHAPES]).astype(np.float32))
off = np.array(off) * 1000
print(os.path.basename(out), 'marks off', (np.linalg.norm(W[a_ids] - B, axis=1) * 1000).max().round(2), 'mm; folded', round(folded * 100, 1), '%; fit', np.median(off).round(2), 'mm, lids', lids,
      'jaw', (np.linalg.norm(R['jawOpen'], axis=1).max() * 1000).round(1), 'mm')
