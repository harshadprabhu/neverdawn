"""Build one performer from a Microsoft Rocketbox person (MIT licence), for scripts/build-bands.sh.

    python person.py RECIPE.json ROCKETBOX_ASSETS_DIR OUT.glb

The recipe names the Rocketbox person and the colours of their clothes:
    { "base": "Adults/Male_Adult_11", "top": "#1b1b20", "bottom": "#23262e", "shoes": "#111", "hair": "#2a1c15",
      "height": 1.0, "girth": 1.0, "beard": "#1a1512", "beardFull": 0.6,
      "beardStyle": "chin", "spikes": ["#0c0a0a", "#7d1512"], "earrings": "#c9ccd2" }
`head` puts another person's head on the body (skin matched). `girth` under 1 makes a leaner body (not the head, hands or feet); `beard` paints a short one, `beardFull` how dense, "chin" only a chin beard;
`spikes` swaps the hair for a short spiky cut, some of the front tips in the second colour.
Longer hair, moustaches, hats, glasses, things worn and painted details (`mane`, `face`, `hat`, `glasses`, `phones`, `scarf`,
`towel`, `chain`, `paint`): see looks.py. `skin` deepens (under 1) or lightens the skin, `heavy` fills out the face and neck, `bald` clears
the hair painted on the head, `trim` cuts big hair down to the skull, `hoodUp` dyes a hood that's up with the top, `press` flattens a cap or thick hair that is part of the head's shape, `keep` leaves a shirt lighter
than that (0..255) its own colour under the dyed jacket. `strip` drops the person's own hair strands.
Clothes keep their folds and shading: only the colour changes. Skin is left alone. Bones get
Mixamo-style names, so the band code drives every character the same way. No clips are written:
all performers share one motion file (moves.py).
"""
import bpy, json, os, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import looks
import portrait

recipe_path, assets, out = sys.argv[-3:]
R = json.load(open(recipe_path))
base = R['base']
name = os.path.basename(base)
src = os.path.join(assets, 'Avatars', base)

RENAME = {'Pelvis': 'Hips', 'Spine': 'Spine', 'Spine1': 'Spine1', 'Spine2': 'Spine2', 'Neck': 'Neck', 'Head': 'Head', 'MJaw': 'Jaw'}
for s, side in (('L', 'Left'), ('R', 'Right')):
    RENAME.update({f'{s} Clavicle': f'{side}Shoulder', f'{s} UpperArm': f'{side}Arm', f'{s} Forearm': f'{side}ForeArm', f'{s} Hand': f'{side}Hand',
                   f'{s} Thigh': f'{side}UpLeg', f'{s} Calf': f'{side}Leg', f'{s} Foot': f'{side}Foot', f'{s} Toe0': f'{side}ToeBase'})
    for i, f in enumerate(('Thumb', 'Index', 'Middle', 'Ring', 'Pinky')):
        for k, suffix in enumerate(('', '1', '2')):
            RENAME[f'{s} Finger{i}{suffix}'] = f'{side}Hand{f}{k + 1}'


def load(src=src, name=name, fresh=True):
    if fresh:
        bpy.ops.wm.read_factory_settings(use_empty=True)
    had = set(bpy.data.objects)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.import_scene.fbx(filepath=os.path.join(src, 'Export', name + '.fbx'))
    new = [o for o in bpy.data.objects if o not in had]
    arm = next(o for o in new if o.type == 'ARMATURE')
    meshes = [o for o in new if o.type == 'MESH']
    for o in new:
        if o.type not in ('ARMATURE', 'MESH'):
            bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action='DESELECT')
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    arm.animation_data_clear()
    for o in [arm] + meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    # floor at the origin, metres, no turned or scaled parent
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for b in arm.data.bones:
        short = b.name.replace('Bip01 ', '')
        b.name = RENAME.get(short, 'Face_' + short)
    return arm, meshes


