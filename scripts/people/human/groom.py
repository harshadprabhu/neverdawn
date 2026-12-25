"""Hair, strand by strand. Every strand starts at a root on the scalp and is combed, falls, curls and lies on the head and
shoulders; each carries a strip of a picture of real-looking hairs. Where hair may grow (roots.npz) comes from a CC0 hair set."""
import numpy as np, os, math
from PIL import Image
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)); ROOTS = np.load(HERE + '/roots.npz')
hexrgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float) / 255
ease = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
_m = {}
def scalp(W, H):
    """the hairline, drawn on MakeHuman's layout (one half; the other is its mirror): forehead, temple, sideburn, round the ear, nape"""
    from PIL import ImageDraw; from skin import blur
    half = [(0, 0), (0, 320), (110, 320), (107, 292), (99, 268), (111, 252), (150, 244), (182, 240), (208, 233), (208, 221), (183, 221), (169, 213), (164, 200), (168, 186), (184, 175), (204, 165), (222, 150), (238, 120), (243, 80), (240, 40), (240, 0)]
    im = Image.new('L', (W, H)); d = ImageDraw.Draw(im)
    for p in (half, [(x, 640 - y) for x, y in half]): d.polygon([(x / 340 * W, y / 596 * H) for x, y in p], fill=255)
    a = np.asarray(im, float) / 255; k = W / 512; n = np.random.default_rng(6).normal(size=(H, W)); n = blur(n, 6 * k); n /= n.std()
    return np.clip(blur(a, 7 * k) * 1.25 - .12 + .05 * n * (a > 0), 0, 1)
def brow(W, H, thick=1.0):
    from skin import blur
    Y, X = np.mgrid[0:H, 0:W]; x, dy = (X + .5) / W * 340, np.abs((Y + .5) / H * 596 - 320); mid = np.interp(dy, [8, 20, 36, 50], [183.5, 182, 179.5, 184]); half = np.interp(dy, [7, 12, 26, 40, 51], [1.6, 3.0, 3.1, 2.1, .5]) * thick
    return blur(np.clip(1.4 - np.abs(x - mid) / np.maximum(half, .2), 0, 1) * ((dy > 9) & (dy < 51)), 1.6 * W / 512)
def masks(D, box, W, H):
    """where hair grows, as pictures over the head's part of MakeHuman's layout"""
    if (W, H) in _m: return _m[W, H]
    from skin import blur
    l, lo, r, hi = box
    def spread(names, s):
        a = np.zeros((H, W))
        for n in names:
            uv = ROOTS[n]; x = ((uv[:, 0] - l) / (r - l) * W).astype(int); y = ((1 - (uv[:, 1] - lo) / (hi - lo)) * H).astype(int); ok = (x >= 0) & (x < W) & (y >= 0) & (y < H); np.add.at(a, (y[ok], x[ok]), 1)
        a = blur(a, s); return np.clip(a / (np.percentile(a[a > a.max() * .05], 50) + 1e-9), 0, 1)
    V, U = np.mgrid[0:H, 0:W]; u, v = l + (U + .5) / W * (r - l), lo + (1 - (V + .5) / H) * (hi - lo)
    out = dict(scalp=scalp(W, H), beard=spread(['wild_thick_beard'], 8 * W / 512), moustache=spread(['wild_thick_moustache'], 6 * W / 512), brow=np.clip(spread(['wild_thick_eyebrow', 'wild_eyebrow'], 3.2 * W / 512) * 1.1, 0, 1), chin=ease(-np.abs(v - .484), -.062, -.030) * ease(u, .93, .945))
    _m[W, H] = out; return out
def fade_mask(h, W, H):
    """shaved or faded sides show through on the skin, too"""
    f = h.get('fade', 0)
    if not f: return np.ones((H, W))
    U = .628 + (np.mgrid[0:H, 0:W][1] + .5) / W * .372; return 1 - f * ease(U, .70, .77) * .75
def look(mask, uv):
    H, W = mask.shape; from skin import HEADBOX
    l, lo, r, hi = HEADBOX; x = ((uv[:, 0] - l) / (r - l) * W).astype(int); y = ((1 - (uv[:, 1] - lo) / (hi - lo)) * H).astype(int); ok = (x >= 0) & (x < W) & (y >= 0) & (y < H)
    out = np.zeros(len(uv)); out[ok] = mask[y[ok], x[ok]]; return out

