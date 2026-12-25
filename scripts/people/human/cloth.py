"""All they wear in one picture: each piece keeps its folds and seams and takes the colour the recipe gives it."""
import numpy as np
from PIL import Image, ImageDraw
hexrgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float) / 255
def filled(p, w, h):
    """the picture without what lies between its pieces: the nearest cloth goes on instead, so no seam shows the paper"""
    from scipy.ndimage import distance_transform_edt, binary_erosion
    a = np.asarray(p.img.convert('RGB').resize((w, h), Image.LANCZOS)); m = Image.new('L', (w, h)); d = ImageDraw.Draw(m); uv = p.UV - np.floor(p.UV.mean(1, keepdims=True))
    for t in uv: d.polygon([(x * w, (1 - y) * h) for x, y in t], fill=1)
    on = np.asarray(m) > 0; al = np.asarray(p.img.convert('RGBA').resize((w, h), Image.LANCZOS))[..., 3] > 128; on &= al; core = binary_erosion(on, iterations=2); core = core if core.sum() > 100 else on
    i = distance_transform_edt(~core, return_distances=False, return_indices=True); return a[i[0], i[1]], core
def shade_of(a, p, w, h):
    """how light the cloth is, as much of it as is worn"""
    uv = p.UV - np.floor(p.UV.mean(1, keepdims=True)); m = uv.mean(1); lum = (a.astype(float) / 255 @ [.3, .6, .1])[np.clip(((1 - m[:, 1]) * h).astype(int), 0, h - 1), np.clip((m[:, 0] * w).astype(int), 0, w - 1)]
    t = p.P[p.F]; ar = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1); o = np.argsort(lum); return float(lum[o][np.searchsorted(np.cumsum(ar[o]), ar.sum() / 2)])
def dye(img, s, ref=.5):
    a = np.asarray(img, float)[..., :3] / 255
    if 'color' not in s: return a
    if s.get('plain'): return np.broadcast_to(hexrgb(s['color']), a.shape).copy()
    lum = a @ [.3, .6, .1]; k = s.get('folds', .7); rel = np.clip(lum / max(ref * s.get('ref', 1), .02), .25, 2.2) ** k
    c = hexrgb(s['color']); q = c * rel[..., None]
    if s.get('white'): t = np.clip((lum - .45) * 5, 0, 1)[..., None]; q = q * (1 - t) + a * t
    if s.get('keep'): t = (a.max(-1) - a.min(-1) > .25)[..., None] * s['keep']; q = q * (1 - t) + a * t
    return np.clip(q, 0, 1)
def pack(R, GP, normals, give, gear=()):
    from skin import blur, normal_of, both, tosrgb
    n = R.get('clothes_px', 1024); W, H = n * 2, n
    # tops get half the picture; trousers, shoes and the rest share the other
    boxes = {}; tops = [i for i, (p, _) in enumerate(GP) if p.spec.get('slot', 'top') in ('top', 'full')]; legs = [i for i, (p, _) in enumerate(GP) if p.spec.get('slot') == 'legs']; rest = [i for i in range(len(GP)) if i not in tops and i not in legs]
    for j, i in enumerate(tops): h = H // len(tops); boxes[i] = (0, j * h, n, h)
    w2 = n * 5 // 8
    for j, i in enumerate(legs): h = H // len(legs); boxes[i] = (n, j * h, w2, h)
    for j, i in enumerate(rest): h = H // max(2, len(rest)); boxes[i] = (n + w2, j * h, n - w2, h)
    col, nor = np.zeros((H, W, 3)) + .2, np.zeros((H, W, 3)); nor[..., 2] = 1; P, N, U, WW, F, off = [], [], [], [], [], 0; g = np.random.default_rng(3)
    for i, (p, q) in enumerate(GP):
        x, y, w, h = boxes[i]; pic, _ = filled(p, w, h); ref = shade_of(pic, p, w, h); c = dye(pic, p.spec, ref); lum = pic.astype(float).mean(-1) / 255
        k = p.spec.get('weave', .5); weave = blur(g.normal(size=(h, w)), .8); weave /= weave.std(); c = np.clip(c * (1 + .045 * k * weave[..., None]), 0, 1)
        nn = normal_of(blur(lum, 1.2) * 5 * p.spec.get('relief', 1) + weave * .10 * k, 1.0)
        if p.spec.get('plain'): nn = normal_of(weave * .10 * k, 1.0)
        elif p.nor is not None: m = np.asarray(p.nor.resize((w, h), Image.LANCZOS), float) / 127.5 - 1; m[..., 2] = np.maximum(m[..., 2], .2); nn = both(nn * [.5, .5, 1], m / np.linalg.norm(m, axis=-1, keepdims=True))
        col[y:y + h, x:x + w] = c; nor[y:y + h, x:x + w] = nn
        uv = p.UV - np.floor(p.UV.mean(1, keepdims=True)); uv = np.clip(uv, .001, .999); uv = np.stack([(x + uv[..., 0] * w) / W, 1 - (y + (1 - uv[..., 1]) * h) / H], -1)
        if p.spec.get('keepLegs'):
            # a jacket and trousers in one picture: the legs take their own colour
            leg = p.W[:, [i for i, b in enumerate(R['_bones']) if 'Leg' in b or 'Foot' in b]].sum(1)[p.F].mean(1) > .55; top_y = np.quantile(q[p.F[leg]].mean(1)[:, 1], .98); leg |= (q[p.F].mean(1)[:, 1] < top_y) & (p.W[:, [i for i, b in enumerate(R['_bones']) if 'Hand' in b or 'Arm' in b]].sum(1)[p.F].mean(1) < .1); m = Image.new('L', (W, H)); d_ = ImageDraw.Draw(m)
            for t in uv[leg]: d_.polygon([(a * W, (1 - b) * H) for a, b in t], fill=255, outline=255)
            t = (np.asarray(m, float) / 255)[y:y + h, x:x + w][..., None]; c2 = dye(pic, {**p.spec, 'color': p.spec['keepLegs'], 'white': 0}, ref); col[y:y + h, x:x + w] = c * (1 - t) + c2 * t
        P.append(q); N.append(normals(q, p.F)); U.append(uv); WW.append(p.W); F.append(p.F + off); off += len(q)
    # small things: a swatch of one colour each, with its own shine
    mr = np.zeros((H // 4, W // 4, 3)); mr[..., 1] = .86; sw = 32
    for i, g_ in enumerate(gear):
        x, y = W - sw * (1 + i % 8), H - sw * (1 + i // 8); col[y:y + sw, x:x + sw] = hexrgb(g_['colour']); nor[y:y + sw, x:x + sw] = (0, 0, 1); mr[y // 4:(y + sw) // 4, x // 4:(x + sw) // 4] = (0, g_['rough'], g_['metal'])
        P.append(g_['P']); N.append(normals(g_['P'], g_['F'])); U.append(np.broadcast_to([(x + sw / 2) / W, 1 - (y + sw / 2) / H], (len(g_['F']), 3, 2))); WW.append(g_['W']); F.append(g_['F'] + off); off += len(g_['P'])
    R['_mr'] = tosrgb(mr) if gear else None
    if not P: return []
    give('Clothes', np.concatenate(P), np.concatenate(N), np.concatenate(F), np.concatenate(U), np.concatenate(WW), tosrgb(col), tosrgb(nor * .5 + .5)); return []
