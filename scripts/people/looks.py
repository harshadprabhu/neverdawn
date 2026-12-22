"""Hair, beards, hats and things worn, made for a Rocketbox person by person.py.

Everything is modelled or painted here from a few numbers in the recipe; nothing is taken from a photo.
z is up, the face looks towards -y, metres.
"""
import bpy, os, tempfile
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from PIL import Image, ImageDraw, ImageFilter


def rgb(h):
    h = h.lstrip('#')
    h = ''.join(c * 2 for c in h) if len(h) == 3 else h
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


ease = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1)


class Body:
    """Where things are on this person, and the surface to lay hair and cloth on."""
    def __init__(self, mesh, arm):
        self.mesh, self.arm = mesh, arm
        M = mesh.matrix_world
        self.at = lambda n: arm.matrix_world @ arm.data.bones[n].head_local
        self.end = lambda n: arm.matrix_world @ arm.data.bones[n].tail_local
        slots = [s.material.name.lower() for s in mesh.material_slots]
        self.head = next(i for i, n in enumerate(slots) if 'head' in n)
        solid = [p for p in mesh.data.polygons if 'opacity' not in slots[p.material_index]]
        V = [M @ v.co for v in mesh.data.vertices]
        self.V = V
        self.bvh = BVHTree.FromPolygons(V, [tuple(p.vertices) for p in solid])
        used = sorted({i for p in solid for i in p.vertices})
        self.kd = KDTree(len(used))
        for i in used:
            self.kd.insert(V[i], i)
        self.kd.balance()
        self.names = [g.name for g in mesh.vertex_groups]
        self.eye, self.lip = self.at('Face_LEye'), self.at('Face_MUpperLip')
        self.low, self.corner = self.at('Face_MBottomLip'), self.at('Face_LMouthCorner')
        self.faces = [p for p in solid if p.material_index == self.head]
        self.top = max(V[i].z for p in self.faces for i in p.vertices)

    def weights(self, p):
        """how the body moves at the point nearest to p"""
        i = self.kd.find(p)[1]
        return {self.names[g.group]: g.weight for g in self.mesh.data.vertices[i].groups if g.weight > 0.01}

    def out(self, p, gap):
        """p, moved out of the body until it is at least `gap` clear of it"""
        q, n, _, d = self.bvh.find_nearest(p)
        if q is None:
            return p, False
        inside = (p - q).dot(n) < 0
        if inside or d < gap:
            return q + n * gap, True
        return p, False

    def scalp(self, p, recede=0.0, side=0.0):
        """how far above the hairline p is, metres (below it: negative)"""
        y = p.y - self.eye.y
        line = np.interp(y, [0.0, 0.03, 0.055, 0.078, 0.10, 0.125, 0.17], [0.058 + recede, 0.05 + recede, 0.032 + side, 0.004 + side, 0.03 + side, -0.02 + side, -0.07 + side])
        return p.z - self.eye.z - line


    def scalp_line(self, x, y, z):
        """the same for arrays"""
        return z - self.eye.z - np.interp(y - self.eye.y, [0.0, 0.03, 0.055, 0.078, 0.10, 0.125, 0.17], [0.056, 0.05, 0.032, 0.004, 0.03, -0.02, -0.07])


class Kit:
    """Collects the made parts into one mesh with its own materials, moved by the person's bones."""
    def __init__(self, body):
        self.b, self.v, self.f, self.uv, self.k, self.w, self.mats = body, [], [], [], [], [], []

    def material(self, name, colour=None, image=None, rough=0.6, metal=0.0):
        for i, m in enumerate(self.mats):
            if m['name'] == name:
                return i
        self.mats.append(dict(name=name, colour=colour, image=image, rough=rough, metal=metal))
        return len(self.mats) - 1

    def grid(self, rows, mat, uv=None, loop=False, weight=None, thick=0):
        """a sheet through rows of points; weight: a bone name, a function of the point, or None for the nearest skin"""
        base, n = len(self.v), len(rows[0])
        for r in rows:
            for p in r:
                self.v.append(p)
                self.w.append({weight: 1.0} if isinstance(weight, str) else weight(p) if weight else self.b.weights(p))
        for i in range(len(rows) - 1):
            for j in range(n if loop else n - 1):
                a, b = base + i * n + j, base + i * n + (j + 1) % n
                self.f.append((a, b, b + n, a + n))
                u = uv or (lambda i, j: (j / max(1, n - 1), i / (len(rows) - 1)))
                self.uv.append([u(i, j), u(i, j + 1), u(i + 1, j + 1), u(i + 1, j)])
                self.k.append(mat)

    def build(self, name='worn'):
        if not self.v:
            return None
        import bmesh
        m = bpy.data.meshes.new(name)
        m.from_pydata([tuple(v) for v in self.v], [], self.f)
        lay = m.uv_layers.new(name='UVMap')
        for p, u, k in zip(m.polygons, self.uv, self.k):
            p.use_smooth, p.material_index = True, k
            for l, c in zip(p.loop_indices, u):
                lay.data[l].uv = c
        tmp = tempfile.mkdtemp()
        for i, s in enumerate(self.mats):
            mat = bpy.data.materials.new(s['name'])
            mat.use_nodes = True
            b = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
            b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = s['rough'], s['metal']
            if s['image'] is not None:
                path = os.path.join(tmp, f'{i}.png')
                s['image'].save(path)
                t = mat.node_tree.nodes.new('ShaderNodeTexImage')
                t.image = bpy.data.images.load(path)
                t.image.name = s['name'].lower() + '_color'
                mat.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
            else:
                b.inputs['Base Color'].default_value = (*((rgb(s['colour']) / 255) ** 2.2), 1)
            m.materials.append(mat)
        o = bpy.data.objects.new(name, m)
        bpy.context.collection.objects.link(o)
        groups = {}
        for i, w in enumerate(self.w):
            t = sum(w.values()) or 1
            for n, x in w.items():
                (groups.get(n) or groups.setdefault(n, o.vertex_groups.new(name=n))).add([i], x / t, 'REPLACE')
        o.parent = self.b.arm
        o.modifiers.new('Armature', 'ARMATURE').object = self.b.arm
        return o