def other_head(arm, mesh, base):
    """another of the people's heads on this body: placed by the neck, the neck carried on down inside the collar"""
    import bmesh
    arm2, (mesh2,) = load(os.path.join(assets, 'Avatars', base), os.path.basename(base), False)
    keep = lambda m, i: ('body' in m.material_slots[i].material.name.lower())
    shift = arm.data.bones['Neck'].head_local - arm2.data.bones['Neck'].head_local
    for m, mine in ((mesh, True), (mesh2, False)):
        bm = bmesh.new()
        bm.from_mesh(m.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if keep(m, f.material_index) != mine], context='FACES')
        if not mine:
            for v in bm.verts:
                v.co += shift
            neck = arm.data.bones['Neck'].head_local
            edge = [e for e in bm.edges if e.is_boundary and all((v.co - neck).length < 0.16 and v.co.z < neck.z + 0.06 for v in e.verts)]
            uv, d = bm.loops.layers.uv.active, bm.verts.layers.deform.verify()
            made = bmesh.ops.extrude_edge_only(bm, edges=edge)['geom']
            for v in (g for g in made if isinstance(g, bmesh.types.BMVert)):
                v.co.x, v.co.y = v.co.x * 0.93, neck.y + (v.co.y - neck.y) * 0.93
                v.co.z -= 0.035
            for f in (g for g in made if isinstance(g, bmesh.types.BMFace)):
                # the new strip shows the skin at the edge it grew from
                for l in f.loops:
                    old = min((q for v in f.verts for q in v.link_loops if q.face not in made), key=lambda q: (q.vert.co.xy - l.vert.co.xy).length, default=None)
                    if old:
                        l[uv].uv = old[uv].uv
        bm.to_mesh(m.data)
        bm.free()
    # the bones of the face go where this head has them
    rest = {b.name: (b.matrix_local.copy(), b.length) for b in arm2.data.bones if b.name == 'Head' or b.name == 'Jaw' or b.name.startswith('Face_')}
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for b in arm.data.edit_bones:
        if b.name in rest:
            m, n = rest[b.name]
            b.use_connect = False
            m.translation += shift
            b.matrix, b.length = m, n
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.select_all(action='DESELECT')
    mesh2.parent = None
    mesh2.modifiers.clear()
    mesh.select_set(True)
    mesh2.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.join()
    bpy.data.objects.remove(arm2)
    # only the slots still in use
    used = sorted({p.material_index for p in mesh.data.polygons})
    mats, index = [mesh.data.materials[i] for i in used], [used.index(p.material_index) for p in mesh.data.polygons]
    mesh.data.materials.clear()
    for m in mats:
        mesh.data.materials.append(m)
    mesh.data.polygons.foreach_set('material_index', index)


def cheek(img, body):
    """the colour of the skin beside the nose"""
    a, (w, h) = np.asarray(img.convert('RGB')).astype(float), img.size
    me = body.mesh.data
    uv = me.uv_layers.active.data
    spots = []
    for p in body.faces:
        c = sum((body.V[i] for i in p.vertices), body.V[0] * 0) / len(p.vertices)
        if 0.022 < abs(c.x) < 0.05 and body.lip.z + 0.012 < c.z < body.eye.z - 0.014 and c.y < body.eye.y + 0.02:
            u = sum((uv[l].uv.copy() for l in p.loop_indices), uv[0].uv * 0) / len(p.loop_indices)
            x, y = int(u.x * w), int((1 - u.y) * h)
            spots.append(np.median(a[max(0, y - 6):y + 7, max(0, x - 6):x + 7].reshape(-1, 3), axis=0))
    return np.median(spots, axis=0)


def hexrgb(h):
    h = h.lstrip('#')
    h = ''.join(c * 2 for c in h) if len(h) == 3 else h
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


def islands(mesh, mat_index):
    """Faces of one material grouped into UV islands."""
    me = mesh.data
    uv = me.uv_layers.active.data
    parent = {}

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    owner = {}
    faces = [p for p in me.polygons if p.material_index == mat_index]
    for p in faces:
        parent[p.index] = p.index
    for p in faces:
        for li in p.loop_indices:
            u = uv[li].uv
            key = (me.loops[li].vertex_index, round(u.x, 4), round(u.y, 4))
            if key in owner:
                parent[find(p.index)] = find(owner[key])
            else:
                owner[key] = p.index
    groups = {}
    for p in faces:
        groups.setdefault(find(p.index), []).append(p)
    return groups.values()


def region_of(mesh, faces):
    """Which garment an island belongs to, by the bones that move it (weighted by area)."""
    names = [g.name for g in mesh.vertex_groups]
    votes = {}
    for p in faces:
        for v in p.vertices:
            for g in mesh.data.vertices[v].groups:
                n = names[g.group]
                r = 'hand' if 'Hand' in n else 'shoes' if 'Foot' in n or 'Toe' in n else 'bottom' if 'Leg' in n else 'top' if 'Arm' in n or 'Shoulder' in n or 'Spine' in n else 'hips' if n == 'Hips' else 'head'
                votes[r] = votes.get(r, 0) + g.weight * p.area
    legs, arms = votes.get('bottom', 0), votes.get('top', 0)
    votes['bottom' if legs > arms else 'top'] = votes.get('bottom' if legs > arms else 'top', 0) + votes.pop('hips', 0)
    return max(votes, key=votes.get)


