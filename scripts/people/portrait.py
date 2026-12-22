"""
Lifelike skin for a performer: a front picture of an invented person (made with an open image model, see
docs/bands/README.md) laid over the face of our own moving head. The picture is lined up with the head through
face landmarks found in both, so the painted lips, lids and nostrils sit on the ones that move.

  assets-src/faces/<name>.webp   the picture
  assets-src/faces/<name>.json   its landmarks (0..1), and those of the bare head it goes on (metres: x across, z up)

Landmarks: scripts/people/landmarks.py. Used by person.py for recipes with "portrait".
"""
import json
import os
import numpy as np
from PIL import Image

FACES = os.path.join(os.path.dirname(__file__), '..', '..', 'assets-src', 'faces')
PX = 0.0004                       # one pixel of the front view (m)
SIZE = 800


def ease(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, r):
    """a soft blur of a float picture (two box blurs, r pixels each way)"""
    a = np.asarray(a, float)
    for _ in range(2):
        for ax in (0, 1):
            pad = [(r + 1, r) if k == ax else (0, 0) for k in range(a.ndim)]
            c = np.cumsum(np.pad(a, pad, 'edge'), axis=ax)
            n = c.shape[ax]
            a = (np.take(c, range(2 * r + 1, n), ax) - np.take(c, range(0, n - 2 * r - 1), ax)) / (2 * r + 1)
    return a


class Front:
    """the head seen straight from the front, without perspective: what each pixel shows and how far off it is"""
    def __init__(self, mp, img, eye):
        a = np.asarray(img.convert('RGB').resize((mp.on.shape[1], mp.on.shape[0]), Image.LANCZOS)).astype(float)
        self.mid = np.array([0.0, eye.z - 0.03])
        on = mp.on & (mp.p[..., 1] < eye.y + 0.16)
        P, C = mp.p[on], a[on]
        self.rgb, self.depth = np.zeros((SIZE, SIZE, 3)), np.full((SIZE, SIZE), 9.0)
        col, row = self.pixel(P[:, 0], P[:, 2])
        far = np.argsort(-P[:, 1])          # the nearest is painted last
        for dx in (0, 1, -1, 2, -2):
            for dy in (0, 1, -1, 2, -2):
                x, y = np.clip(col + dx, 0, SIZE - 1).astype(int)[far], np.clip(row + dy, 0, SIZE - 1).astype(int)[far]
                near = P[far, 1] < self.depth[y, x] - (0.0 if dx == dy == 0 else 0.0015)
                self.depth[y[near], x[near]] = P[far, 1][near]
                self.rgb[y[near], x[near]] = C[far][near]

    def pixel(self, x, z):
        return (x - self.mid[0]) / PX + SIZE / 2, (self.mid[1] - z) / PX + SIZE / 2

    def place(self, col, row):
        return (np.asarray(col) - SIZE / 2) * PX + self.mid[0], self.mid[1] - (np.asarray(row) - SIZE / 2) * PX


class Warp:
    """a smooth bend of the plane that takes the points `a` to `b` (thin plate, a little loose)"""
    def __init__(self, a, b, loose=1e-6):
        self.a, n = np.asarray(a, float), len(a)
        self.c, self.s = self.a.mean(0), self.a.std()
        q = (self.a - self.c) / self.s
        self.q = q
        L = np.zeros((n + 3, n + 3))
        L[:n, :n] = self.u(q, q) + np.eye(n) * loose * n
        L[:n, n], L[:n, n + 1:], L[n, :n], L[n + 1:, :n] = 1, q, 1, q.T
        self.w = np.linalg.solve(L, np.vstack([b, np.zeros((3, 2))]))

    @staticmethod
    def u(p, q):
        d = ((p[:, None] - q[None]) ** 2).sum(-1)
        return np.where(d > 0, 0.5 * d * np.log(np.maximum(d, 1e-12)), 0)

    def __call__(self, p):
        p = (np.asarray(p, float) - self.c) / self.s
        out = np.empty((len(p), 2))
        for i in range(0, len(p), 20000):
            k = p[i:i + 20000]
            out[i:i + 20000] = np.hstack([self.u(k, self.q), np.ones((len(k), 1)), k]) @ self.w
        return out


def sample(a, xy):
    """colours of a picture between its pixels"""
    h, w = a.shape[:2]
    x, y = np.clip(xy[:, 0], 0, w - 1.001), np.clip(xy[:, 1], 0, h - 1.001)
    i, j = x.astype(int), y.astype(int)
    u, v = (x - i)[:, None], (y - j)[:, None]
    return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v