# ---------------------------------------------------------------- the picture on the strips
LANES = 8
def strands(colour, tips=None, grey=0, w=1024, h=1024, seed=3, fine=1.0, kinky=0):
    """eight lanes of hairs, root at the top. Alpha: many hairs at the root, fewer and thinner at the tip"""
    rng = np.random.default_rng(seed); S = 2; W, H = w * S, h
    a, br, zz = np.zeros((H, W), np.float32), np.zeros((H, W), np.float32), np.zeros((H, W), np.float32)
    lw = W / LANES; y = np.arange(H)
    for lane in range(LANES):
        n = int([64, 54, 46, 40, 32, 24, 14, 7][lane] * fine)
        for i in range(n):
            c = lane * lw + lw * (.5 + (rng.beta(2.2, 2.2) - .5) * .92); bend = rng.normal() * lw * .05; wave = rng.normal() * lw * .015; ph = rng.random() * 6.3; f = rng.uniform(1, 3)
            t = y / H; end = 1 - rng.random() ** 1.5 * .6; start = 0 if lane < 6 else rng.random() * .1
            x = c + bend * t * t * 2 + wave * np.sin(ph + f * 6.28 * t) + (lane * lw + lw * (.28 + .44 * (i % 2)) - c) * .30 * t ** 2
            if kinky: x = x + lw * .055 * kinky * np.sin(rng.random() * 6.3 + 6.283 * t * rng.uniform(5, 9)) * ease(t, 0, .08)
            half = (1.9 if lane < 6 else 1.5) * S / 2 * rng.uniform(.8, 1.35) * np.clip((end - t) / .12, 0, 1) ** .5 * (t >= start)
            b = np.clip(rng.normal(.72, .17), .3, 1.15) * (.62 + .38 * ease(t, 0, .25)); z = rng.random()
            lo, hi = np.floor(x - half).astype(int), np.ceil(x + half).astype(int)
            for k in range(int((hi - lo).max()) + 1):
                xi = np.clip(lo + k, int(lane * lw) + 2, int((lane + 1) * lw) - 3); cov = np.clip(half + .5 - np.abs(xi + .5 - x), 0, 1) * (half > .05); m = (cov > 0) & ((z >= zz[y, xi]) | (a[y, xi] < .5))
                shade = b * (1 - .35 * np.abs(xi + .5 - x) / np.maximum(half, .5)); br[y[m], xi[m]] = shade[m]; zz[y[m], xi[m]] = z; a[y[m], xi[m]] = np.maximum(a[y[m], xi[m]], cov[m])
    box = lambda q: q.reshape(H, w, S).mean(2)
    A, Bm = box(a), box(br * a) / np.maximum(box(a), 1e-3)
    # colour under the holes, so the edges don't go dark when it is far away
    lanemean = np.array([Bm[:, int(i * w / LANES):int((i + 1) * w / LANES)][A[:, int(i * w / LANES):int((i + 1) * w / LANES)] > .3].mean() for i in range(LANES)]); fill = np.repeat(lanemean, w // LANES)[None]; Bm = np.where(A > .02, Bm, fill)
    c0, t = hexrgb(colour), (np.arange(H) / H)[:, None, None]; c = np.broadcast_to(c0, (H, w, 3)).copy()
    if tips: c = c * (1 - ease(t, .35, .85)) + hexrgb(tips) * ease(t, .35, .85)
    if grey: g = (rng.random((1, w, 1)) < grey); c = np.where(g, .62, c)
    rgb = np.clip(c * (Bm[..., None] / .60), 0, 1); return Image.fromarray((np.dstack([rgb, np.clip(A * 1.25, 0, 1)]) * 255).astype(np.uint8), 'RGBA')

def uvof(F, UV, pick, tri):
    f = F[pick]; ix = {tuple(t): i for i, t in enumerate(f)}; return UV[pick][[ix[tuple(t)] for t in tri]]
class Kit:
    def __init__(s): s.P, s.N, s.U, s.W, s.C, s.F, s.n = [], [], [], [], [], [], 0; s.D = None
    def strips(s, path, side, nor, wide, lane, W, shade, v0=0.0, v1=1.0):
        """path: strands x points x 3. Each becomes a strip across `side`"""
        k, m = path.shape[:2]; t = np.linspace(0, 1, m)[None, :, None]; wd = wide[:, None, None] * (1 - .45 * t ** 2) / 2
        P = np.stack([path - side * wd, path + side * wd], 2).reshape(k, -1, 3); N = np.repeat(nor, 2, 1).reshape(k, -1, 3)
        u0 = (lane + .03) / LANES; u1 = (lane + .97) / LANES; v = v0 + (v1 - v0) * t[0, :, 0]
        U = np.zeros((k, m, 2, 2)); U[:, :, 0, 0] = u0[:, None]; U[:, :, 1, 0] = u1[:, None]; U[..., 1] = 1 - v[None, :, None]
        i = np.arange(m - 1)[None] * 2 + (np.arange(k) * m * 2)[:, None] + s.n; F = np.stack([np.stack([i, i + 1, i + 3], -1), np.stack([i, i + 3, i + 2], -1)], 2).reshape(-1, 3)
        s.P.append(P.reshape(-1, 3)); s.N.append(N.reshape(-1, 3)); s.U.append(U.reshape(-1, 2)); s.W.append(np.repeat(W, 2, 1).reshape(-1, W.shape[-1])); c = np.repeat(np.repeat(shade[..., None], 2, 2).reshape(-1, 1), 3, 1); s.C.append(c); s.F.append(F); s.n += k * m * 2
    def out(s, name, img, D=None):
        return dict(name=name, P=np.concatenate(s.P), N=np.concatenate(s.N), uv=np.concatenate(s.U), W=np.concatenate(s.W), C=np.concatenate(s.C), F=np.concatenate(s.F), img=img, nor=None, D=D or {}, rough=.5)

def roots(S, N, W, F, UV, pick, mask, count, rng, extra=None):
    """places on the skin, evenly spread, as thick as the mask says"""
    f = F[pick]; uv = UV[pick]; a = np.linalg.norm(np.cross(S[f[:, 1]] - S[f[:, 0]], S[f[:, 2]] - S[f[:, 0]]), axis=1); m = look(mask, uv.mean(1)) + look(mask, uv[:, 0]) * .3; p = a * np.clip(m, 0, 1); p /= p.sum()
    k = rng.choice(len(f), count * 5, p=p); b = rng.dirichlet((1, 1, 1), len(k)); at = np.einsum('ij,ijk->ik', b, S[f[k]]); q = np.einsum('ij,ijk->ik', b, uv[k]); ok = rng.random(len(k)) < look(mask, q) * 1.6
    k, b, at, q = k[ok], b[ok], at[ok], q[ok]
    # even spacing: the farthest of a few, cell by cell
    area = a @ np.clip(m, 0, 1) / 2; gap = math.sqrt(area / count) * .72; seen = {}; keep = []
    for i, c in enumerate(np.floor(at / gap).astype(int)):
        near = any(np.sum((at[j] - at[i]) ** 2) < gap * gap for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1) for j in seen.get((c[0] + dx, c[1] + dy, c[2] + dz), ()))
        if not near: seen.setdefault(tuple(c), []).append(i); keep.append(i)
        if len(keep) >= count: break
    keep = np.array(keep); k, b = k[keep], b[keep]
    return at[keep], unit(np.einsum('ij,ijk->ik', b, N[f[k]])), np.einsum('ij,ijk->ik', b, W[f[k]]), f[k], b