def strands(colour, tips=None, seed=3, grey=0.0, under=0.55):
    """hair along a lock: v runs root to tip; the right half is the lower, darker layer"""
    rng, W, H = np.random.default_rng(seed), 256, 128
    fine = np.repeat(rng.uniform(0.6, 1.45, W)[None], H, 0)
    t = np.linspace(1, 0, H)[:, None]
    a = np.broadcast_to(rgb(colour), (H, W, 3)).astype(float).copy()
    if tips:
        k = ease(t, 0.35, 0.95)[..., None]
        a = a * (1 - k) + rgb(tips) * k
    if grey:
        a = np.where((np.repeat(rng.random(W)[None], H, 0) < grey)[..., None], a.mean(axis=2, keepdims=True) * 0.5 + 95, a)
    a *= (fine * (0.5 + 0.6 * np.sqrt(t)))[..., None]
    a[:, W // 2:] *= under
    return Image.fromarray(a.clip(0, 255).astype('uint8'), 'RGB')


def lock(kit, mat, path, wide, facing, lane, weight, flat=0.28):
    """one lock of hair along a path: a shallow roof shape, narrowing to its tip"""
    rows, n = [], len(path)
    for i, p in enumerate(path):
        t = i / (n - 1)
        d = (path[min(n - 1, i + 1)] - path[max(0, i - 1)]).normalized()
        out = facing(p)
        side = d.cross(out)
        side = side.normalized() if side.length > 1e-5 else Vector((1, 0, 0))
        out = side.cross(d).normalized()
        w = wide * (0.75 + 0.5 * t if t < 0.5 else 1.0) * (1 - ease(t, 0.62, 1.0) * 0.93)
        rows.append([p - side * w, p + out * w * flat, p + side * w] if flat else [p - side * w, p + side * w])
    kit.grid(rows, mat, uv=lambda i, j: (lane + j * 0.03, i / (n - 1)), weight=weight)


def rope(kit, mat, path, wide, lane, weight, twist=0.02, sides=5, taper=0.55):
    """a dreadlock or a braid along a path: round, with the bumps of its turns"""
    n, rows = len(path), []
    up = Vector((0.31, 0.9, 0.3)).normalized()
    for i, p in enumerate(path):
        t = i / (n - 1)
        d = (path[min(n - 1, i + 1)] - path[max(0, i - 1)]).normalized()
        a = d.cross(up)
        a = a.normalized() if a.length > 1e-4 else Vector((1, 0, 0))
        b = d.cross(a)
        w = wide * (1 - (1 - taper) * t) * (1 + (0.16 if i % 2 else -0.1)) * (0.25 if i == n - 1 else 1)
        rows.append([p + (a * np.cos(q) + b * np.sin(q)) * w for q in np.linspace(0, 2 * np.pi, sides + 1)[:-1]])
    kit.grid(rows, mat, uv=lambda i, j: (lane + j * 0.012, 0.98 - 0.9 * i / (n - 1)), loop=True, weight=weight)


def cornrows(kit, h):
    """braids laid tight along the scalp from the hairline back, then hanging free by `length`"""
    b, n, L = kit.b, h['rows'], h.get('length', 0.1)
    mat = kit.material('Locks', image=strands(h['color'], h.get('tips'), under=0.8), rough=0.75)
    c, wide, chin, neck = Vector((0, b.eye.y + 0.085, b.eye.z + 0.012)), h.get('wide', 0.0062), b.low.z - 0.04, b.at('Neck')
    def fall(p):
        k = float(ease(p.z, neck.z - 0.03, chin))
        return {'Head': k, 'Spine2': 1 - k} if k < 1 else {'Head': 1.0}
    for i in range(n):
        s = (i / (n - 1) * 2 - 1)                             # -1 by one ear, 1 by the other
        path, side = [], s * 1.22                             # how far this row leans over from the middle line
        lo = None
        for q in np.linspace(0, 1, 60):
            a = -1.45 + q * 3.45                              # from the forehead over the top and down the back
            d = Vector((np.sin(side), np.cos(side) * np.sin(a), np.cos(side) * np.cos(a)))
            hit = b.bvh.ray_cast(c + d * 0.3, -d, 0.3)
            if not hit[0]:
                continue
            p = hit[0]
            if b.scalp(p, 0.004) < 0 or p.z < b.eye.z - 0.055:
                if path and p.y > c.y:
                    break
                continue
            if h.get('under') and p.z - b.eye.z > h['under']:
                continue
            path.append(p + hit[1] * wide * 0.35)
        if len(path) < 3:
            continue
        path = path[::2] if len(path) > 26 else path
        p, d, long = path[-1], (path[-1] - path[-2]).normalized(), L * (0.92 + 0.16 * ((i * 7) % 5) / 4)
        step = 0.012
        for k in range(max(1, int(long / step))):
            d = (d * 0.62 + Vector((0.05 * np.sign(s) if abs(s) > 0.3 else 0, 0.02, -0.38))).normalized()
            p = b.out(p + d * step, wide * 1.25)[0]
            path.append(p)
        rope(kit, mat, path, wide, 0.03 + 0.4 * ((i * 5) % 7) / 7, fall)
    return n


def heavy(mesh, arm, k):
    """a heavier face and neck: the cheeks, jaw and neck filled out by k (0.1: some, 0.25: a lot)"""
    M, eye, neck = mesh.matrix_world, arm.matrix_world @ arm.data.bones['Face_LEye'].head_local, arm.matrix_world @ arm.data.bones['Neck'].head_local
    inv, lip = M.inverted(), arm.matrix_world @ arm.data.bones['Face_MBottomLip'].head_local
    names = [g.name for g in mesh.vertex_groups]
    for v in mesh.data.vertices:
        p = M @ v.co
        mine = sum(g.weight for g in v.groups if names[g.group].startswith(('Face_', 'Head', 'Neck', 'Jaw')))
        if mine < 0.05 or p.z > eye.z + 0.01:
            continue
        t = float(ease(eye.z + 0.01 - p.z, 0, 0.075)) * mine
        near = float(ease(abs(p.x), 0.018, 0.05))             # the nose, lips and chin's middle stay
        chin = float(ease(lip.z - 0.012 - p.z, 0, 0.03))
        p.x *= 1 + k * t * near
        p.y -= k * 0.05 * chin * t * float(ease(neck.y + 0.03 - p.y, 0, 0.05))
        p.z -= k * 0.05 * chin * t * float(ease(0.06 - abs(p.x), 0, 0.03))
        if p.y > neck.y:
            p.y += (p.y - neck.y) * k * 0.6 * float(ease(lip.z - p.z, 0, 0.03))
        v.co = inv @ p


def chain(kit, c):
    """a chain round the neck, lying on the chest, with something hanging from it"""
    b = kit.b
    n, drop, wide, r = b.at('Neck'), c.get('drop', 0.2), c.get('wide', 0.072), c.get('size', 0.0042)
    mat = kit.material('Chain', colour=c.get('color', '#d9a93c'), rough=0.28, metal=0.75)
    chest = lambda x, z: next((h[0] for h in [b.bvh.ray_cast(Vector((x, n.y - 0.6, z)), Vector((0, 1, 0)), 0.8)] if h[0]), Vector((x, n.y - 0.1, z)))
    # round the back and over the shoulders: what's under it, from above, just clear of the neck
    def lay(a):
        x, y = np.cos(a) * wide, n.y + 0.012 + np.sin(a) * wide * 0.85
        h = b.bvh.ray_cast(Vector((x, y, n.z + c.get('above', 0.07))), Vector((0, 0, -1)), 0.3)
        return Vector((x, y, h[0].z if h[0] else n.z))
    back = [lay(a) for a in np.linspace(-0.25, np.pi + 0.25, 17)]
    first, last, pts = back[0], back[-1], []
    for t in np.linspace(0, 1, 43)[1:-1]:                     # down one side of the chest and up the other
        x = last.x + (first.x - last.x) * (0.5 - 0.5 * np.cos(np.pi * t))
        z = last.z + (first.z - last.z) * t - drop * np.sin(np.pi * t) ** 0.8
        p = chest(x, z)
        k = float(ease(min(t, 1 - t), 0.0, 0.12))             # off the shoulder smoothly
        p.y = p.y * k + min(p.y, last.y) * (1 - k) if p.y > last.y else p.y
        pts.append(p)
    pts += back
    # evenly spaced, clear of the cloth, and smooth
    line = [pts[0]]
    for p in pts[1:] + pts[:1]:
        gap = (p - line[-1]).length
        for k in range(1, max(1, int(gap / 0.0075)) + 1):
            line.append(line[-1] + (p - line[-1]) * (k / max(1, int(gap / 0.0075))) if k == 1 else p)
    line = line[:-1]
    for _ in range(4):
        line = [(line[i - 1] + line[i] * 2 + line[(i + 1) % len(line)]) / 4 for i in range(len(line))]
        line = [b.out(p, r * 1.1)[0] for p in line]
    N, S, rows = len(line), 6, []
    for i in range(N):
        d = (line[(i + 1) % N] - line[i - 1]).normalized()
        o = b.bvh.find_nearest(line[i])[1]
        s = d.cross(o).normalized()
        w = (1.0, 0.62)[i % 2]                                # the links
        rows.append([line[i] + (s * np.cos(q) * w + o * np.sin(q) * (1.3 - 0.3 * w) * 0.8) * r for q in np.linspace(0, 2 * np.pi, S + 1)[:-1]])
    kit.grid(rows + rows[:1], mat, loop=True)
    kind = c.get('hang')
    if not kind:
        return
    low = min((p for p in line if p.y < n.y), key=lambda p: p.z)
    q = c.get('hangSize', 0.026)
    stone = kit.material('Pendant', colour=c.get('hangColor', c.get('color', '#d9a93c')), rough=0.22, metal=0.7)
    def plate(shape, thick=0.004):
        mid = Vector((0, 0, low.z - max(z for x, z in shape) * q - 0.002))
        face = [Vector((x * q, 0, mid.z + z * q)) for x, z in shape]
        y = min(chest(p.x, p.z).y for p in face) - 0.004
        ring = lambda dy, k: [Vector((p.x * k, y - dy, mid.z + (p.z - mid.z) * k)) for p in face]
        w = b.weights(Vector((0, y, mid.z)))
        kit.grid([ring(-0.001, 1), ring(thick * 0.7, 1), ring(thick, 0.93), ring(thick, 0.02)], stone, loop=True, weight=lambda p: w)
    if kind == 'cross':
        a = 0.26
        plate([(-a, 1.3), (a, 1.3), (a, 0.62), (0.85, 0.62), (0.85, 0.1), (a, 0.1), (a, -1.3), (-a, -1.3), (-a, 0.1), (-0.85, 0.1), (-0.85, 0.62), (-a, 0.62)])
    elif kind == 'disc':
        plate([(np.cos(a), np.sin(a)) for a in np.linspace(0, 2 * np.pi, 21)[:-1]])
    else:                                                    # a dog tag
        plate([(np.sign(np.cos(a)) * abs(np.cos(a)) ** 0.5 * 0.62, np.sign(np.sin(a)) * abs(np.sin(a)) ** 0.5) for a in np.linspace(0, 2 * np.pi, 21)[:-1]], 0.003)


def mane(kit, h):
    """Hair with length: locks grow from the scalp, fall, and lie on the head, neck and shoulders."""
    if h.get('rows'):
        return cornrows(kit, h)
    b, rng = kit.b, np.random.default_rng(h.get('seed', 5))
    L, curl, vol, part = h.get('length', 0.2), h.get('curl', 0), h.get('volume', 0.2), h.get('part', 0.0)
    back, recede, fringe = h.get('back', 0), h.get('recede', 0), h.get('fringe', 0)
    forward = h.get('forward', 0)                             # a short crop, brushed towards the forehead
    if L < 0.035 and not forward:
        return 0                                              # cropped: painted on the scalp (paint_head)
    short = L < 0.07                                          # many thin locks
    cut = h.get('under', 1)                                   # hair only below this height over the eyes (under a hat)
    mat = kit.material('Locks', image=strands(h['color'], h.get('tips'), grey=h.get('grey', 0), under=0.78 if L < 0.07 else 0.55), rough=h.get('rough', 0.68))
    roots, area = [], []
    for p in b.faces:
        c = sum((b.V[i] for i in p.vertices), Vector()) / len(p.vertices)
        s = b.scalp(c, recede)
        shaved = h.get('shaved') and c.x * h['shaved'] > 0.02 and c.z - b.eye.z < 0.085      # one side cropped
        if s > 0 and c.z - b.eye.z < cut and not shaved:
            roots.append(([b.V[i] for i in p.vertices], p.normal.copy()))
            area.append(p.area)
    area = np.array(area) / sum(area)
    mid = Vector((0, b.eye.y + 0.085, b.eye.z + 0.02))
    neck = b.at('Neck')
    chin = b.low.z - 0.04
    count, placed, gap = h.get('count', 680 if short else 240 if curl > 0.3 and L > 0.12 else 300), [], h.get('gap', 0.0072 if short else 0.0118)
    segs = max(3, min(12 if curl > 0.3 or h.get('rope') else 8, round(L / (0.0145 if curl > 0.3 or h.get('rope') else 0.032))))
    if forward:
        segs = 2
    def fall(p):
        k = float(ease(p.z, neck.z - 0.03, chin))
        return {'Head': k, 'Spine2' if 'Spine2' in b.names else 'Spine1': 1 - k} if k < 1 else {'Head': 1.0}
    near = {}                                                 # the roots so far, by place
    cell = lambda q, o=(0, 0, 0): tuple(int(q[i] // gap) + o[i] for i in range(3))
    around = [(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1)]
    for k in rng.choice(len(roots), 9000 if count < 3000 else 40000, p=area):
        if len(placed) >= count:
            break
        P, n = roots[k]
        r = rng.dirichlet(np.ones(len(P)))
        root = sum((q * float(t) for q, t in zip(P, r)), Vector())
        if any((root - o).length < gap for c in around for o in near.get(cell(root, c), ())):
            continue
        placed.append(root)
        near.setdefault(cell(root), []).append(root)
        behind = float(ease(root.y - b.eye.y, 0.09, 0.15))
        sgn = 1 if root.x > part + rng.normal(0, 0.006 + 0.03 * behind) else -1
        front = float(ease(b.eye.y + 0.07 - root.y, 0, 0.06))
        fr = front * fringe if abs(root.x) < 0.055 else 0
        away = Vector((sgn * (0.9 - 0.7 * back) * (1 - 0.45 * front) * (1 - 0.6 * behind), 0.3 + 0.8 * behind + 0.95 * back + 0.5 * front, 0.2 * vol))
        if forward:
            away = Vector((0.35 * sgn * abs(root.x) / 0.07, -1.0, -0.5 * behind - 0.25))
        away -= n * away.dot(n)                            # along the scalp, not through it
        n = Vector((n.x, max(n.y, 0.0) if front and not fr and not forward else n.y, n.z))
        d = (n * (0.12 + 1.5 * vol) + away * (1 - fr) + Vector((0.25 * sgn, -0.55, -0.35)) * fr + Vector(rng.normal(0, 0.10 + 0.12 * curl, 3))).normalized()
        long = L * rng.uniform(0.82, 1.12) * (1 - 0.72 * fr)
        # high roots have further to go before they fall free
        long += 0.05 * float(ease(root.z, b.eye.z + 0.03, b.top)) * min(1, L / 0.15)
        step, layer = long / segs, rng.random()
        free = 0.002 + 0.009 * layer + 0.045 * vol * (0.25 + 0.75 * layer)
        if forward:
            free *= 0.4
        p, path = root - n * 0.004, [root - n * 0.004]
        for i in range(segs):
            t = (i + 1) / segs
            drop = 1 - np.exp(-step / (0.045 + 0.11 * vol + 0.05 * back * (p.z > b.eye.z + 0.03)))
            d = (d * float(1 - drop) + Vector((0, 0, -1)) * float(drop)).normalized()
            q = p + d * step
            q, hit = b.out(q, free * min(1, t * 2.2))
            q.z = min(q.z, b.top + 0.012 + 0.075 * vol)
            if short and back:                                    # combed back: no lock stands up off the hairline
                skin = b.bvh.find_nearest(q)[0]
                if (q - skin).length > 0.012 + 0.2 * vol:
                    q = skin + (q - skin).normalized() * (0.012 + 0.2 * vol)
            if h.get('under') and q.z > b.eye.z + 0.05:           # flat under a hat
                q = b.bvh.find_nearest(q)[0] + n * 0.0005
            # and clear of the face
            if q.y < b.eye.y + 0.05 and q.z < b.eye.z + 0.058 + recede - 0.045 * fr and not forward:
                k = float(ease(b.eye.z + 0.058 + recede - 0.045 * fr - q.z, 0, 0.03))
                q.x = sgn * max(abs(q.x), (0.074 + 0.012 * layer) * k)
                q.y = max(q.y, b.eye.y - 0.012 + (0.05 + 0.014 * layer) * k)
            if hit or (q - p).length > 1e-4:
                d = (d * 0.4 + (q - p).normalized() * 0.6).normalized()
            p = q
            path.append(p)
        if curl:
            ph, turns = rng.uniform(0, 6.28), long / (0.115 - 0.045 * curl)
            pts = []
            for i, q in enumerate(path):
                t = i / segs
                e = (q - mid).normalized()
                s = Vector((0, 0, 1)).cross(e).normalized()
                a = ph + t * turns * 6.28
                amp = (0.003 + 0.0095 * curl) * min(1, t * 2.5)
                pts.append(q + s * (np.cos(a) * amp) + (e * 0.8 + Vector((0, 0, 0.6))) * (np.sin(a) * amp))
            path = pts
        wide = h.get('wide', 0.0050 if short else 0.0095) * rng.uniform(0.8, 1.25)
        if h.get('rope'):
            rope(kit, mat, path, wide, 0.02 + 0.42 * rng.random(), fall)
            continue
        lock(kit, mat, path, wide, lambda q: (q - mid).normalized() if q.z > chin else Vector((q.x, q.y - neck.y, 0.0)).normalized(), 0.02 + 0.36 * rng.random() + (0.5 if layer < 0.35 else 0), fall, 0 if h.get('fine') else 0.28)
    return len(placed)


def tufts(kit, colour, where, length, wide, count, seed=9, lean=None, grey=0, name='Beard'):
    """a beard or moustache with body: short locks on the skin, moved with the lips and jaw"""
    b, rng = kit.b, np.random.default_rng(seed)
    mat = kit.material(name, image=strands(colour, seed=seed, grey=grey), rough=0.65)
    placed, faces = 0, []
    for p in b.faces:
        P = [b.V[i] for i in p.vertices]
        if max(where(q) for q in P + [sum(P, Vector()) / len(P)]) > 0:
            faces.append((P, p.normal.copy(), p.area))
    area = np.array([f[2] for f in faces])
    for k in rng.choice(len(faces), count * 6, p=area / area.sum()):
        P, n, _ = faces[k]
        r = rng.dirichlet(np.ones(len(P)))
        root = sum((q * float(t) for q, t in zip(P, r)), Vector())
        if rng.random() > where(root) or placed >= count:
            continue
        placed += 1
        d = (n * 0.35 + (lean(root) if lean else Vector((0, 0, -1))) + Vector(rng.normal(0, 0.14, 3))).normalized()
        l = length(root) if callable(length) else length
        l *= rng.uniform(0.75, 1.2)
        path = [root - n * 0.001]
        for i in range(2):
            q = path[-1] + d * (l / 2)
            q, _ = b.out(q, 0.0025 + 0.002 * i)
            d = (d + Vector((0, 0, -0.25))).normalized()
            path.append(q)
        w = b.weights(root)
        lock(kit, mat, path, wide * rng.uniform(0.8, 1.2), lambda q: n, 0.02 + 0.4 * rng.random(), lambda q: w, 0.4)


def face_zone(b, style):
    """where a beard of this style grows, 0..1, as a function of a point (numbers or arrays)"""
    lip, low, wide, up = b.lip, b.low, abs(b.corner.x), b.eye.z - b.lip.z

    def f(x, y, z):
        x, back = np.abs(x), y - lip.y
        tache = ease(lip.z + 0.0165 - 0.25 * np.clip(x - 0.008, 0, 1) - z, 0, 0.004) * ease(z, lip.z - 0.0005 - 0.5 * np.clip(x - wide * 0.7, 0, 1), lip.z + 0.003) * ease(wide + 0.013 - x, 0, 0.006) * ease(0.05 - back, 0, 0.01)
        down = ease(lip.z + 0.008 - z, 0, 0.006) * ease(x, wide - 0.001, wide + 0.005) * ease(wide + 0.017 - x, 0, 0.005) * ease(z, low.z - 0.040, low.z - 0.032)
        chin = ease(low.z - 0.007 - z, 0, 0.007) * ease(wide * 1.15 - x, 0, 0.006) * ease(z, low.z - 0.06, low.z - 0.045)
        jaw = ease(back, 0.012, 0.05)
        cheek = ease(low.z - 0.002 + jaw * up * 0.5 - z, -0.006, 0.014) * ease(x, wide - 0.004, wide + 0.012)
        neck = ease(z, low.z - 0.062, low.z - 0.045) * ease(0.108 - back, 0, 0.02)
        k = {'moustache': tache, 'horseshoe': np.maximum(tache, down), 'goatee': np.maximum(np.maximum(tache, down), chin), 'chin': chin,
             'full': np.maximum(np.maximum(tache, down), np.maximum(chin, cheek)) * np.where(z < low.z - 0.03, neck, 1)}[style]
        return k * (z > low.z - 0.075) * (1 if style == 'full' else back < 0.07)
    return f


def beard(kit, spec):
    b = kit.b
    f = face_zone(b, spec['style'])
    where = lambda p: float(f(p.x, p.y, p.z))
    size, wide = spec.get('length', 0.012), abs(b.corner.x)
    lean = lambda p: Vector((np.sign(p.x) * (0.9 if abs(p.x) > 0.004 else 0.2), 0, -0.55)) if p.z > b.lip.z else Vector((0, -0.1, -1))
    length = lambda p: min(size, 0.0095) if p.z > b.lip.z - 0.002 else size * (1.0 if abs(p.x) < wide * 1.3 else 0.55)
    tufts(kit, spec['color'], where, length, spec.get('wide', 0.0019), spec.get('count', 240 if spec['style'] in ('moustache', 'horseshoe') else 460), lean=lean, grey=spec.get('grey', 0))


def around(b, z, a, gap, cy=None):
    """the surface of the head at height z in direction a (0: front), plus a gap"""
    c = Vector((0, b.eye.y + 0.09 if cy is None else cy, z))
    d = Vector((np.sin(a), -np.cos(a), 0))
    hit = b.bvh.ray_cast(c + d * 0.3, -d, 0.3)
    r = (hit[0] - c).length if hit[0] else 0.09
    return c + d * (min(r, 0.125) + gap)


def hat(kit, h):
    b, kind, A = kit.b, h['kind'], 28
    mat = kit.material('Hat', colour=h['color'], rough=0.85)
    ang = [i / A * 2 * np.pi for i in range(A)]
    e, over = b.eye, h.get('over', 0.006)
    if kind == 'band':
        m2 = kit.material('Band', colour=h['color'], rough=0.85)
        w = h.get('wide', 0.035)
        tilt = lambda a: -0.018 * (1 - np.cos(a)) / 2
        kit.grid([[around(b, e.z + 0.056 + tilt(a) + w * t, a, over + 0.002 * np.sin(np.pi * t)) for a in ang] for t in (0, 0.25, 0.5, 0.75, 1)], m2, loop=True, weight='Head')
        if h.get('knot'):                                     # tied at the front, two short ends sticking out
            at = around(b, e.z + 0.058 + w * 0.5, 0.0, over + 0.008)
            kit.grid([[at + Vector((np.cos(a) * np.sin(q) * 0.011, -np.cos(q) * 0.009, np.sin(a) * np.sin(q) * 0.010)) for a in np.linspace(0, 6.2832, 11)[:-1]] for q in np.linspace(0.05, 3.09, 6)], m2, loop=True, weight='Head')
            for s in (-1, 1):
                rows = []
                for t in np.linspace(0, 1, 4):
                    c, k = at + Vector((s * (0.007 + 0.021 * t), -0.004 + 0.006 * t, 0.013 * t)), 0.0045 + 0.0035 * np.sin(t * 2.6)
                    rows.append([c + Vector((0, -0.002 * np.cos(z * 2), z * k)) for z in (-1, -0.3, 0.3, 1)])
                kit.grid(rows + [[p + Vector((0, 0.002, 0)) for p in r] for r in reversed(rows)], m2, weight='Head')
        return
    edge = lambda a: e.z + 0.062 - 0.03 * (1 - np.cos(a)) / 2 + h.get('up', 0)
    rim = [around(b, edge(a), a, over) for a in ang]
    cy = b.eye.y + 0.09
    centre = Vector((0, cy, 0))
    top = b.top + 0.012
    def ring(k, z, scale, fwd=0.0):
        out = []
        for p in rim:
            q = centre + Vector((p.x, p.y - cy, 0)) * scale
            q.y -= fwd
            q.z = p.z * (1 - k) + z * k
            out.append(q)
        return out
    if kind == 'top':
        H = h.get('tall', 0.135)
        brim = [Vector((p.x * s, cy + (p.y - cy) * s, p.z + 0.012 * abs(np.sin(a)) ** 3 * (s - 1) * 2.2 - 0.004 * (s - 1))) for s in (1.46,) for p, a in zip(rim, ang)]
        mid = [Vector((p.x * 1.22, cy + (p.y - cy) * 1.22, p.z)) for p in rim]
        kit.grid([brim, mid, rim, ring(0.5, top + H * 0.3, 1.0), ring(1, top + H * 0.72, 1.05), ring(1, top + H * 0.75, 1.0), ring(1, top + H * 0.752, 0.02)], mat, loop=True, weight='Head')
        kit.grid([ring(0.02, top, 1.012), ring(0.32, top + H * 0.2, 1.018)], kit.material('Trim', colour=h.get('trim', '#777'), rough=0.4, metal=h.get('trimMetal', 0.6)), loop=True, weight='Head')
        return
    if kind == 'flat':
        # a flat cap: low, full at the sides, pulled down over a short peak
        rows = [rim, ring(0.35, top - 0.004, 1.1, 0.006), ring(0.72, top + 0.002, 1.08, 0.012), ring(1, top + 0.006, 0.75, 0.014), ring(1, top + 0.010, 0.4, 0.01), ring(1, top + 0.011, 0.02, 0.008)]
    else:
        s = lambda t: np.sqrt(max(0, 1 - t * t))
        rows = [ring(t, top + 0.004, max(0.02, s(t * 0.999) ** 0.8)) for t in (0, 0.3, 0.55, 0.75, 0.9, 0.98, 1)]
    kit.grid(rows, mat, loop=True, weight='Head')
    if kind in ('cap', 'capback', 'flat'):
        turn = np.pi if kind == 'capback' else 0
        reach = h.get('reach', 0.045 if kind == 'flat' else 0.068)
        arc = np.linspace(-1.05, 1.05, 11)
        inner = [around(b, edge(turn + a), turn + a, over * 0.8) for a in arc]
        outer = [p + Vector((np.sin(turn) + 0.10 * np.sin(turn + a), -np.cos(turn), 0)) * reach * max(0.12, np.cos(a * 1.45)) + Vector((0, 0, -0.014 * np.cos(a * 1.4) if not h.get('curve') else -0.021 - h['curve'] * (a / 0.55) ** 2 * max(0.05, np.cos(a * 1.45)))) for p, a in zip(inner, arc)]
        m2 = kit.material('Peak', colour=h.get('peak', h['color']), rough=0.8)
        lift = Vector((0, 0, 0.004))
        kit.grid([[p + lift for p in inner], [p + lift for p in outer], outer, inner], m2, weight='Head')


def glasses(kit, g):
    b = kit.b
    lens = None if g.get('color') == 'clear' else kit.material('Lens', colour=g.get('color', '#0a0a0c'), rough=0.12, metal=0.2)
    wire = kit.material('Frame', colour=g.get('frame', '#1a1a1c'), rough=0.35, metal=0.6)
    r, e = g.get('size', 0.0235), b.eye
    near = [b.V[i].y for f in b.faces for i in f.vertices if 0.014 < abs(b.V[i].x) < 0.056 and -0.022 < b.V[i].z - e.z < 0.024]
    front = min(near) - 0.0035
    shape = (lambda a: 1.0) if g.get('kind') == 'round' else (lambda a: 1 + 0.16 * abs(np.cos(a)) + 0.10 * max(0, -np.sin(a)))
    for s in (1, -1):
        c = Vector((s * (abs(e.x) + 0.001), front, e.z - 0.002))
        at = lambda a, k: c + Vector((np.cos(a) * r * k * shape(a), 0.010 * (k * np.cos(a) * s) ** 2 * (np.cos(a) * s > 0), np.sin(a) * r * k * shape(a) * 0.92))
        A = [i / 20 * 6.2832 for i in range(20)]
        if g.get('color') != 'clear':
            kit.grid([[at(a, k) - Vector((0, 0.003 * (1 - k * k), 0)) for a in A] for k in (0.02, 0.6, 1.0)], lens, loop=True, weight='Head')
        kit.grid([[at(a, 1.0 + 0.05 * np.cos(q)) + Vector((0, 0.0013 * np.sin(q), 0)) for a in A] for q in np.linspace(0, 6.2832, 5)], wire, loop=True, weight='Head')
        ear = Vector((s * 0.079, e.y + 0.083, e.z + 0.004))
        a, z = c + Vector((s * r * 1.05, 0.008, 0.006)), Vector((0, 0, 0.0022))
        out = Vector((s * 0.0015, 0, 0))
        pts = [a, a + Vector((s * 0.016, 0.018, 0)), ear + Vector((s * 0.004, 0, 0))]
        kit.grid([[p - z for p in pts], [p + z for p in pts], [p + z + out for p in pts], [p - z + out for p in pts], [p - z for p in pts]], wire, weight='Head')
    kit.grid([[Vector((x, front - 0.004 * (1 - (x / 0.012) ** 2), e.z + 0.004 + dz)) for x in np.linspace(-0.012, 0.012, 5)] for dz in (-0.0015, 0.0015)], wire, weight='Head')


def bucket(kit, colour):
    """a round white helmet over the whole head, with crosses for eyes and a big smile"""
    b = kit.b
    W, H = 1024, 512
    im = Image.new('RGB', (W * 2, H * 2), colour)
    d = ImageDraw.Draw(im)
    for s in (-1, 1):                                       # (the middle of the picture is the front)
        x, y, r = W + s * 190, H * 2 * 0.40, 78
        for k in (-1, 1):
            d.line([(x - r, y - k * r), (x + r, y + k * r)], fill='#0b0b0d', width=44)
    d.chord([W - 235, H * 2 * 0.40, W + 235, H * 2 * 0.80], 12, 168, fill='#0b0b0d')
    m = kit.material('Helmet', image=im.resize((W, H), Image.LANCZOS), rough=0.35)
    c, lo, hi, R = Vector((0, b.eye.y + 0.075, 0)), b.low.z - 0.055, b.top + 0.065, 0.152
    A = [i / 40 * 2 * np.pi for i in range(41)]
    ring = lambda r, z: [c + Vector((-np.sin(a) * r, np.cos(a) * r, z)) for a in A]
    prof = [(R * 0.86, lo), (R * 0.97, lo + 0.006), (R, lo + 0.02), (R, (lo + hi) / 2), (R, hi - 0.03), (R * 0.97, hi - 0.012), (R * 0.88, hi - 0.002), (R * 0.4, hi + 0.004), (0.001, hi + 0.004)]
    v = lambda z: min(0.98, max(0.02, 1 - (z - lo) / (hi - lo)))
    kit.grid([ring(r, z) for r, z in prof], m, uv=lambda i, j: (1 - j / 40, 1 - v(prof[i][1])), weight='Head')


def headphones(kit, colour, on='ears'):
    b, e = kit.b, kit.b.eye
    m = kit.material('Phones', colour=colour, rough=0.45, metal=0.1)
    cy, cz, top = e.y + 0.088, e.z - 0.008, b.top + 0.02
    side = max(abs(around(b, e.z + dz, np.pi / 2, 0, cy).x) for dz in (-0.02, 0, 0.02))
    arc = np.linspace(-np.pi / 2, np.pi / 2, 15)
    path = [Vector((np.sin(a) * (side + 0.016), cy, cz + np.cos(a) * (top - cz))) for a in arc]
    kit.grid([[p + Vector((0, y, 0)) + (p - Vector((0, cy, cz))).normalized() * o for p in path] for y, o in ((-0.013, 0), (-0.012, 0.006), (0.012, 0.006), (0.013, 0), (-0.013, 0))], m, weight='Head')
    for s in (1, -1):
        rows = []
        for x, r in ((0.0, 0.034), (0.010, 0.038), (0.024, 0.037), (0.031, 0.028), (0.032, 0.002)):
            rows.append([Vector((s * (side - 0.002 + x), cy + np.cos(a) * r * 0.92, cz + np.sin(a) * r * 1.08)) for a in np.linspace(0, 6.2832, 19)[:-1]])
        kit.grid(rows, m, loop=True, weight='Head')


def scarf(kit, colour, tails=True):
    """a bandana knotted round the neck"""
    b, rng = kit.b, np.random.default_rng(4)
    im = np.broadcast_to(rgb(colour), (128, 256, 3)).astype(float).copy()
    im *= (0.78 + 0.35 * np.abs(np.sin(np.linspace(0, 40, 256))))[None, :, None]
    for _ in range(90):                                     # small white marks, as on a paisley bandana
        x, y = rng.integers(2, 250), rng.integers(2, 122)
        im[y:y + 2, x:x + rng.integers(2, 6)] = 225
    m = kit.material('Scarf', image=Image.fromarray(im.clip(0, 255).astype('uint8'), 'RGB'), rough=0.9)
    n = b.at('Neck')
    cy, A = n.y - 0.005, [i / 26 * 2 * np.pi for i in range(26)]
    rows = []
    for t in np.linspace(0, 2 * np.pi, 8):
        row = []
        for a in A:
            z = n.z + 0.030 - 0.038 * (1 + np.cos(a)) / 2 + 0.014 * np.sin(t)
            p = around(b, z, a, 0.007 + 0.006 * np.cos(t) + 0.002 * np.sin(a * 7 + t), cy)
            row.append(p)
        rows.append(row)
    move = lambda p: {'Neck': 0.6, 'Spine2': 0.4}
    kit.grid(rows, m, loop=True, weight=move)
    knot = around(b, n.z - 0.012, 0.25, 0.016, cy)
    kit.grid([[knot + Vector((np.cos(a) * np.sin(q) * 0.016, np.sin(a) * np.sin(q) * 0.011, np.cos(q) * 0.013)) for a in np.linspace(0, 6.2832, 11)[:-1]] for q in np.linspace(0.05, 3.09, 6)], m, loop=True, weight=move)
    if tails:
        for s, l in ((-1, 0.085), (1, 0.07)):
            rows = []
            for t in np.linspace(0, 1, 5):
                c = knot + Vector((s * 0.022 * t + 0.004, 0, -l * t))
                w = 0.006 + 0.020 * np.sin(min(1, t * 1.3) * 2.2)
                rows.append([b.out(c + Vector((x * w, 0.004 * np.cos(x * 3), 0)), 0.010 + 0.004 * (1 - abs(x)))[0] for x in (-1, -0.4, 0.4, 1)])
            kit.grid(rows, m, weight=move)


def towel(kit, colour):
    """a towel hung round the neck, both ends down the chest"""
    b, rng = kit.b, np.random.default_rng(8)
    im = np.broadcast_to(rgb(colour), (128, 128, 3)).astype(float) * rng.uniform(0.86, 1.03, (128, 128))[..., None]
    m = kit.material('Towel', image=Image.fromarray(im.clip(0, 255).astype('uint8'), 'RGB'), rough=0.95)
    n = b.at('Neck')
    line = [(0.088, -0.30, -0.30), (0.09, -0.30, -0.23), (0.09, -0.28, -0.16), (0.09, -0.24, -0.09), (0.086, -0.15, -0.025), (0.082, -0.06, 0.02), (0.07, 0.03, 0.045), (0.036, 0.10, 0.055)]
    pts = [Vector((x, n.y + y, n.z + z)) for x, y, z in line] + [Vector((0, n.y + 0.12, n.z + 0.058))] + [Vector((-x, n.y + y, n.z + z)) for x, y, z in reversed(line)]
    pts[0].z -= 0.03
    mid = [b.bvh.find_nearest(p)[0] for p in pts]
    rows = []
    for i, c in enumerate(mid):
        d = (mid[min(len(mid) - 1, i + 1)] - mid[max(0, i - 1)]).normalized()
        nrm = b.bvh.find_nearest(pts[i])[1]
        side = d.cross(nrm).normalized()
        w = 0.043 if 3 < i < len(mid) - 4 else 0.05
        row = [b.out(c + nrm * 0.02 + side * (x * w), 0.011 + 0.007 * np.sin(x * 4 + i * 0.9) ** 2)[0] for x in np.linspace(-1, 1, 6)]
        rows.append(row + [p + nrm * 0.006 for p in reversed(row)])
    kit.grid(rows, m, loop=True)


# ---- painting on the skin and clothes textures ---------------------------------------------------
class Map:
    """Which point of the body each texel of a texture shows."""
    def __init__(self, body, slot, w, h, step=2):
        me, uv, V = body.mesh.data, body.mesh.data.uv_layers.active.data, body.V
        W, H = w // step, h // step
        self.size, self.p, self.on = (w, h), np.zeros((H, W, 3)), np.zeros((H, W), bool)
        for f in me.polygons:
            if f.material_index != slot:
                continue
            U = [((uv[l].uv.x % 1.00001) * W, (1 - uv[l].uv.y % 1.00001) * H) for l in f.loop_indices]
            P = [np.array(V[i]) for i in f.vertices]
            for k in range(1, len(P) - 1):
                (x0, y0), (x1, y1), (x2, y2) = U[0], U[k], U[k + 1]
                den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
                if abs(den) < 1e-9:
                    continue
                X, Y = np.meshgrid(np.arange(max(0, int(min(x0, x1, x2)) - 1), min(W, int(max(x0, x1, x2)) + 3)), np.arange(max(0, int(min(y0, y1, y2)) - 1), min(H, int(max(y0, y1, y2)) + 3)))
                a = ((y1 - y2) * (X - x2) + (x2 - x1) * (Y - y2)) / den
                c = ((y2 - y0) * (X - x2) + (x0 - x2) * (Y - y2)) / den
                ok = (a > -0.12) & (c > -0.12) & (a + c < 1.12)
                self.p[Y[ok], X[ok]] = a[ok][:, None] * P[0] + c[ok][:, None] * P[k] + (1 - a - c)[ok][:, None] * P[k + 1]
                self.on[Y[ok], X[ok]] = True

    def mask(self, f, soft=1.2):
        """f(x, y, z) over the whole texture, full size, 0..1"""
        m = np.where(self.on, np.clip(f(self.p[..., 0], self.p[..., 1], self.p[..., 2]), 0, 1), 0)
        im = Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.MaxFilter(3)).resize(self.size, Image.BILINEAR)
        return np.asarray(im.filter(ImageFilter.GaussianBlur(soft))).astype(float) / 255


def tint(a, m, colour, keep=1.0, lo=0.35, hi=1.7):
    """colour the masked part, keeping the photo's folds (keep: how much of their contrast)"""
    lum = a @ [0.299, 0.587, 0.114]
    on = m > 0.5
    if not on.any():
        return a
    ref = max(np.median(lum[on]), 8)
    shade = np.clip(1 + (lum / ref - 1) * keep, lo, hi)
    return a * (1 - m[..., None]) + (rgb(colour) if isinstance(colour, str) else colour) * shade[..., None] * m[..., None]


def along(b, bone, until=None):
    """how far along a limb a point is (0..1 over the bone), or -9 when it isn't on that limb"""
    a, c = np.array(b.at(bone)), np.array(b.at(until) if until else b.end(bone))
    d = c - a
    L = np.linalg.norm(d)
    d = d / L

    def f(x, y, z):
        q = np.stack([x, y, z], -1) - a
        t = q @ d
        r = np.linalg.norm(q - t[..., None] * d, axis=-1)
        return np.where(r < 0.13, t / L, -9)
    return f


def tone(img, k, skin):
    """skin made deeper (k under 1) or lighter, wherever a picture has the colour of the hands; eyes and teeth stay"""
    a = np.asarray(img.convert('RGB')).astype(float)
    s = a.sum(2, keepdims=True)
    near = 1 - ease(np.abs(a / np.maximum(s, 1) - skin / skin.sum()).sum(2), 0.09, 0.15)
    near *= ease(a.max(2) - a.min(2), 10, 22)
    near = np.asarray(Image.fromarray((near * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(img.size[0] / 900))).astype(float)[..., None] / 255
    # deeper skin is redder in the shadows: the blue goes first
    f = k if np.ndim(k) else np.array([k ** 0.86, k, k ** 1.12])
    return Image.fromarray((a * (1 - near) + a * f * near).clip(0, 255).astype('uint8'), 'RGB')


def paint_clothes(img, b, slot, items, skin):
    """wristbands, bare arms or legs, a tie, a waistcoat..: painted on the clothes texture by where they are on the body"""
    a = np.asarray(img.convert('RGB')).astype(float)
    mp = Map(b, slot, img.size[0], img.size[1])
    limb = lambda s, n, u: along(b, s + n, s + u)
    neck, hips = b.at('Neck'), b.at('Hips')
    for it in items:
        what, c = it['what'], it.get('color', '#fff')
        lo, hi = it.get('from', 0), it.get('to', 1)
        if what in ('wrist', 'forearm', 'arm', 'shin', 'thigh', 'foot'):
            bone = {'wrist': ('ForeArm', 'Hand'), 'forearm': ('ForeArm', 'Hand'), 'arm': ('Arm', 'ForeArm'), 'shin': ('Leg', 'Foot'), 'thigh': ('UpLeg', 'Leg'), 'foot': ('Foot', 'ToeBase')}[what]
            sides = {'L': ['Left'], 'R': ['Right']}.get(it.get('side'), ['Left', 'Right'])
            if what == 'wrist':
                lo, hi = it.get('from', 0.72), it.get('to', 0.95)
            f = lambda x, y, z: np.max([(lambda t: ease(t, lo - 0.004, lo + 0.004) * ease(hi - t, -0.004, 0.004))(limb(s, *bone)(x, y, z)) for s in sides], axis=0)
        elif what == 'tie':
            f = lambda x, y, z: (y < neck.y) * ease(neck.z - 0.045 - z, 0, 0.004) * ease(z, neck.z - 0.40, neck.z - 0.39) * ease(0.011 + 0.075 * (neck.z - z) - np.abs(x) - 0.1 * ease(neck.z - 0.36 - z, 0, 0.3), 0, 0.003) * (np.abs(x) < 0.05)
        elif what == 'vee':
            deep, broad = it.get('deep', 0.16), it.get('wide', 0.07)
            f = lambda x, y, z: (y < neck.y) * ease(broad * (1 - (neck.z - z) / deep) - np.abs(x), 0, 0.005) * (z < neck.z + 0.06)
        elif what == 'vest':
            gap = it.get('gap', 0.05)
            f = lambda x, y, z: (np.abs(x) < 0.165) * ease(z, hips.z - 0.02, hips.z - 0.01) * np.where(y < neck.y + 0.02, ease(np.abs(x), gap + 0.25 * np.clip(z - neck.z + 0.2, 0, 1), gap + 0.004 + 0.25 * np.clip(z - neck.z + 0.2, 0, 1)), 1)
        elif what == 'stripes':
            n = it.get('every', 0.05)
            f = lambda x, y, z: (np.abs(x) < 0.5) * (z > hips.z) * ((((z if it.get('across') else x) / n) % 1) < it.get('fill', 0.5))
        elif what == 'suit':
            lum = a @ [0.299, 0.587, 0.114]                # the dark cloth only: the shirt and tie stay
            cloth = np.asarray(Image.fromarray(((lum < 70) * 255).astype('uint8')).filter(ImageFilter.MedianFilter(7)).filter(ImageFilter.MaxFilter(3))).astype(float) / 255
            f = lambda x, y, z: 1.0 * (z > 0.2)
        elif what == 'trunks':
            lum = a @ [0.299, 0.587, 0.114]
            cloth = ((lum < 0.6 * (skin @ [0.299, 0.587, 0.114])) | (a[..., 2] > a[..., 0])).astype(float)
            cloth = np.asarray(Image.fromarray((cloth * 255).astype('uint8')).filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.MaxFilter(7))).astype(float) / 255
            f = lambda x, y, z: (z > hips.z - 0.22) * (z < hips.z + 0.14) * (np.abs(x) < 0.25)
        elif what == 'knit':
            # a heavy knitted sweater: wavy bands of many colours
            C = [rgb(q) for q in it['colors']]
            f = lambda x, y, z: 1.0 * (z > hips.z - 0.09)
            wave = lambda x, y, z: z + 0.016 * np.sin(x * 46 + y * 20) + 0.009 * np.sin(x * 105 - z * 60) + 0.012 * np.sin(y * 38)
            t = mp.mask(lambda x, y, z: ((wave(x, y, z) / it.get('every', 0.034)) % len(C)) / len(C), 0)
            k = mp.mask(f, it.get('soft', 1.2))
            band = (t * len(C)).astype(int) % len(C)
            grain = 0.86 + 0.28 * ((np.indices(band.shape).sum(0) // 5) % 2)
            lum = a @ [0.299, 0.587, 0.114]
            broad = np.asarray(Image.fromarray(lum.clip(0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(24))).astype(float)
            fold = np.clip(lum / np.maximum(broad, 20), 0.6, 1.35)
            new = np.array(C)[band] * (grain * fold)[..., None]
            dyed = rgb(it['over']) / rgb(it['over']).sum()     # only on what was dyed that colour
            on = (k * (1 - ease(np.abs(a / np.maximum(a.sum(2, keepdims=True), 1) - dyed).sum(2), 0.12, 0.2)))[..., None]
            a = a * (1 - on) + new * on
            continue
        elif what == 'chest':
            f = lambda x, y, z: (z > hips.z + lo) * (z < hips.z + hi) * (np.abs(x) < 0.19)
        else:
            raise SystemExit('unknown paint: ' + what)
        m = mp.mask(f, it.get('soft', 1.2))
        if what in ('trunks', 'suit'):
            m = m * cloth
        a = tint(a, m, skin, 0.35, 0.82, 1.08) if c == 'skin' else tint(a, m, c, it.get('keep', 0.9))
    return Image.fromarray(a.clip(0, 255).astype('uint8'), 'RGB')


def paint_head(img, b, R):
    """under the made hair: the scalp in the hair's colour, or a beard's shadow"""
    a = np.asarray(img.convert('RGB')).astype(float)
    mp = Map(b, b.head, img.size[0], img.size[1])
    rng = np.random.default_rng(2)
    noise = np.asarray(Image.fromarray((rng.random((img.size[1] // 2, img.size[0] // 2)) * 255).astype('uint8')).resize(img.size, Image.BILINEAR)).astype(float) / 255
    h = R.get('mane')
    if R.get('bald'):
        # the hair's place in the colour of the forehead
        fore = a[mp.mask(lambda x, y, z: (np.abs(x) < 0.03) * (z > b.eye.z + 0.022) * (z < b.eye.z + 0.04) * (y < b.eye.y + 0.03), 0) > 0.5]
        tone = np.median(fore, axis=0) if len(fore) else a.mean((0, 1))
        m = mp.mask(lambda x, y, z: ease(b.scalp_line(x, y, z), -0.02, 0.0), 5)[..., None]
        a = a * (1 - m) + tone * (0.93 + 0.12 * noise[..., None]) * m
    if h and h.get('rows'):
        # partings: the skin shows a little between the rows
        m = mp.mask(lambda x, y, z: ease(b.scalp_line(x, y, z), -0.002, 0.008), 3)[..., None]
        a = a * (1 - 0.72 * m) + rgb(h['color']) * (0.5 + 0.5 * noise[..., None]) * 0.72 * m
    elif h:
        line = lambda x, y, z: z - b.eye.z - np.interp(y - b.eye.y, [0.0, 0.03, 0.055, 0.078, 0.10, 0.125, 0.17], [0.056 + h.get('recede', 0), 0.05 + h.get('recede', 0), 0.032, 0.0, 0.03, -0.02, -0.07])
        m = mp.mask(lambda x, y, z: ease(line(x, y, z), -0.002, 0.012), 4)
        a = a * (1 - 0.93 * m[..., None]) + rgb(h['color']) * (0.35 + 0.25 * bool(h.get('forward')) + 0.5 * noise[..., None]) * 0.93 * m[..., None]
    for k in ('face', 'face2'):
        f = R.get(k)
        if f:
            z = face_zone(b, f['style'])
            m = mp.mask(z, 2.5) * f.get('paint', 0.9) * (0.6 + 0.55 * noise)
            m = np.clip(m, 0, 0.95)[..., None]
            a = a * (1 - m) + rgb(f['color']) * 0.8 * m
    return Image.fromarray(a.clip(0, 255).astype('uint8'), 'RGB')


def trim(mesh, arm):
    """big hair that's part of the head's shape, cut down to the skull"""
    M, eye = mesh.matrix_world, arm.matrix_world @ arm.data.bones['Face_LEye'].head_local
    inv, c, size = M.inverted(), Vector((0, eye.y + 0.088, eye.z + 0.012)), (0.079, 0.106, 0.108)
    slots = [i for i, s in enumerate(mesh.material_slots) if 'head' in s.material.name.lower()]
    for i in {i for p in mesh.data.polygons if p.material_index in slots for i in p.vertices}:
        q = M @ mesh.data.vertices[i].co
        d = q - c
        k = float(ease(q.z - eye.z, 0.006, 0.02) if q.y < eye.y + 0.115 else ease(q.z - eye.z, -0.075, -0.05))
        r = sum(abs(d[j] / size[j]) ** 2.7 for j in range(3)) ** (1 / 2.7)
        if r > 1 and k:
            mesh.data.vertices[i].co = inv @ (c + d * (1 - k + k / r))


def under_hat(mesh, arm):
    """thick hair that is part of the head's shape, pressed in where a hat will sit"""
    M, e = mesh.matrix_world, arm.matrix_world @ arm.data.bones['Face_LEye'].head_local
    slots = [i for i, s in enumerate(mesh.material_slots) if 'body' not in s.material.name.lower()]
    for i in {i for p in mesh.data.polygons if p.material_index in slots for i in p.vertices}:
        q = M @ mesh.data.vertices[i].co
        if q.z > e.z + 0.035:
            c = Vector((0, e.y + 0.09, e.z + 0.035))
            d = q - c
            r = (d.x / 0.080) ** 2 + (d.y / 0.100) ** 2 + (d.z / 0.088) ** 2
            if r > 1:
                k = float(ease(q.z, e.z + 0.035, e.z + 0.06))
                mesh.data.vertices[i].co = M.inverted() @ (q * (1 - k) + (c + d / np.sqrt(r)) * k)


def slim(mesh, arm, limbs):
    """trouser legs and sleeves drawn in to the size of a bare leg or arm (before they're painted as skin)"""
    for name, (lo, k) in limbs.items():
        bone, until = {'thigh': ('UpLeg', 'Leg'), 'shin': ('Leg', 'Foot'), 'arm': ('Arm', 'ForeArm'), 'forearm': ('ForeArm', 'Hand')}[name]
        for s in ('Left', 'Right'):
            a, c = (arm.matrix_world @ arm.data.bones[s + n].head_local for n in (bone, until))
            d = c - a
            L = d.length
            d.normalize()
            for v in mesh.data.vertices:
                q = mesh.matrix_world @ v.co - a
                t = q.dot(d) / L
                off = q - d * (t * L)
                if lo - 0.06 < t < 1.0 and off.length < 0.16:
                    v.co = mesh.matrix_world.inverted() @ (a + d * (t * L) + off * (1 - (1 - k) * float(ease(t, lo - 0.05, lo + 0.02) * ease(1.02 - t, 0, 0.12))))


def no_tail(mesh, arm):
    """the ponytail some of these people have, pressed flat (it's part of the head's shape)"""
    M, back = mesh.matrix_world, (arm.matrix_world @ arm.data.bones['Face_LEye'].head_local)
    slots = [i for i, s in enumerate(mesh.material_slots) if 'body' not in s.material.name.lower()]
    for i in {i for p in mesh.data.polygons if p.material_index in slots for i in p.vertices}:
        q = M @ mesh.data.vertices[i].co
        lim = back.y + float(np.interp(q.z - back.z, [-0.16, -0.10, -0.03, 0.03], [0.155, 0.150, 0.178, 0.30]))
        if q.y > lim:
            q.y = lim + (q.y - lim) * 0.06
            mesh.data.vertices[i].co = M.inverted() @ q


def wear(body, R):
    """everything modelled that the recipe asks for"""
    kit = Kit(body)
    if 'mane' in R:
        print(mane(kit, R['mane']), 'locks')
    for k in ('face', 'face2'):
        if k in R and R[k].get('length', 0.012) > 0.007:   # (shorter than that it's only painted)
            beard(kit, R[k])
    if 'hat' in R:
        hat(kit, R['hat'])
    if 'bucket' in R:
        bucket(kit, R['bucket'])
    if 'glasses' in R:
        glasses(kit, R['glasses'])
    if 'phones' in R:
        headphones(kit, R['phones'])
    if 'scarf' in R:
        scarf(kit, R['scarf'])
    if 'towel' in R:
        towel(kit, R['towel'])
    if 'chain' in R:
        chain(kit, R['chain'])
    print(sum(len(f) - 2 for f in kit.f), 'triangles worn')
    return kit.build()