def lay(img, mp, body, name, cropped=None):
    """the picture's skin on the front of the head, running into the head's own skin at the sides;
    `cropped`: the same head with its short hair dyed, kept where the hair is"""
    lm = json.load(open(os.path.join(FACES, name + '.json')))
    pic = np.asarray(Image.open(os.path.join(FACES, name + '.webp')).convert('RGB')).astype(float)
    h, w = pic.shape[:2]
    to = Warp(np.array(lm['head']), np.array(lm['face']) * [w, h], 2e-5)
    view = Front(mp, img, body.eye)
    H, W = mp.on.shape
    P = mp.p[mp.on]
    col, row = view.pixel(P[:, 0], P[:, 2])
    inside = (col > 2) & (col < SIZE - 3) & (row > 2) & (row < SIZE - 3)
    ahead = view.depth[np.clip(row, 0, SIZE - 1).astype(int), np.clip(col, 0, SIZE - 1).astype(int)]
    seen = inside & (P[:, 1] < ahead + 0.004)
    # how squarely it faces the front, from the depth picture
    d = blur(np.where(view.depth > 5, body.eye.y + 0.12, view.depth), 5)
    gy, gx = np.gradient(d, PX)
    square = (1 / np.sqrt(1 + gx ** 2 + gy ** 2))[np.clip(row, 0, SIZE - 1).astype(int), np.clip(col, 0, SIZE - 1).astype(int)]
    k = seen * ease(square, 0.3, 0.62) * ease(body.eye.y + 0.085 - P[:, 1], 0, 0.02)
    k *= ease(P[:, 2] - body.low.z, -0.06, -0.035)
    # the eyeballs keep their own picture
    for s in (1, -1):
        e = np.array([body.eye.x * s, body.eye.y, body.eye.z])
        r = np.linalg.norm(P - e, axis=1)
        k *= ease(r, 0.0118, 0.0128)
    skin = sample(pic, to(P[:, [0, 2]]))
    K = np.zeros((H, W))
    K[mp.on] = k
    K = blur(K, 2) * mp.on
    new = np.zeros((H, W, 3))
    new[mp.on] = skin
    old = np.asarray(img.convert('RGB').resize((W, H), Image.LANCZOS)).astype(float)
    # the rest of the head takes on the colour of the picture's skin, measured on the cheeks
    x, z = np.abs(mp.p[..., 0]), mp.p[..., 2]
    on = mp.on & (K > 0.8) & (x > 0.02) & (x < 0.05) & (z > body.lip.z + 0.008) & (z < body.eye.z - 0.016)
    gain = np.median(new[on], 0) / np.maximum(np.median(old[on], 0), 1)
    full = np.asarray(img.convert('RGB')).astype(float)
    big = lambda a: np.dstack([np.asarray(Image.fromarray(a[..., c].astype(np.float32), 'F').resize(img.size, Image.BICUBIC)) for c in range(a.shape[2])])
    s = full.sum(2, keepdims=True)
    skinny = ease(full[..., :1] / np.maximum(s, 1), 0.345, 0.37) * ease(s, 120, 240)
    full = full * (1 - skinny) + full * gain * skinny
    k = big(K[..., None]).clip(0, 1)
    if cropped is not None:
        dyed, was = np.asarray(cropped).astype(float), np.asarray(img.convert('RGB')).astype(float)
        up = np.zeros((H, W))                # hair grows over the brows and by the ears only
        up[mp.on] = np.maximum(ease(P[:, 2] - body.eye.z, 0.034, 0.042), ease(np.abs(P[:, 0]), 0.06, 0.066))
        up = big(blur(up, 2)[..., None]).clip(0, 1)
        hair = ease(blur(np.abs(dyed - was).max(2), 2), 10, 40)[..., None] * up
        full = full * (1 - hair) + dyed * hair
        k = k * (1 - hair)
    print(f'portrait {name}: {k.mean():.2f} of the head, skin x {np.round(gain, 2)}')
    return Image.fromarray((full * (1 - k) + big(new) * k).clip(0, 255).astype('uint8'), 'RGB')


def main_view(img, mp, body, path):
    v = Front(mp, img, body.eye)
    Image.fromarray(v.rgb.clip(0, 255).astype('uint8')).save(path)
    json.dump({'mid': v.mid.tolist(), 'px': PX, 'size': SIZE}, open(path + '.json', 'w'))