STYLES = {
    'locs': dict(top=.16, side=.14, back=.15, lift=.55, fall=1.7, comb=(.05, .5, .3), whorl=.4, wide=.0085, count=190, seg=10, curl=(.002, .6), rope=.0036),
    'slick': dict(top=.075, side=.040, back=.050, lift=.03, fall=.75, comb=(-1.0, .12, .05), whorl=0, wide=.0110, count=2300, seg=6),
    'side': dict(top=.080, side=.026, back=.032, lift=.32, fall=.30, comb=(-.25, 1.0, .1), whorl=.1, wide=.0100, count=2100, seg=5, part=.045),
    'quiff': dict(top=.075, side=.018, back=.022, lift=.85, fall=.05, comb=(-.55, .1, 0), whorl=.1, wide=.0095, count=2100, seg=5),

    # comb: fwd, side (from the parting), down: which way it is laid; lift: how much it stands up at the root; fall: gravity; curl: size and turns; top/side/back: lengths (m)
    'buzz': dict(top=.006, side=.004, back=.004, lift=.8, fall=0, comb=(.3, 0, .2), wide=.0050, count=2600, seg=1),
    'crop': dict(top=.026, side=.009, back=.010, lift=.45, fall=.15, comb=(.9, 0, .3), wide=.0075, count=2300, seg=3),
    'caesar': dict(top=.022, side=.010, back=.012, lift=.22, fall=.25, comb=(1.0, 0, .35), wide=.0070, count=2600, seg=3),
    'spikes': dict(top=.045, side=.014, back=.016, lift=1.1, fall=0, comb=(.1, 0, 0), wide=.0085, count=1700, seg=3, clump=.8),
    'short': dict(top=.055, side=.022, back=.028, lift=.42, fall=.35, comb=(.45, .7, .2), wide=.0095, count=1900, seg=5),
    'back': dict(whorl=0, top=.095, side=.050, back=.060, lift=.15, fall=.80, comb=(-1.0, .18, .1), wide=.0105, count=1900, seg=6),
    'messy': dict(top=.080, side=.045, back=.055, lift=.42, fall=.45, comb=(.5, .35, .1), wide=.0100, count=2500, seg=5, curl=(.005, .8)),
    'curly': dict(top=.085, side=.065, back=.085, lift=.75, fall=.60, comb=(.1, .3, .1), wide=.0125, count=1900, seg=8, curl=(.007, 1.3), kinky=1),
    'afro': dict(top=.060, side=.050, back=.055, lift=1.3, fall=.0, comb=(0, 0, 0), whorl=0, wide=.0170, count=2300, seg=4, curl=(.004, .8), kinky=1.4, even=1),
    'medium': dict(whorl=.35, top=.17, side=.14, back=.15, lift=.30, fall=2.0, comb=(.05, .55, .5), wide=.0115, count=1700, seg=9, curl=(.006, 1)),
    'long': dict(whorl=.35, top=.46, side=.40, back=.42, lift=.16, fall=3.0, comb=(-.15, .45, .7), wide=.0125, count=1600, seg=13, curl=(.006, 1.2)),
    'wavy': dict(top=.34, side=.30, back=.32, lift=.30, fall=2.2, comb=(-.1, .6, .5), whorl=.35, wide=.0135, count=1350, seg=15, curl=(.010, 1.5), kinky=.25),
    'bigcurls': dict(top=.30, side=.27, back=.28, lift=.75, fall=1.25, comb=(.05, .65, .15), whorl=.3, wide=.0165, count=900, seg=20, curl=(.0125, 2.6), kinky=.8),
}
def grow(R, S, N, W, F, UV, headtris, tree, D, BD, BONES, brows, lashes, mid, under_hat=None):
    from skin import HEADBOX
    M = masks(D, HEADBOX, 512, 896); rng = np.random.default_rng(R.get('seed', 5)); out = []
    hd, nk, ch = BONES.index('Head'), BONES.index('Neck'), BONES.index('Spine2')
    eye = (mid['Left'] + mid['Right']) / 2
    top = S[F[headtris]].reshape(-1, 3)[:, 1].max(); C = np.array([0, eye[1] + .35 * (top - eye[1]), eye[2] - .085])  # the middle of the skull
    h = R.get('hair')
    def lay(kit, at, n, w, length, lift, fall, comb, wide, seg, curl, clump, lane, off, part, stiff, noise, dark, whorl=.5, gather=1.0, rope=0):
        k = len(at); under_free = (h or {}).get('loose', 0); tame = rng.uniform(.92, 1.12, k); step0 = (length / seg)[:, None]; rel = at - C; side = np.sign(rel[:, 0] - part + rng.normal(size=k) * .004)
        cf, cs, cd = comb; crown = C + np.array([0, .105, -.055]); away = at - crown; away = away - n * np.sum(away * n, 1, keepdims=True); away = unit(away) * ease(np.linalg.norm(at - crown, axis=1), 0, .05)[:, None]
        flow = np.stack([side * cs, np.full(k, -cd), np.full(k, float(cf))], 1) + away * whorl
        # neighbours go the same way: slow waves over the head, and a little of their own
        fr = np.random.default_rng(11); wob = sum(np.sin(at @ (fr.normal(size=3) * f) + fr.random() * 6.28)[:, None] * fr.normal(size=3) for f in (38, 38, 70, 70, 120)) * .42; own = rng.normal(size=(k, 3)) * .45; stray = (wob + own) * noise
        # combed along the head, not through it
        flow = flow - n * np.sum(flow * n, 1, keepdims=True); flow = np.where(np.linalg.norm(flow, axis=1, keepdims=True) > .02, unit(flow), 0) * min(1, math.hypot(cf, cs, cd) * 1.6)
        dirn = unit(n * lift[:, None] + flow + stray * 2); p = at - n * .001; path = [p.copy()]; ph = rng.random(k) * 6.283; amp, turns = curl
        nn = n.copy(); core = p.copy(); ns = [n.copy()]
        for i in range(seg):
            t = (i + 1) / seg; step = step0 * ((.35 + 1.3 * (i + .5) / seg) if seg > 7 else 1)
            pull = fall[:, None] * (.25 + t); dirn = unit(dirn * stiff + np.array([0, -1.0, 0]) * pull * .55 + flow * .30 * (1 - t) + stray * .55)
            # below the ears it gathers round the neck
            if length.max() > .12: ax = np.array([0, 0, C[2] - .015]); rr = core - ax; rr[:, 1] = 0; dn = ease(C[1] + .02 - core[:, 1], 0, .16)[:, None]; dirn = unit(dirn - rr * dn * gather * 4.2)
            core = core + dirn * step
            # a curtain, not a curtain over the face: long hair parts and goes past the cheeks
            if length.max() > .12 and not under_free:
                fr_ = ease(core[:, 2], eye[2] - .075, eye[2] - .035) * ease(eye[1] + .085 - core[:, 1], 0, .05) * ease(core[:, 1], eye[1] - .30, eye[1] - .20) * tame; want_ = .074 * fr_; core[:, 0] = np.where(np.abs(core[:, 0]) < want_, side * want_, core[:, 0]); core[:, 2] -= .010 * fr_
            for j in range(k):
                loc, nr, _, dist = tree.find_nearest(Vector(core[j]))
                if loc is None: continue
                loc, nr = np.array(loc), np.array(nr); v = core[j] - loc; inside = v @ nr; need = off[j] * min(1, .35 + 2.2 * t) + .0012
                if inside < need and dist < .06: core[j] = loc + nr * need; dd = dirn[j] - nr * min(0, dirn[j] @ nr); dirn[j] = dd / max(1e-6, np.linalg.norm(dd))
                nn[j] = nn[j] * .6 + nr * .4
            q = core.copy()
            if amp:
                a = ph + turns * 6.283 * t * (length / .1) ** .35; s1 = unit(np.cross(dirn, nn)); s2 = np.cross(s1, dirn); r = (amp * min(1, t * 2.5)) * (np.cos(a)[:, None] * s1 + np.sin(a)[:, None] * s2); q = core + r
            path.append(q); ns.append(unit(nn))
        path, ns = np.stack(path, 1), np.stack(ns, 1)
        for _ in range((2 if amp < .008 else 0) if seg > 3 else 0): path[:, 1:-1] = path[:, 1:-1] * .5 + (path[:, :-2] + path[:, 2:]) * .25
        for _ in range(2): ns[:, 1:-1] = unit(ns[:, 1:-1] * .5 + (ns[:, :-2] + ns[:, 2:]) * .25)
        tang = unit(np.gradient(path, axis=1)); outw = unit(path - C); sd = unit(np.cross(tang, ns)); roll = rng.normal(size=(k, 1, 1)) * .30; sd = unit(sd * np.cos(roll) + np.cross(tang, sd) * np.sin(roll))
        nor = unit(unit(ns * .55 + outw * .45) + rng.normal(size=(k, 1, 3)) * .10)
        t = np.linspace(0, 1, seg + 1)[None]; hang = np.stack([np.interp(np.arange(seg + 1), np.arange(seg + 1), path[:, :, 1].mean(0))] * k); depth = ease(t * length[:, None], .0, .05); shade = np.clip((.55 + .45 * depth) * dark * rng.uniform(.80, 1.12, (k, 1)), 0, 1)
        # long hair hangs from the head, but lies on the shoulders
        WW = np.repeat(w[:, None], seg + 1, 1) * 0; low = ease(S[:, 1].max() * 0 + (at[:, 1].min() - .10) - path[..., 1], -.03, .10) * .75; WW[..., hd] = 1 - low; WW[..., ch] = low * .75; WW[..., nk] = low * .25
        if rope:
            for a_ in (0, 2 * math.pi / 3, 4 * math.pi / 3):
                s2 = np.cross(tang, sd); q = path + (sd * math.cos(a_) + s2 * math.sin(a_)) * rope * .5; kit.strips(q, unit(-sd * math.sin(a_) + s2 * math.cos(a_)), unit(sd * math.cos(a_) + s2 * math.sin(a_) + ns * .4), np.full(k, rope * 1.9) / .775, np.zeros(k), WW, shade * (.8 + .2 * np.cos(np.arange(seg + 1) * 2.4))[None])
            return path
        kit.strips(path, sd, nor, wide, lane, WW, shade); return path
    if h and h['style'] not in ('buzz', 'rows'):
        st = dict(STYLES[h['style']]); st.update({k: v for k, v in h.items() if k in st or k in ('curl', 'clump', 'part')}); K = Kit(); L = h.get('length', 1.0); thick = h.get('thick', 1.0)
        mask = M['scalp'] * 1.0
        rec = h.get('recede', 0)
        if rec: U = .628 + (np.mgrid[0:896, 0:512][1] + .5) / 512 * .372; mask = mask * (1 - ease(U, .760 - .03 * rec, .775 - .03 * rec))
        lod = R.get('hair_lod', 1.0)
        for layer, share, wk, dk, ok in (('under', .42, 1.25, .62, 0.0), ('over', .58, .95, 1.0, 1.0), ('edge', .70, .80, 1.0, 1.0)):
            if layer == 'edge' and st['top'] < .13: continue
            at, n, w, *_ = roots(S, N, W, F, UV, headtris, mask if layer != 'edge' else np.clip(mask * 1.6, 0, 1), int(st['count'] * share * thick * lod), rng); k = len(at); rel = unit(at - C)
            up = ease(rel[:, 1], .15, .62); bk = ease(-rel[:, 2], .1, .7); front = ease(rel[:, 2], .35, .75) * up
            base = st['top'] * up + (1 - up) * (st['side'] * (1 - bk) + st['back'] * bk)
            if 'fringe' in h: base = base * (1 - front) + front * h['fringe']
            length = base * L * rng.uniform(.78, 1.12, k) * (1 if layer == 'over' else .9); f = h.get('fade', 0); length *= 1 - f * .7 * (1 - up)
            keep = length > (.0165 if not st.get('rope') else 0)
            if layer == 'edge': keep &= (rel[:, 2] > .42) & (up > .35)
            if under_hat is not None: keep &= under_hat(at)
            at, n, w, length, up, k = at[keep], n[keep], w[keep], length[keep], up[keep], int(keep.sum())
            if not k: continue
            if st.get('even'): length = length * (1 + .10 * unit(at - C)[:, 1])
            lift = np.full(k, st['lift'] * (1 if layer == 'over' else .7)) * rng.uniform(.75, 1.25, k) * h.get('lift', 1.0) if not isinstance(h.get('lift'), list) else 0
            fall = np.full(k, st['fall']) * rng.uniform(.85, 1.15, k); vol = (.004 + .010 * h.get('volume', .5)) * np.clip(length / .08, .1, 1.6)
            wide = np.clip(st['wide'] * lod ** -.6 * wk * rng.uniform(.8, 1.2, k), 0, length * 1.4 + .003); lane = (rng.integers(0, 4, k) if layer != 'over' else rng.choice(8, k, p=[.10, .14, .16, .17, .17, .13, .08, .05])).astype(float)
            lay(K, at, n, w, length, lift, fall, st['comb'], wide, st['seg'], st.get('curl', (0, 0)), 0, lane, vol * (rng.uniform(.0, .5, k) if layer == 'under' else rng.uniform(.4, 1.15, k)), h.get('part', st.get('part', 0)), .85, h.get('noise', .10 if h['style'] not in ('messy', 'spikes', 'curly') else .20), dk, st.get('whorl', .5), st.get('gather', 1.0), st.get('rope', 0))
        if K.P: out.append(K.out('Hair', strands(h['color'], h.get('tips'), h.get('grey', 0), kinky=st.get('kinky', 0))))
    if h and h['style'] == 'rows':
        # cornrows: braids laid along the head from the hairline to the nape
        from mathutils.bvhtree import BVHTree
        ht = BVHTree.FromPolygons([Vector(x) for x in S], [tuple(map(int, f)) for f in F[headtris]]); vm = np.zeros(len(S)); np.maximum.at(vm, F[headtris].reshape(-1), look(M['scalp'], UV[headtris].reshape(-1, 2))); K = Kit(); C2 = C + [0, -.012, .010]; nr_ = h.get('rows', 10)
        for ph_ in np.linspace(-1.32, 1.32, nr_):
            P_, N_, W_, dark_ = [], [], [], []
            for th in np.linspace(.15, 3.7, 420):
                d = np.array([math.sin(ph_) * math.sin(th), math.cos(ph_) * math.sin(th), math.cos(th)]) if th < 3.0 else np.array([math.sin(ph_) * math.sin(3.0) + 0, math.cos(ph_) * math.sin(3.0) - (th - 3.0), math.cos(3.0)]); d = d / np.linalg.norm(d); a, n_, tri_, _ = ht.ray_cast(Vector(C2 + d * .3), Vector(-d), .3)
                if a is None: continue
                T_ = F[headtris][tri_]
                if vm[T_].mean() > .45 and (under_hat is None or under_hat(np.array([a]))[0]): P_.append(np.array(a)); N_.append(np.array(n_)); W_.append(W[T_].mean(0))
            if len(P_) < 12: continue
            P_, N_, W_ = np.array(P_), np.array(N_), np.array(W_); L_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P_, axis=0), axis=1))]); tail = h.get('tail', .035) * h.get('length', 1); n_p = int(L_[-1] / .0026); q = np.linspace(0, L_[-1], n_p); P_ = np.stack([np.interp(q, L_, P_[:, i]) for i in range(3)], 1); N_ = unit(np.stack([np.interp(q, L_, N_[:, i]) for i in range(3)], 1)); W_ = np.stack([np.interp(q, L_, W_[:, i]) for i in range(W_.shape[1])], 1)
            for _ in range(6): P_[1:-1] = P_[1:-1] * .5 + (P_[:-2] + P_[2:]) * .25; N_[1:-1] = unit(N_[1:-1] * .5 + (N_[:-2] + N_[2:]) * .25)
            m_ = int(tail / .0026); e = P_[-1] + np.arange(1, m_ + 1)[:, None] * .0026 * unit(np.array([0, -1.0, -.10])[None]); P_ = np.concatenate([P_, e]); N_ = np.concatenate([N_, np.repeat(N_[-1:], m_, 0)]); W_ = np.concatenate([W_, np.repeat(W_[-1:], m_, 0)]); n_p = len(P_)
            t_ = unit(np.gradient(P_, axis=0)); sd = unit(np.cross(t_, N_)); w_ = np.arange(n_p) * 2 * math.pi / 4.2; taper = np.interp(np.arange(n_p), [0, 5, n_p - m_ - 1, n_p - 1], [.5, 1, 1, .45])[:, None]
            for a_ in (0, 2 * math.pi / 3, 4 * math.pi / 3):
                s_, c_ = np.sin(w_ + a_)[:, None], np.cos(2 * (w_ + a_))[:, None]; q_ = P_ + (sd * s_ * .0026 + N_ * (.0024 + .0011 * c_)) * taper; tn = unit(np.gradient(q_, axis=0)); sq = unit(np.cross(tn, unit(N_ + sd * s_ * .8)))
                K.strips(q_[None], sq[None], unit(N_ + sd * s_ * .9)[None], np.array([.0062]) / .775, np.array([1.0]), W_[None], np.clip(.62 + .38 * c_[:, 0], 0, 1)[None])
        if K.P: out.append(K.out('Hair', strands(h['color'], h.get('tips'), h.get('grey', 0))))
    # brows, lashes and beard move with the face
    K = Kit(); src = []
    bc = R.get('brows', {}).get('color') or (h or {}).get('color') or '#2a1c15'
    bd = R.get('beard') or {}
    if bd and bd.get('length', 0) > .006:
        zone = {'full': M['beard'] + M['moustache'], 'chin': M['beard'] * M['chin'], 'goatee': M['beard'] * M['chin'] + M['moustache'], 'moustache': M['moustache'], 'stubble': M['beard'] + M['moustache']}[bd['style']]
        at, n, w, tri, bc_ = roots(S, N, W, F, UV, headtris, np.clip(zone, 0, 1), int(bd.get('count', 2600)), rng); k = len(at); length = bd['length'] * rng.uniform(.6, 1.2, k) * (1 - .45 * look(M['moustache'], np.einsum('ij,ijk->ik', bc_, uvof(F, UV, headtris, tri))))
        n0 = len(K.P); lay(K, at, n, w, length, np.full(k, bd.get('lift', .55)), np.full(k, .55), (.1, .35, .9), np.clip(bd.get('wide', .0011 + .10 * bd['length']) * rng.uniform(.8, 1.3, k), 0, .008), 2 if bd['length'] < .02 else 4, (0, 0), 0, rng.integers(1, 7, k).astype(float), np.full(k, .0015 + .15 * bd['length']) * rng.uniform(.3, 1, k), 0, .85, .2, .92)
        src.append((tri, bc_, (3 if bd['length'] < .02 else 5) * 2))
    if R.get('brows', {}).get('hairs', 0):
        bw = R.get('brows', {}); at, n, w, tri, bc_ = roots(S, N, W, F, UV, headtris, np.clip(M['brow'] * 1.3 - .25, 0, 1), int(420 * bw.get('thick', 1)), rng); k = len(at)
        off0 = K.n; L2 = .0085 * bw.get('long', 1) * rng.uniform(.7, 1.15, k); outx = np.abs(at[:, 0]); mid_ = np.interp(outx, [.012, .03, .055], [.55, .12, -.35])
        n2 = unit(n + np.stack([np.zeros(k), mid_ * 1.2, np.zeros(k)], 1)); lay(K, at, n2, w, L2, np.full(k, .34), np.full(k, .0), (0, 1.0, .05), np.full(k, .0016), 2, (0, 0), 0, rng.integers(2, 7, k).astype(float), np.full(k, .0006), 0, .9, .10, .95, whorl=0); src.append((tri, bc_, 6))
    nb = K.n; hairimg = strands(bd.get('color', bc), None, bd.get('grey', 0), seed=8)
    # the brows and lashes MakeHuman has: their picture beside the hairs
    atlas = Image.new('RGBA', (1024, 1024)); atlas.paste(hairimg.resize((1024, 704), Image.LANCZOS), (0, 0))
    def tinted(img, c, box, k=1.0):
        im = np.asarray(img.resize((box[2], box[3]), Image.LANCZOS), float) / 255; lum = im[..., :3].mean(-1, keepdims=True); ref = np.median(lum[im[..., 3] > .5]) if (im[..., 3] > .5).any() else .3; q = np.dstack([np.clip(hexrgb(c) * (.55 + .45 * lum / max(ref, .02)), 0, 1), np.clip(im[..., 3] * k, 0, 1)]); atlas.paste(Image.fromarray((q * 255).astype(np.uint8), 'RGBA'), box[:2])
    tinted(lashes[0].img, '#0c0908', (512, 704, 512, 320), 1.5)
    P, Nn, U, Wt, C2, Fc = [], [], [], [], [], []; Dm = {m: [] for m in BD}; off = 0
    if K.P:
        o = K.out('x', None); U0 = o['uv'].copy(); U0[:, 1] = 1 - (1 - U0[:, 1]) * 704 / 1024; P.append(o['P']); Nn.append(o['N']); U.append(U0); Wt.append(o['W']); C2.append(o['C']); Fc.append(o['F']); off = len(o['P']); 
        for m, d in BD.items():
            for tri, bb, per in src: Dm[m].append(np.repeat(np.einsum('ij,ijk->ik', bb, d[tri]), per, 0))
    for (p, q, d), x0 in ((lashes, .5),):
        key = np.concatenate([p.F.reshape(-1, 1), np.round(p.UV.reshape(-1, 2) * 8192).astype(int)], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); v = p.F.reshape(-1)[first]; uv = np.clip(p.UV.reshape(-1, 2)[first], 0, 1)
        n = unit(np.cross(q[p.F[:, 1]] - q[p.F[:, 0]], q[p.F[:, 2]] - q[p.F[:, 0]])); nv = np.zeros_like(q); [np.add.at(nv, p.F[:, i], n) for i in range(3)]; nv = unit(nv)
        o2 = unit(q[v] - C); P.append(q[v] + o2 * (.0012 if x0 == 0 else 0)); Nn.append(nv[v]); U.append(np.stack([x0 + uv[:, 0] * .5, uv[:, 1] * 320 / 1024], 1)); Wt.append(p.W[v]); C2.append(np.ones((len(v), 3))); Fc.append(inv.reshape(-1, 3) + off); off += len(v)
        for m in Dm: Dm[m].append(d[m][v])
    out.append(dict(name='HairFace', P=np.concatenate(P), N=np.concatenate(Nn), uv=np.concatenate(U), W=np.concatenate(Wt), C=np.concatenate(C2), F=np.concatenate(Fc), img=atlas, nor=None, D={m: np.concatenate(x) for m, x in Dm.items()}, rough=.6))
    return out