def skin_of(img, mesh, mat_index):
    """the skin's colour, from the hands"""
    a = np.asarray(img.convert('RGB')).astype(float)
    h, w = a.shape[:2]
    uv, names = mesh.data.uv_layers.active.data, [g.name for g in mesh.vertex_groups]
    im = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(im)
    for p in mesh.data.polygons:
        if p.material_index == mat_index and all(any('Hand' in names[g.group] and g.weight > 0.5 for g in mesh.data.vertices[v].groups) for v in p.vertices):
            d.polygon([(uv[li].uv.x * w, (1 - uv[li].uv.y) * h) for li in p.loop_indices], fill=255)
    m = np.asarray(im) > 0
    return np.median(a[m], axis=0) if m.any() else np.array([205., 160., 135.])


def recolour(img, mesh, mat_index):
    """Dye the clothes: the photo's light and dark stays, the colour is replaced."""
    a = np.asarray(img.convert('RGB')).astype(float)
    h, w = a.shape[:2]
    masks = {}
    uv = mesh.data.uv_layers.active.data
    for faces in islands(mesh, mat_index):
        r = region_of(mesh, faces)
        if r == 'head' and R.get('hoodUp'):
            r = 'top'
        im, d = masks.setdefault(r, (lambda i: (i, ImageDraw.Draw(i)))(Image.new('L', (w, h), 0)))
        for p in faces:
            pts = [((uv[li].uv.x % 1.0001) * w, (1 - uv[li].uv.y % 1.0001) * h) for li in p.loop_indices]
            d.polygon(pts, fill=255, outline=255)
    lum = a @ [0.299, 0.587, 0.114]
    # the skin's own tint, from the faces the finger bones move (an arm and hand can be one island)
    skin = None
    names = [g.name for g in mesh.vertex_groups]
    im = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(im)
    for p in mesh.data.polygons:
        if p.material_index == mat_index and all(any('Hand' in names[g.group] and names[g.group][-1].isdigit() and g.weight > 0.5 for g in mesh.data.vertices[v].groups) for v in p.vertices):
            d.polygon([(uv[li].uv.x * w, (1 - uv[li].uv.y) * h) for li in p.loop_indices], fill=255)
    m = np.asarray(im) > 0
    if m.any():
        skin = np.median(a[m], axis=0)
        skin = skin / skin.sum()
    for part in ('top', 'bottom', 'shoes'):
        if part not in masks or part not in R:
            continue
        # a few pixels past the edge, or the old colour shows along the seams
        m = np.asarray(masks[part][0].filter(ImageFilter.MaxFilter(9 if 'head' not in R else 19))) > 0
        for other, (im2, _) in masks.items():
            if other != part:
                m &= ~(np.asarray(im2) > 0)
        covered = part == 'shoes' or R.get('sleeves') == 'long' if part != 'bottom' else R.get('legs') != 'bare'
        if skin is not None and not covered:
            # bare arms, legs and necks: same tint as the hands (greys and dark cloth are not)
            tint = a / np.maximum(a.sum(axis=2, keepdims=True), 1)
            bare = (np.abs(tint - skin).sum(axis=2) < R.get('legTol' if part == 'bottom' else 'skinTol', 0.075)) & (lum > 60)
            bare = np.asarray(Image.fromarray((bare * 255).astype('uint8')).filter(ImageFilter.MedianFilter(9))) > 127
            m &= ~bare
        if not m.any():
            continue
        if part == 'top' and R.get('keep'):
            # a light shirt under a dark jacket keeps its own colour
            light = np.asarray(Image.fromarray(((lum > R['keep']) * 255).astype('uint8')).filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.MaxFilter(5))) > 0
            m &= ~light
        c = hexrgb(R[part])
        ref = max(np.median(lum[m]), 12)
        shade = lum
        if part == 'top' and R.get('plain'):
            # no print on the shirt: keep the broad folds, drop the picture
            broad = Image.fromarray(np.where(m, lum, ref).clip(0, 255).astype('uint8')).filter(ImageFilter.MedianFilter(5)).resize((w // 16, h // 16), Image.BOX).filter(ImageFilter.MedianFilter(9)).resize((w, h), Image.BICUBIC)
            broad = np.asarray(broad).astype(float)
            shade = broad + np.clip(lum - np.asarray(Image.fromarray(lum.clip(0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(6))), -10, 10)
        k = np.clip(shade / ref, 0, 2.6) ** R.get('contrast', 0.8)
        new = np.clip(c[None, None, :] * k[..., None] + 255 * np.clip(k[..., None] - 1.6, 0, 1) * 0.08, 0, 255)
        soft = np.asarray(Image.fromarray((m * 255).astype('uint8')).resize((w, h))).astype(float)[..., None] / 255
        a = a * (1 - soft) + new * soft
    return Image.fromarray(a.astype('uint8'))


def box(x, r):
    """mean over a square, r pixels each way"""
    for ax in (0, 1):
        c = np.cumsum(np.concatenate([np.zeros_like(x.take([0], ax)), np.pad(x, [(r, r) if k == ax else (0, 0) for k in (0, 1)], 'edge')], ax), ax)
        n = c.shape[ax]
        x = (c.take(range(2 * r + 1, n), ax) - c.take(range(0, n - 2 * r - 1), ax)) / (2 * r + 1)
    return x


def crop_hair(img, mesh, slot, arm):
    """Recolour the short hair that's painted on the head (not the brows or stubble)."""
    w, h = img.size
    mask = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(mask)
    uv = mesh.data.uv_layers.active.data
    eye = arm.matrix_world @ arm.data.bones['Face_LEye'].head_local if 'Face_LEye' in arm.data.bones else None
    zs = [(mesh.matrix_world @ mesh.data.vertices[v].co).z for p in mesh.data.polygons if p.material_index == slot for v in p.vertices]
    top = max(zs)
    line = (eye.z if eye else top - 0.125) + 0.035
    for p in mesh.data.polygons:
        if p.material_index != slot:
            continue
        c = mesh.matrix_world @ p.center
        behind = c.y > (eye.y if eye else -0.08) + 0.07
        temple = abs(c.x) > 0.052 and c.z > line - 0.075
        if c.z > line or temple or (behind and c.z > line - 0.11):
            d.polygon([(uv[l].uv.x * w, (1 - uv[l].uv.y) * h) for l in p.loop_indices], fill=255)
    m = np.asarray(mask.filter(ImageFilter.GaussianBlur(14))).astype(float) / 255
    a = np.asarray(img).astype(float)
    lum = a @ [0.299, 0.587, 0.114]
    inside = lum[m > 0.5]
    skin, dark = np.percentile(inside, 90), np.percentile(inside, 15)
    # hair is what's darker than the forehead
    k = np.clip((skin - 6 - lum) / max(skin - dark, 1) * 1.7, 0, 1) * m
    tone = hexrgb(R['crop'])[None, None] * np.clip(lum / max(dark, 1), 0.4, 1.7)[..., None]
    return Image.fromarray((a * (1 - k[..., None]) + tone * k[..., None]).clip(0, 255).astype('uint8'), 'RGB')


def beard(img, mesh, slot, arm):
    """A short trimmed beard and moustache, painted on: fine hairs over the jaw, chin and upper lip."""
    w, h = img.size
    at = lambda n: arm.matrix_world @ arm.data.bones['Face_' + n].head_local
    lip, low, corner, eye = at('MUpperLip'), at('MBottomLip'), at('LMouthCorner'), at('LEye')
    wide, up = abs(corner.x), eye.z - lip.z
    me, uv = mesh.data, mesh.data.uv_layers.active.data
    step = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1)

    def amount(p):
        # how much beard grows at a point of the face (z up, the face looks towards -y)
        x, z, back = abs(p.x), p.z, p.y - lip.y
        if R.get('beardStyle') == 'chin':
            drop = low.z - z
            half = wide * (0.92 + 0.3 * step(drop, 0.010, 0.026))
            return step(drop, 0.006 + 0.007 * step(x, 0, 0.012), 0.011 + 0.007 * step(x, 0, 0.012)) * step(half - x, -0.003, 0.004) * step(0.045 - back, 0, 0.012)
        jaw = step(back, 0.012, 0.05)                      # towards the ear the edge climbs to the sideburn
        edge = low.z - 0.004 + jaw * up * 0.42
        cheek = step(edge - z, -0.008, 0.016)
        chin = step(low.z - 0.006 - z, 0, 0.008)
        tache = step(lip.z + 0.016 - z, 0, 0.005) * step(z, lip.z + 0.001, lip.z + 0.005) * step(wide + 0.010 - x, 0, 0.008)
        side = step(lip.z + 0.012 - z, 0, 0.008) * step(x, wide + 0.003, wide + 0.011) * step(wide + 0.022 - x, 0, 0.008)
        mouth = step(((x / (wide + 0.004)) ** 2 + ((z - (lip.z + low.z) / 2) / 0.012) ** 2) ** 0.5, 0.95, 1.25)
        neck = step(z, low.z - 0.062, low.z - 0.042) * step(0.105 - back, 0, 0.02)
        return max(max(cheek * max(jaw, step(x, wide, wide + 0.02)), chin, side) * mouth, tache) * neck
    m = np.zeros((h, w))
    for p in me.polygons:
        if p.material_index != slot:
            continue
        v = [amount(mesh.matrix_world @ me.vertices[i].co) for i in p.vertices]
        if max(v) <= 0:
            continue
        # a finer sampling than one value per corner: interpolate the point, then ask
        P = [mesh.matrix_world @ me.vertices[i].co for i in p.vertices]
        U = [(uv[l].uv.x * w, (1 - uv[l].uv.y) * h) for l in p.loop_indices]
        for k in range(1, len(P) - 1):
            (x0, y0), (x1, y1), (x2, y2) = U[0], U[k], U[k + 1]
            den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if abs(den) < 1e-6:
                continue
            for y in range(max(0, int(min(y0, y1, y2))), min(h, int(max(y0, y1, y2)) + 2), 2):
                for x in range(max(0, int(min(x0, x1, x2))), min(w, int(max(x0, x1, x2)) + 2), 2):
                    a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / den
                    b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / den
                    if a > -0.05 and b > -0.05 and a + b < 1.05:
                        m[y:y + 2, x:x + 2] = amount(P[0] * a + P[k] * b + P[k + 1] * (1 - a - b))
    m = np.asarray(Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(w / 340))).astype(float) / 255
    # hairs: short strokes, mostly downwards, thinning out at the edges
    rng = np.random.default_rng(7)
    grain = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(grain)
    ys, xs = np.nonzero(m > 0.05)
    size = w / 2048
    for i in rng.integers(0, len(ys), int(len(ys) / (26 * size * size))):
        x, y, lean = xs[i], ys[i], rng.normal(0, 0.45)
        if rng.random() < m[y, x]:
            n = rng.uniform(7, 15) * size
            d.line([(x, y), (x + np.sin(lean) * n, y + np.cos(lean) * n)], fill=int(rng.uniform(120, 255)), width=max(1, round(1.6 * size)))
    g = np.asarray(grain).astype(float) / 255
    full = R.get('beardFull', 0.6)
    k = (np.clip(g * 0.85 + full * 0.55, 0, 0.92) * m)[..., None]
    a = np.asarray(img).astype(float)
    return Image.fromarray((a * (1 - k) + hexrgb(R['beard'])[None, None] * k).clip(0, 255).astype('uint8'), 'RGB')


def lean(mesh, arm):
    """A leaner (or heavier) body: the torso, arms and legs drawn in towards their own bones."""
    g = R['girth']
    names = [x.name for x in mesh.vertex_groups]
    segs = {}
    for b in arm.data.bones:
        n = b.name
        if n.startswith('Face_') or any(x in n for x in ('Head', 'Neck', 'Hand', 'Foot', 'Toe', 'Jaw')):
            continue
        a, c = arm.matrix_world @ b.head_local, arm.matrix_world @ b.tail_local
        segs[n] = (a, (c - a).normalized())
    inv = mesh.matrix_world.inverted()
    for v in mesh.data.vertices:
        p = mesh.matrix_world @ v.co
        move = p * 0
        for q in v.groups:
            if names[q.group] in segs:
                a, d = segs[names[q.group]]
                off = p - a
                off = off - d * off.dot(d)
                move += off * (g - 1) * q.weight * (0.55 if g > 1 and 'Leg' in names[q.group] else 1)
        v.co = inv @ (p + move)


def spiky(mesh, arm, head_slot, head_img):
    """Short hair worked up into spikes: tapered clumps growing out of the painted scalp, and small hoops in the ears."""
    me, uv = mesh.data, mesh.data.uv_layers.active.data
    M = mesh.matrix_world
    px = np.asarray(head_img).astype(float).mean(axis=2)
    h, w = px.shape
    rng = np.random.default_rng(11)
    eye, top = arm.matrix_world @ arm.data.bones['Face_LEye'].head_local, 0
    roots, area = [], []
    names = [g.name for g in mesh.vertex_groups]
    ears = []
    for p in me.polygons:
        if p.material_index != head_slot:
            continue
        P = [M @ me.vertices[i].co for i in p.vertices]
        U = [uv[l].uv for l in p.loop_indices]
        ears += [q for q in P if eye.z - 0.075 < q.z < eye.z + 0.03 and q.y > eye.y + 0.04]
        c = sum(P, P[0] * 0) / len(P)
        q = sum((u.copy() for u in U), U[0] * 0) / len(U)
        dark = px[min(h - 1, int((1 - q.y) * h)), min(w - 1, int(q.x * w))] < 62
        if dark and c.z > eye.z + 0.022 + 0.012 * np.clip((c.y - eye.y - 0.08) / 0.05, -1, 1) and q.y > 0.5 and not (c.y < eye.y + 0.02 and c.z < eye.z + 0.05):
            roots.append((P, p.normal.copy()))
            area.append(p.area)
            top = max(top, c.z)
    area = np.array(area) / sum(area)
    centre = eye * 0
    centre.y, centre.z = eye.y + 0.085, eye.z + 0.01
    V, F, UV, kind = [], [], [], []
    placed = []
    for k in rng.choice(len(roots), 9000, p=area):
        P, n = roots[k]
        r = rng.dirichlet(np.ones(len(P)))
        root = sum((q * float(t) for q, t in zip(P, r)), P[0] * 0)
        if any((root - o).length < 0.0098 for o in placed):
            continue
        placed.append(root)
        high = np.clip((root.z - eye.z - 0.015) / (top - eye.z - 0.015), 0, 1)          # 0 by the ears, 1 on the crown
        front = np.clip((centre.y - root.y) / 0.09, 0, 1)
        d = (root - centre).normalized() * 0.75 + n * 0.45
        d.z += 0.75 - 0.2 * high
        d += type(d)(rng.normal(0, 0.2, 3))
        d.normalize()
        long = (0.021 + 0.027 * high ** 0.6) * rng.uniform(0.75, 1.3)
        wide = 0.0075 * rng.uniform(0.8, 1.2) * (0.6 + 0.4 * high)
        side = d.cross(type(d)((0.3, 0.2, 1))).normalized()
        other = d.cross(side)
        bend = type(d)(rng.normal(0, 0.12, 3)) * long
        dyed = high > 0.55 and front > 0.15 and rng.random() < 0.3
        turn, base = rng.uniform(0, 6.28), len(V)
        for ring, (t, s) in enumerate(((-0.12, 1.0), (0.4, 0.74), (0.75, 0.36))):
            for j in range(4):
                a = turn + j * np.pi / 2
                V.append(root + d * (long * t) + bend * (t * t) + (side * np.cos(a) + other * np.sin(a) * 0.6) * (wide * s))
        V.append(root + d * long + bend)
        lane = (0.5 if dyed else 0.0) + 0.02 + 0.3 * rng.random()
        T = [(lane + 0.04 * j, max(t, 0.02)) for t in (0.0, 0.4, 0.75) for j in range(5)]
        for ring in range(2):
            for j in range(4):
                a, b = base + ring * 4 + j, base + ring * 4 + (j + 1) % 4
                F.append((a, b, b + 4, a + 4)); UV.append([T[ring * 5 + j], T[ring * 5 + j + 1], T[ring * 5 + j + 6], T[ring * 5 + j + 5]]); kind.append(0)
        for j in range(4):
            F.append((base + 8 + j, base + 8 + (j + 1) % 4, base + 12)); UV.append([T[10 + j], T[11 + j], (lane + 0.08, 0.98)]); kind.append(0)
    print(len(placed), 'spikes')
    if 'earrings' in R:
        far = max(abs(q.x) for q in ears)
        for sgn in (1, -1):
            # the lobe: the lowest of what stands out from the head
            lobe = min((q for q in ears if q.x * sgn > far * 0.8), key=lambda q: q.z)
            c, base, A, B = lobe.copy(), len(V), 14, 5
            c.z -= 0.002
            for i in range(A):
                for j in range(B):
                    a, b = i / A * 6.2832, j / B * 6.2832
                    rr = 0.0056 + 0.0011 * np.cos(b)
                    V.append(c + type(c)((0.0011 * np.sin(b) + sgn * 0.0005, rr * np.cos(a), rr * np.sin(a))))
            for i in range(A):
                for j in range(B):
                    F.append(tuple(base + (x % A) * B + y % B for x, y in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)))); UV.append([(0, 0)] * 4); kind.append(1)
    m = bpy.data.meshes.new('spikes')
    m.from_pydata([tuple(v) for v in V], [], F)
    lay = m.uv_layers.new(name='UVMap')
    for p, u, k in zip(m.polygons, UV, kind):
        p.use_smooth, p.material_index = True, k
        for l, c in zip(p.loop_indices, u):
            lay.data[l].uv = c
    m.validate()
    import bmesh
    bm = bmesh.new(); bm.from_mesh(m); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(m); bm.free()
    # strands along each clump: black, and black running into the dyed colour towards the tip
    W, H = 256, 128
    a = np.zeros((H, W, 3))
    strand = np.repeat(rng.uniform(0.55, 1.7, W)[None], H, 0)
    t = np.linspace(1, 0, H)[:, None]
    dye = np.clip((t - 0.25) / 0.35, 0, 1) * (np.arange(W)[None] >= W / 2)
    a = (hexrgb(R['spikes'][0]) * (1 - dye[..., None]) + hexrgb(R['spikes'][1]) * dye[..., None]) * (strand * (0.55 + 0.6 * t))[..., None]
    path = os.path.join(tempfile.mkdtemp(), 'hair.png')
    Image.fromarray(a.clip(0, 255).astype('uint8'), 'RGB').save(path)
    for label, rough, metal in (('Spikes', 0.5, 0), ('Metal', 0.28, 1)):
        mat = bpy.data.materials.new(label)
        mat.use_nodes = True
        b = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = rough, metal
        if metal:
            b.inputs['Base Color'].default_value = (*((hexrgb(R.get('earrings', '#ccc')) / 255) ** 2.2), 1)
        else:
            t = mat.node_tree.nodes.new('ShaderNodeTexImage')
            t.image = bpy.data.images.load(path)
            t.image.name = 'spikes_color'
            mat.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
        m.materials.append(mat)
    o = bpy.data.objects.new('spikes', m)
    bpy.context.collection.objects.link(o)
    g = o.vertex_groups.new(name='Head')
    g.add(range(len(V)), 1.0, 'REPLACE')
    o.parent = arm
    o.modifiers.new('Armature', 'ARMATURE').object = arm


