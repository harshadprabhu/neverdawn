"""Build one performer from a Microsoft Rocketbox person (MIT licence), for scripts/build-bands.sh.

    python person.py RECIPE.json ROCKETBOX_ASSETS_DIR OUT.glb

The recipe names the Rocketbox person and the colours of their clothes:
    { "base": "Adults/Male_Adult_11", "top": "#1b1b20", "bottom": "#23262e", "shoes": "#111", "hair": "#2a1c15",
      "height": 1.0, "girth": 1.0 }
Clothes keep their folds and shading: only the colour changes. Skin is left alone. Bones get
Mixamo-style names, so the band code drives every character the same way. No clips are written:
all performers share one motion file (moves.py).
"""
import bpy, json, os, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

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


def load():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(src, 'Export', name + '.fbx'))
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    for o in list(bpy.data.objects):
        if o.type not in ('ARMATURE', 'MESH'):
            bpy.data.objects.remove(o)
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


def recolour(img, mesh, mat_index):
    """Dye the clothes: the photo's light and dark stays, the colour is replaced."""
    a = np.asarray(img.convert('RGB')).astype(float)
    h, w = a.shape[:2]
    masks = {}
    uv = mesh.data.uv_layers.active.data
    for faces in islands(mesh, mat_index):
        r = region_of(mesh, faces)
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
        m = np.asarray(masks[part][0].filter(ImageFilter.MaxFilter(9))) > 0
        for other, (im2, _) in masks.items():
            if other != part:
                m &= ~(np.asarray(im2) > 0)
        covered = part == 'shoes' or R.get('sleeves') == 'long' if part != 'bottom' else R.get('legs') != 'bare'
        if skin is not None and not covered:
            # bare arms, legs and necks: same tint as the hands (greys and dark cloth are not)
            tint = a / np.maximum(a.sum(axis=2, keepdims=True), 1)
            bare = (np.abs(tint - skin).sum(axis=2) < R.get('skinTol', 0.075)) & (lum > 60)
            bare = np.asarray(Image.fromarray((bare * 255).astype('uint8')).filter(ImageFilter.MedianFilter(9))) > 127
            m &= ~bare
        if not m.any():
            continue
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


def main():
    arm, meshes = load()
    tmp = tempfile.mkdtemp()
    tex = os.path.join(src, 'Textures')
    files = {f.lower(): os.path.join(tex, f) for f in os.listdir(tex)}
    for mesh in meshes:
        for i, slot in enumerate(mesh.material_slots):
            mat = slot.material
            key = mat.name.lower().split('.')[0]
            kind = 'head' if 'head' in key else 'opacity' if 'opacity' in key else 'body'
            col = next((p for f, p in files.items() if f.endswith(f'{kind}_color.tga') and (key.split('_')[0] in f or True)), None)
            nor = next((p for f, p in files.items() if f.endswith(f'{kind}_normal.tga')), None)
            img = Image.open(col)
            if kind == 'body':
                img = recolour(img, mesh, i)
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
                if 'crop' in R:
                    img = crop_hair(img, mesh, i, arm)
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
    k = R.get('height', 1.0)
    arm.scale = (k, k, k)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_yup=True, export_skins=True, export_tangents=False, export_image_format='AUTO', export_def_bones=False)
    hips = arm.data.bones['Hips'].head_local.z
    print(f'{out}: hips at {hips:.3f} m, {sum(len(m.data.polygons) for m in meshes)} faces, materials {[s.material.name for m in meshes for s in m.material_slots]}')


main()
