"""Skin: the head gets a picture of its own at full size, the rest of the body another. Hair on the head and beard are first
painted on the skin (so no bald shows between the strands), pores and wrinkles become a normal map."""
import numpy as np, glob
from PIL import Image, ImageFilter, ImageDraw
import groom
HEADBOX = (.628, .150, 1.0, .872)  # where MakeHuman's picture has the head: left, bottom, right, top (uv)
hexrgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float) / 255
def blur(a, r):
    if a.ndim == 3: return np.stack([blur(a[..., i], r) for i in range(a.shape[2])], -1)
    from numpy.fft import rfft2, irfft2, fftfreq, rfftfreq
    y, x = fftfreq(a.shape[0])[:, None], rfftfreq(a.shape[1])[None]; return irfft2(rfft2(a) * np.exp(-2 * (np.pi * r) ** 2 * (x * x + y * y)), s=a.shape)
def tosrgb(a): return Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
def normal_of(h, k):
    gy, gx = np.gradient(h); n = np.stack([-gx * k, gy * k, np.ones_like(h)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True)
def both(n1, n2):
    n = np.stack([n1[..., 0] + n2[..., 0], n1[..., 1] + n2[..., 1], n1[..., 2] * n2[..., 2]], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True)
def pores(h, w, seed=4):
    r = np.random.default_rng(seed); a = r.normal(size=(h, w)); a = blur(a, 1.1) - blur(a, 2.6); a /= a.std(); return np.minimum(a, 0) * .8 + .2 * a
def strokes(mask, n, length, wide, way, seed, W, H, spread=.35):
    """single hairs drawn on the skin: how much each spot is covered. way(x, y) in the picture (0..1): which way they grow there"""
    rng = np.random.default_rng(seed); p = np.clip(mask, 0, 1).ravel(); p = p / p.sum(); at = rng.choice(len(p), n, p=p); y, x = np.unravel_index(at, mask.shape); S = 2
    im = Image.new('L', (W * S, H * S)); d = ImageDraw.Draw(im); wx, wy = way((x + .5) / W, (y + .5) / H); a = np.arctan2(wy, wx) + rng.normal(size=n) * spread; l = length * rng.uniform(.55, 1.2, n) * S; k = mask[y, x]
    for i in range(n):
        x0, y0 = x[i] * S, y[i] * S; c, s_ = np.cos(a[i]), np.sin(a[i]); b = rng.normal() * .25; pts = [(x0, y0), (x0 + c * l[i] * .5, y0 + s_ * l[i] * .5), (x0 + (c - s_ * b) * l[i], y0 + (s_ + c * b) * l[i])]
        d.line(pts, fill=int(np.clip(110 + 150 * rng.random(), 0, 255) * min(1, .35 + k[i] if np.ndim(k) else 1)), width=max(1, int(round(wide * S))))
    return np.asarray(im.resize((W, H), Image.LANCZOS), float) / 255
def paint(R, D, one, b, P, F, UV, skin_v):
    f = [x for x in glob.glob(f"{D}skins/{R['skin']}/*.png") if 'NRM' not in x and 'SPEC' not in x][0]
    src = Image.open(f).convert('RGB'); n = src.size[0]
    c = UV.mean(1); l, lo, r, hi = HEADBOX
    lining = ((c[:, 0] > .25) & (c[:, 0] < .45) & (c[:, 1] > .17) & (c[:, 1] < .38)) | ((c[:, 1] < .15) & (c[:, 0] > .75))  # the inside of the mouth and of the nose
    z = P[F].mean(1)[:, 2]; top = P[skin_v, 2].max(); up = z > top - .40 * top / 1.75
    head = up & (((c[:, 0] > l) & (c[:, 1] > lo) & (c[:, 1] < hi)) | lining)
    inbox = lambda t: (t[..., 0] > l) & (t[..., 1] > lo) & (t[..., 1] < hi)
    W, H = (1024, 2048); box = (int(l * n), int((1 - hi) * n), int(r * n), int((1 - lo) * n))
    a = np.asarray(src.crop(box).resize((W, H - 256), Image.LANCZOS), float) / 255
    face = np.zeros((H, W, 3)); face[:H - 256] = a
    # below the head: the lining of the mouth, from elsewhere in the picture
    small = np.asarray(src.crop((int(.60 * n * 0 + .25 * n), int(.62 * n), int(.45 * n), int(.83 * n))).resize((320, 256), Image.LANCZOS), float) / 255; face[H - 256:, :320] = small
    lips = np.asarray(src.crop((0, int(.85 * n), n, n)).resize((704, 256), Image.LANCZOS), float) / 255; face[H - 256:, 320:] = lips
    uv = UV.copy(); inside = (c[:, 0] > l) & (c[:, 1] > lo) & (c[:, 1] < hi)
    uf = np.stack([(UV[..., 0] - l) / (r - l), ((UV[..., 1] - lo) / (hi - lo)) * (H - 256) / H + 256 / H], -1); uf = np.clip(uf, [.001, 256 / H + .0008], [.999, .9992])
    um = np.stack([(np.clip(UV[..., 0], .25, .45) - .25) / .2 * 320 / W, (np.clip(UV[..., 1], .17, .38) - .17) / .21 * 256 / H], -1)
    ul = np.stack([(320 + UV[..., 0] * 704) / W, np.clip(UV[..., 1], 0, .15) / .15 * 256 / H], -1)
    mouth = ~inside; low = mouth & (UV[..., 1].mean(1) < .15); uv = np.where(inside[:, None, None], uf, np.where(low[:, None, None], ul, um))
    sk = face[:H - 256]; hh = H - 256
    masks = groom.masks(D, HEADBOX, W, hh)
    # even the skin out where the picture has cropped hair of its own, then the hair this person has
    tone = np.array(R.get('tone', [1, 1, 1]), float)
    lum = sk @ [.3, .6, .1]
    cheek = np.median(sk[int(hh * .56):int(hh * .60), int(W * .60):int(W * .70)].reshape(-1, 3), axis=0)
    own = np.clip(masks['scalp'] * 1.4, 0, 1)[..., None]
    if R.get('hair') is not None or R.get('bald'):
        fine = sk - blur(sk, 14); plain = cheek * (.94 + .06 * np.random.default_rng(2).random((1, 1, 1))) + fine * .35
        soft = np.clip(blur(own[..., 0], 5), 0, 1)[..., None]; sk = sk * (1 - soft) + plain * soft
    sk = np.clip(sk * tone, 0, 1)
    # a living face isn't one colour: warmer nose, ears and cheeks, cooler jaw, blotches
    g = np.random.default_rng(R.get('seed', 5)); blot = blur(g.normal(size=(hh, W)), 26); blot /= blot.std(); fineb = blur(g.normal(size=(hh, W)), 5); fineb /= fineb.std()
    sk = np.clip(sk * (1 + np.stack([.012 * blot, -.02 * blot - .010 * fineb, -.022 * blot - .012 * fineb], -1)), 0, 1)
    detail = pores(hh, W)
    lum = sk @ [.3, .6, .1]; high = np.clip((lum - blur(lum, 5)) * 9, -1.2, 1.2)
    height = detail * .10 + high * .55
    def lay(mask, colour, k):
        nonlocal sk
        t = np.clip(mask * k, 0, 1)[..., None]; sk = sk * (1 - t) + sk * .16 * t + hexrgb(colour) * .62 * t * (.8 + .4 * g.random((hh, W, 1)))
    hair = R.get('hair') or {}
    if hair and hair['style'] == 'buzz':
        sc = masks['scalp'] * groom.fade_mask(hair, W, hh); lay(sc * hair.get('under', .55), hair['color'], 1); one_ = strokes(sc, 60000, 6, 1.0, lambda x, y: (np.where(x < .2, -.3, .9), np.sign(y - .5) * .5), 14, W, hh, .5); lay(one_, hair['color'], .9); height += one_ * .9
    elif hair and hair['style'] == 'rows':
        lay(masks['scalp'] * (.7 + .3 * g.random((hh, W))), hair['color'], .42)
    elif hair:
        f = groom.fade_mask(hair, W, hh); lay(masks['scalp'] * f, hair['color'], hair.get('under', .86) * (.86 + .14 * g.random((hh, W)))); one_ = strokes(masks['scalp'] * f, 60000, 11, 1.0, lambda x, y: (np.where(x < .2, -.3, .9), np.sign(y - .5) * .5), 14, W, hh, .5); lay(one_, hair['color'], .85); height += one_ * .9
    bd = R.get('beard') or {}
    if bd:
        zone = {'full': masks['beard'] + masks['moustache'], 'chin': masks['beard'] * masks['chin'], 'goatee': masks['beard'] * masks['chin'] + masks['moustache'], 'moustache': masks['moustache'], 'stubble': masks['beard'] + masks['moustache']}[bd['style']]
        zone = np.clip(zone, 0, 1); lay(blur(zone, 4) * .30, bd.get('color', hair.get('color', '#2a1c15')), bd.get('paint', .6))  # the shadow of it under the skin
        side = lambda x, y: (np.full_like(x, 1.0), np.sign(y - .5) * .55 * np.clip(np.abs(y - .5) / .12, 0, 1))
        one_ = strokes(zone, int(15000 * bd.get('dense', 1)), bd.get('stroke', 9), 1.0, side, 12, W, hh, .5); lay(one_, bd.get('color', hair.get('color', '#2a1c15')), min(1, .35 + bd.get('paint', .6))); height += one_ * .8
    bw = R.get('brows', {})
    if bw.get('paint', .9):
        c = bw.get('color', hair.get('color', '#2a1c15')); zone = groom.brow(W, hh, bw.get('thick', 1)); lay(zone * .5, c, bw.get('paint', .9) * .55)
        way = lambda x, y: (np.interp(np.abs(y - .5), [.03, .07, .12], [-1.0, -.35, .30]), np.sign(y - .5)); one_ = strokes(zone, int(950 * bw.get('thick', 1)), 13, 1.0, way, 13, W, hh, .20); lay(one_, c, bw.get('paint', .9)); height += one_ * .8
    out = {}
    face[:hh] = sk; face[hh:] = np.clip(face[hh:] * [.72, .5, .5], 0, 1)
    nm = np.zeros((H, W, 3)); nm[..., 2] = 1; nm[:hh] = normal_of(height, 1.0)
    big = Image.open(glob.glob(D + 'skins/mindfront_aksel_skin/*NRM.png')[0]).convert('RGB')
    enc = lambda n: tosrgb(n * .5 + .5)
    q = R.get('px', 1024)
    out['face'] = tosrgb(face).resize((q, q * 2), Image.LANCZOS) if q != W else tosrgb(face); out['faceN'] = enc(nm).resize((q, q * 2), Image.LANCZOS) if q != W else enc(nm)
    # the body: same tone, hands sharp; muscles and tendons from the normal picture
    full = np.asarray(src.resize((1024, 1024), Image.LANCZOS), float) / 255
    neck = np.median(np.asarray(src, float)[int((1 - .80) * n):int((1 - .79) * n), int(.93 * n):int(.95 * n)].reshape(-1, 3), axis=0) / 255
    full = np.clip(full * tone, 0, 1); 
    tat = R.get('tattoo')
    lb = full @ [.3, .6, .1]; bn = np.asarray(big.resize((1024, 1024), Image.LANCZOS), float) / 127.5 - 1; bn[..., :2] *= R.get('muscle_relief', .16 if R['body'].get('gender', 1) < .5 else .34); bn /= np.linalg.norm(bn, axis=-1, keepdims=True)
    out['body'] = tosrgb(full); out['bodyN'] = enc(both(bn, normal_of(pores(1024, 1024, 9) * .08 + (lb - blur(lb, 3)) * 3, 1.0)))
    out['uv_face'], out['uv_body'], out['head'] = uv, UV, head
    return out
def eye(colour, img):
    """MakeHuman's eye with an iris of this colour, a darker rim, and a white that isn't white"""
    w = np.asarray(img.convert('RGB').resize((512, 512), Image.LANCZOS)); return Image.fromarray(np.hstack([np.asarray(_eye(colour, Image.fromarray(w[:, i:i + 256]))) for i in (0, 256)]))
def _eye(colour, img):
    a = np.asarray(img, float) / 255; lum = a.mean(-1); sat = a.max(-1) - a.min(-1); c = hexrgb(colour); out = a * [.93, .90, .88]
    Y, X = np.mgrid[0:512, 0:256]
    # the pupil: the darkest round spot
    d = blur(lum, 9); m = np.ones_like(d, bool); m[:40] = m[-40:] = False; m[:, :70] = m[:, -70:] = False; y0, x0 = np.unravel_index(np.argmin(np.where(m, d, 9)), d.shape)
    r = np.hypot(X - x0, Y - y0); prof = np.array([lum[(r >= q) & (r < q + 2)].mean() for q in range(0, 110, 2)]); edge = 2 * (int(np.argmax(np.diff(blur(prof[None], 1.5)[0])[12:])) + 12)
    k = np.clip((edge * 1.02 - r) / 5, 0, 1)[..., None]; ref = np.median(lum[(r > edge * .45) & (r < edge * .85)]); iris = np.clip(c * (lum / max(ref, .05))[..., None] ** 1.1, 0, 1); rim = 1 - .55 * np.exp(-((r - edge) / (edge * .10)) ** 2)[..., None]; glow = (.92 + .22 * np.clip(1 - np.abs(r - edge * .5) / (edge * .3), 0, 1))[..., None]
    print('iris at', x0, y0, 'radius', edge); return tosrgb((out * (1 - k) + iris * glow * k) * rim)