def main():
    arm, meshes = load()
    if 'head' in R:
        other_head(arm, meshes[0], R['head'])
    if 'girth' in R:
        for mesh in meshes:
            lean(mesh, arm)
    tmp = tempfile.mkdtemp()
    tex = os.path.join(src, 'Textures')
    files = {f.lower(): os.path.join(tex, f) for f in os.listdir(tex)}
    if 'head' in R:
        tex = os.path.join(assets, 'Avatars', R['head'], 'Textures')
        files = {**{f: p for f, p in files.items() if '_body_' in f}, **{f.lower(): os.path.join(tex, f) for f in os.listdir(tex) if '_body_' not in f.lower()}}
    if 'slim' in R:
        looks.slim(meshes[0], arm, R['slim'])
    if R.get('noTail'):
        looks.no_tail(meshes[0], arm)
    if R.get('trim'):
        looks.trim(meshes[0], arm)
    if 'heavy' in R:
        looks.heavy(meshes[0], arm, R['heavy'])
    if R.get('hat', {}).get('kind', 'band') != 'band' or R.get('press'):
        looks.under_hat(meshes[0], arm)
    body = looks.Body(meshes[0], arm)
    for mesh in meshes:
        for i, slot in enumerate(mesh.material_slots):
            mat = slot.material
            key = mat.name.lower().split('.')[0]
            kind = 'head' if 'head' in key else 'opacity' if 'opacity' in key else 'body'
            col = next((p for f, p in files.items() if f.endswith(f'{kind}_color.tga') and (key.split('_')[0] in f or True)), None)
            nor = next((p for f, p in files.items() if f.endswith(f'{kind}_normal.tga')), None)
            img = Image.open(col)
            if kind == 'body':
                if 'head' in R:
                    # hands and arms the colour of the face
                    hand = skin_of(img, mesh, i)
                    img = looks.tone(img, cheek(Image.open(next(p for f, p in files.items() if f.endswith('head_color.tga'))), body) / hand * 0.96, hand)
                if 'skin' in R:
                    img = looks.tone(img, R['skin'], skin_of(img, mesh, i))
                photo = img
                img = recolour(img, mesh, i)
                if 'paint' in R:
                    img = looks.paint_clothes(img, body, i, R['paint'], skin_of(photo, mesh, i))
            elif kind == 'opacity':
                img = img.convert('RGBA')
                if 'hair' in R:
                    a = np.asarray(img).astype(float)
                    lum = a[..., :3] @ [0.299, 0.587, 0.114]
                    ref = max(np.median(lum[a[..., 3] > 128]) if (a[..., 3] > 128).any() else 40, 10)
                    a[..., :3] = np.clip(hexrgb(R['hair'])[None, None] * np.clip(lum / ref, 0, 2.5)[..., None], 0, 255)
                    img = Image.fromarray(a.astype('uint8'), 'RGBA')
                # see-through texels take the colour of the hair next to them, or its edges come out pale
                a = np.asarray(img).astype(float)
                rgb, solid = a[..., :3].copy(), a[..., 3] > 150
                if solid.any():
                    fill = np.where(solid[..., None], rgb, 0)
                    w = solid.astype(float)
                    out_rgb = np.broadcast_to(rgb[solid].mean(0), rgb.shape).copy()
                    for r in (32, 16, 8, 4, 2):
                        blur = lambda x: box(x, r)
                        k = blur(w)
                        near = np.dstack([blur(fill[..., c]) for c in range(3)]) / np.maximum(k, 1e-6)[..., None]
                        out_rgb = np.where((k > 0.02)[..., None], near, out_rgb)
                    a[..., :3] = np.where(solid[..., None], rgb, out_rgb).clip(0, 255)
                    img = Image.fromarray(a.astype('uint8'), 'RGBA')
            else:
                img = img.convert('RGB')
                if os.environ.get('FRONT'):
                    portrait.main_view(img, looks.Map(body, i, *img.size), body, os.environ['FRONT'])
                if 'portrait' in R:
                    bare = img
                    img = portrait.lay(img, looks.Map(body, i, *img.size), body, R['portrait'], crop_hair(bare, mesh, i, arm) if 'crop' in R else None)
                elif 'skin' in R:
                    img = looks.tone(img, R['skin'], cheek(img, body))
                if 'crop' in R and 'portrait' not in R:
                    img = crop_hair(img, mesh, i, arm)
                if 'mane' in R or 'face' in R or R.get('bald'):
                    img = looks.paint_head(img, body, R)
                if 'beard' in R:
                    img = beard(img, mesh, i, arm)
                if 'spikes' in R:
                    spiky(mesh, arm, i, img)
                    # the painted hair underneath: as dark as the spikes, so no scalp shines through
                    a = np.asarray(img).astype(float)
                    hh = a.shape[0]
                    k = np.clip((75 - a.mean(axis=2)) / 30, 0, 1)
                    k[int(hh * 0.46):] = 0
                    k[int(hh * 0.2):, int(hh * 0.3):int(hh * 0.7)] = 0  # (not the brows and nostrils)
                    k = np.asarray(Image.fromarray((k * 255).astype('uint8')).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(6))).astype(float)[..., None] / 255
                    img = Image.fromarray((a * (1 - 0.6 * k)).astype('uint8'), 'RGB')
            mat.use_nodes = True
            nt = mat.node_tree
            nt.nodes.clear()
            bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
            o = nt.nodes.new('ShaderNodeOutputMaterial')
            nt.links.new(bsdf.outputs[0], o.inputs[0])
            bsdf.inputs['Roughness'].default_value = {'body': 0.82, 'head': 0.56, 'opacity': 0.6}[kind]
            bsdf.inputs['Metallic'].default_value = 0

            def node(im, label, noncolor=False):
                p = os.path.join(tmp, label + '.png')
                im.save(p)
                n = nt.nodes.new('ShaderNodeTexImage')
                n.image = bpy.data.images.load(p)
                n.image.name = label
                if noncolor:
                    n.image.colorspace_settings.name = 'Non-Color'
                return n
            c = node(img, f'{kind}_color')
            nt.links.new(c.outputs['Color'], bsdf.inputs['Base Color'])
            if kind == 'opacity':
                nt.links.new(c.outputs['Alpha'], bsdf.inputs['Alpha'])
            if nor and kind != 'opacity':
                n = node(Image.open(nor).convert('RGB'), f'{kind}_normal', True)
                nm = nt.nodes.new('ShaderNodeNormalMap')
                nt.links.new(n.outputs['Color'], nm.inputs['Color'])
                nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
            mat.name = {'body': 'Clothes', 'head': 'Face', 'opacity': 'Hair'}[kind]
    if any(k in R for k in ('mane', 'face', 'hat', 'glasses', 'phones', 'scarf', 'towel', 'bucket', 'chain')):
        looks.wear(body, R)
    if 'spikes' in R or 'mane' in R or R.get('strip'):
        # the old hairstyle's strands go
        import bmesh
        for mesh in meshes:
            gone = {i for i, s in enumerate(mesh.material_slots) if s.material.name.startswith('Hair')}
            bm = bmesh.new()
            bm.from_mesh(mesh.data)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in gone], context='FACES')
            bm.to_mesh(mesh.data)
            bm.free()
    k = R.get('height', 1.0)
    arm.scale = (k, k, k)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_yup=True, export_skins=True, export_tangents=False, export_image_format='AUTO', export_def_bones=False)
    hips = arm.data.bones['Hips'].head_local.z
    print(f'{out}: hips at {hips:.3f} m, {sum(len(m.data.polygons) for m in meshes)} faces, materials {[s.material.name for m in meshes for s in m.material_slots]}')


main()
