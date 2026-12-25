"""Build one performer from nothing but MakeHuman (CC0 output), in Blender: body, face with the 52 expressions, strand hair, clothes,
on Neverdawn's skeleton.   python human.py RECIPE.json OUT.glb      (BLENDER_USER_RESOURCES: where MPFB and its packs are)"""
import bpy, sys, os, json, glob, math, time, io, struct
import numpy as np
from PIL import Image, ImageFilter
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
T0 = time.time()
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.preferences.addon_enable(module='bl_ext.user_default.mpfb')
from bl_ext.user_default.mpfb.services import HumanService, TargetService, LocationService
from bl_ext.user_default.mpfb.entities.clothes.mhclo import Mhclo
import groom
D = LocationService.get_user_data() + '/'
R = json.load(open(sys.argv[-2])); OUT = sys.argv[-1]
REST = json.load(open(HERE + '/rest.json'))
one = lambda k, n, e='mhclo': glob.glob(f'{D}{k}/{n}/*.{e}')[0]
hexrgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float) / 255
gl = lambda a: np.stack([a[..., 0], a[..., 2], -a[..., 1]], -1)  # Blender's axes to glTF's
ease = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

# ---------------------------------------------------------------- the body
m = R['body']
race = m.get('race', [0, 1, 0])
b = HumanService.create_human(macro_detail_dict=dict(gender=m.get('gender', 1.0), age=m.get('age', .6), muscle=m.get('muscle', .6), weight=m.get('weight', .5), proportions=m.get('proportions', .5),
    height=m.get('height', .5), cupsize=m.get('cup', .5), firmness=.6, race=dict(asian=race[0], caucasian=race[1], african=race[2])), feet_on_ground=True, scale=0.1)
# a face of their own: nobody's in particular, every seed another one, and never the same on both sides
def nobody(seed, k=1.0):
    r = np.random.default_rng(seed); out = {}
    for a, c, s in (('nose-hump-incr', 'nose-hump-decr', .5), ('nose-scale-vert-incr', 'nose-scale-vert-decr', .45), ('nose-scale-horiz-incr', 'nose-scale-horiz-decr', .45), ('nose-point-up', 'nose-point-down', .4), ('nose-width2-incr', 'nose-width2-decr', .4), ('nose-scale-depth-incr', 'nose-scale-depth-decr', .4), ('nose-curve-convex', 'nose-curve-concave', .35), ('chin-width-incr', 'chin-width-decr', .45), ('chin-height-incr', 'chin-height-decr', .4), ('chin-prominent-incr', 'chin-prominent-decr', .4), ('chin-bones-incr', 'chin-bones-decr', .5), ('chin-jaw-drop-incr', 'chin-jaw-drop-decr', .35), ('mouth-scale-horiz-incr', 'mouth-scale-horiz-decr', .4), ('mouth-upperlip-volume-incr', 'mouth-upperlip-volume-decr', .45), ('mouth-lowerlip-volume-incr', 'mouth-lowerlip-volume-decr', .45), ('mouth-trans-up', 'mouth-trans-down', .25), ('forehead-scale-vert-incr', 'forehead-scale-vert-decr', .3), ('forehead-temple-incr', 'forehead-temple-decr', .4), ('head-scale-horiz-incr', 'head-scale-horiz-decr', .3), ('head-scale-vert-incr', 'head-scale-vert-decr', .25), ('eyebrows-trans-up', 'eyebrows-trans-down', .4), ('eyebrows-angle-up', 'eyebrows-angle-down', .4), ('*cheek-bones-incr', '*cheek-bones-decr', .55), ('*cheek-volume-incr', '*cheek-volume-decr', .4), ('*eye-scale-incr', '*eye-scale-decr', .3), ('*eye-trans-in', '*eye-trans-out', .25), ('*eye-corner2-up', '*eye-corner2-down', .35), ('*ear-wing-incr', '*ear-wing-decr', .4), ('*ear-scale-incr', '*ear-scale-decr', .3)):
        v = np.clip(r.normal() * .55, -1.2, 1.2) * s * k; out[a if v > 0 else c] = abs(v)
    out[r.choice(['head-oval', 'head-square', 'head-rectangular', 'head-round', 'head-diamond', 'head-invertedtriangular'])] = r.uniform(.15, .5) * k
    for t in r.choice(['asym-brown-1', 'asym-cheek-1', 'asym-ear-2', 'asym-eye-3', 'asym-eye-6', 'asym-jaw-1', 'asym-mouth-1'], 4, replace=False): out[f"{t}-{r.choice(['l', 'r'])}"] = r.uniform(.15, .45)
    return out
for t, v in {**nobody(R.get('seed', 5), R.get('own', 1.0)), **R.get('shape', {})}.items():
    for n in ([t] if not t.startswith('*') else ['l-' + t[1:], 'r-' + t[1:]]):
        f = TargetService.target_full_path(n)
        if f: TargetService.load_target(b, f, weight=v)
        else: print('NO TARGET', n)
rig = HumanService.add_builtin_rig(b, 'mixamo')
TargetService.bake_targets(b)

def points(o):
    c = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', c); return c.reshape(-1, 3)
def weights(o):
    names = [g.name.split(':')[-1] for g in o.vertex_groups]; keep = {i: BONES.index(n) for i, n in enumerate(names) if n in REST and ':' in o.vertex_groups[i].name}
    W = np.zeros((len(o.data.vertices), len(BONES)))
    for v in o.data.vertices:
        for g in v.groups:
            if g.group in keep: W[v.index, keep[g.group]] += g.weight
    s = W.sum(1); W[s < 1e-4, BONES.index('Head')] = 1
    return W / np.maximum(W.sum(1, keepdims=True), 1e-6)
def faces(o):
    """triangles, their corners' uv, and which polygon each came from"""
    me = o.data; me.calc_loop_triangles(); n = len(me.loop_triangles)
    v, l, p = np.empty(n * 3, int), np.empty(n * 3, int), np.empty(n, int)
    me.loop_triangles.foreach_get('vertices', v); me.loop_triangles.foreach_get('loops', l); me.loop_triangles.foreach_get('polygon_index', p)
    uv = np.empty(len(me.loops) * 2); (me.uv_layers.active or me.uv_layers[0]).data.foreach_get('uv', uv)
    return v.reshape(-1, 3), uv.reshape(-1, 2)[l].reshape(-1, 3, 2), p
BONES = list(REST)
B0 = points(b); BW = weights(b); BF, BUV, BPOLY = faces(b)
group = {g.name: g.index for g in b.vertex_groups}
def members(name):
    i = group[name]; return np.array([any(g.group == i and g.weight > .5 for g in v.groups) for v in b.data.vertices])
skin_v = members('body')

# the 52 expressions, as movements of the base mesh's points (MakeHuman's axes to Blender's)
KEEP = [s for s in 'browDownLeft browDownRight browInnerUp browOuterUpLeft browOuterUpRight cheekPuff cheekSquintLeft cheekSquintRight eyeBlinkLeft eyeBlinkRight eyeLookDownLeft eyeLookDownRight eyeLookInLeft eyeLookInRight eyeLookOutLeft eyeLookOutRight eyeLookUpLeft eyeLookUpRight eyeSquintLeft eyeSquintRight eyeWideLeft eyeWideRight jawForward jawLeft jawOpen jawRight mouthClose mouthDimpleLeft mouthDimpleRight mouthFrownLeft mouthFrownRight mouthFunnel mouthLeft mouthLowerDownLeft mouthLowerDownRight mouthPressLeft mouthPressRight mouthPucker mouthRight mouthRollLower mouthRollUpper mouthShrugLower mouthShrugUpper mouthSmileLeft mouthSmileRight mouthStretchLeft mouthStretchRight mouthUpperUpLeft mouthUpperUpRight noseSneerLeft noseSneerRight tongueOut'.split()]
MORPH = {}
size = lambda P: np.linalg.norm(P[members('joint-head')].mean(0) - P[members('joint-neck')].mean(0)) if False else 1.0
for k in KEEP:
    d = np.zeros_like(B0)
    for line in open(f'{D}targets/faceunits/{k}.target'):
        q = line.split()
        if len(q) == 4 and q[0].isdigit(): x, y, z = map(float, q[1:]); d[int(q[0])] = (x * .1, -z * .1, y * .1)
    MORPH[k] = d

# ---------------------------------------------------------------- what they wear and have, fitted by MakeHuman
class Part: pass
def add(kind, name, ty):
    f = one(kind, name); o = HumanService.add_mhclo_asset(f, b, asset_type=ty, subdiv_levels=0, material_type='MAKESKIN')
    p = Part(); p.o, p.name, p.file = o, name, f
    p.P, p.W = points(o), weights(o); p.F, p.UV, p.poly = faces(o)
    img = [n.image for mt in o.data.materials for n in mt.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image]
    path = lambda i: bpy.path.abspath(i.filepath)
    col = [i for i in img if not any(w in i.name.lower() for w in ('norm', 'nrm', 'bump', 'spec', '_n.'))]; nor = [i for i in img if any(w in i.name.lower() for w in ('norm', 'nrm', '_n.'))]
    p.img = Image.open(path(col[0])).convert('RGBA') if col else Image.new('RGBA', (64, 64), (200, 200, 200, 255)); p.nor = Image.open(path(nor[0])).convert('RGB') if nor else None
    c = Mhclo(); c.load(f); p.clo = c
    return p
def thin(p, most):
    """fewer triangles for what has too many; what each point does is what the nearest one before did"""
    if len(p.F) <= most: return p
    from scipy.spatial import cKDTree
    for m_ in list(p.o.modifiers): p.o.modifiers.remove(m_)
    if p.o.data.shape_keys: p.o.shape_key_clear()
    d = p.o.modifiers.new('d', 'DECIMATE'); d.ratio = most / len(p.F); me = p.o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); me.calc_loop_triangles()
    P = np.array([v.co for v in me.vertices]); F = np.array([t.vertices for t in me.loop_triangles]); L = np.array([t.loops for t in me.loop_triangles]); uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uv)
    near = cKDTree(p.P).query(P)[1]; p.near = near; p.P, p.F, p.UV, p.W = P, F, uv.reshape(-1, 2)[L], p.W[near]; return p
def carried(p, d):
    """how a fitted thing moves when the skin under it does"""
    out = np.zeros((len(p.clo.verts), 3))
    if not d.any(): return np.zeros_like(p.P)
    for i, q in p.clo.verts.items(): out[i] = sum(w * d[v] for v, w in zip(q['verts'], q['weights']))
    return out[p.near] if hasattr(p, 'near') else out
eyes = add('eyes', 'high-poly', 'Eyes'); teeth = add('teeth', 'teeth_base', 'Teeth'); tongue = add('tongue', 'tongue01', 'Tongue')
thin(teeth, 1800); lashes = add('eyelashes', R.get('lashes', 'eyelashes01'), 'Eyelashes'); brows = add('eyebrows', R.get('brows', {}).get('kind', 'eyebrow010'), 'Eyebrows')
wear = []
for w in R.get('wear', []):
    p = add('clothes', w['what'], 'Clothes'); p.spec = w; thin(p, w.get('tris', R.get('cloth_tris', 7000))); wear.append(p)
# cloth has its right side out
from scipy.spatial import cKDTree
sk_ = cKDTree(B0[skin_v])
for p in wear:
    c_ = p.P[p.F].mean(1); n_ = np.cross(p.P[p.F[:, 1]] - p.P[p.F[:, 0]], p.P[p.F[:, 2]] - p.P[p.F[:, 0]]); out_ = c_ - B0[skin_v][sk_.query(c_)[1]]
    if (n_ * out_).sum(1).sum() < 0: print('turned', p.spec['what']); p.F, p.UV = p.F[:, ::-1].copy(), p.UV[:, ::-1].copy()
# cut short: shorts out of trousers, a jacket that ends at the hip
for p in wear:
    cut = p.spec.get('cut')
    if cut: c = p.P[p.F].mean(1)[:, 2] / B0[skin_v, 2].max(); ok = (p.P[p.F][:, :, 2] > cut * B0[skin_v, 2].max()).any(1); p.F, p.UV = p.F[ok], p.UV[ok]; j = np.unique(p.F); z = p.P[j]; low = z[:, 2] < cut * B0[skin_v, 2].max(); p.P[j[low], 2] = cut * B0[skin_v, 2].max()
# skin under the clothes is taken away (what MakeHuman says each piece covers)
hidden = np.zeros(len(B0), bool)
for p in wear:
    if p.clo.delverts and not p.spec.get('open'): 
        dv = np.array(p.clo.delverts); dv = dv[(dv < len(B0))]; dv = dv[B0[dv, 2] > (p.spec.get('cut', 0) + .02) * B0[skin_v, 2].max()] if p.spec.get('cut') else dv; hidden[dv] = True
# a face at rest: lids a little down, the mouth at ease, so nobody stares; a full blink still just closes
ease_ = {'eyeBlinkLeft': .13, 'eyeBlinkRight': .13, 'eyeSquintLeft': .18, 'eyeSquintRight': .18, 'mouthSmileLeft': .10, 'mouthSmileRight': .08, 'browInnerUp': .12, 'browOuterUpLeft': .08, 'browOuterUpRight': .08, **R.get('rest', {})}
for k, v in ease_.items():
    if k not in MORPH: continue
    d = MORPH[k] * v; B0 = B0 + d
    for p in (teeth, tongue, lashes, brows): p.P = p.P + carried(p, d)
    if 'Blink' in k: MORPH[k] = MORPH[k] * (1 - v * .9)
# and none shows between a shirt and the belt it hangs over
tops_, legs_ = [p for p in wear if p.spec.get('slot', 'top') == 'top' and not p.spec.get('open')], [p for p in wear if p.spec.get('slot') == 'legs']
if tops_ and legs_: zb = np.percentile(legs_[0].P[:, 2], 99); hidden |= (B0[:, 2] < zb + .012) & (B0[:, 2] > zb - .12) & (np.abs(B0[:, 0]) < .23)
# skin that is under cloth whichever way one looks at it isn't there at all, so it can never come through
Nb_ = np.zeros_like(B0); t_ = B0[BF]; fn_ = np.cross(t_[:, 1] - t_[:, 0], t_[:, 2] - t_[:, 0])
for i in range(3): np.add.at(Nb_, BF[:, i], fn_)
Nb_ /= np.linalg.norm(Nb_, axis=1, keepdims=True) + 1e-9
cl_ = [p for p in wear if p.spec.get('slot', 'top') in ('top', 'legs', 'full', 'under') and not p.spec.get('open')]
if cl_:
    off_ = np.cumsum([0] + [len(p.P) for p in cl_]); tr_ = BVHTree.FromPolygons([Vector(x) for p in cl_ for x in p.P], [tuple(int(k) + int(o) for k in f) for p, o in zip(cl_, off_) for f in p.F])
    for i in np.unique(BF[skin_v[BF].all(1)]):
        if hidden[i] or B0[i, 2] > B0[skin_v, 2].max() * .87: continue
        n_ = Nb_[i]; a_ = np.cross(n_, [0, 0, 1.]); a_ = a_ / (np.linalg.norm(a_) + 1e-9); b_ = np.cross(n_, a_); o_ = B0[i] - n_ * .012
        got_ = sum(tr_.ray_cast(Vector(o_), Vector(d / np.linalg.norm(d)), .10)[0] is not None for d in (n_, n_ + a_ * .9, n_ - a_ * .9, n_ + b_ * .9, n_ - b_ * .9))
        # (round the waistband, where two pieces meet, most of the way will do)
        if got_ == 5 or (got_ >= 3 and tops_ and legs_ and abs(B0[i, 2] - zb) < .11 and abs(B0[i, 0]) < .23): hidden[i] = True
print('made', round(time.time() - T0, 1), 's; height', B0[skin_v, 2].max().round(3))

# ---------------------------------------------------------------- the skeleton: MakeHuman's joints, Neverdawn's way of turning them
J = {x.name.split(':')[1]: np.array(x.head_local) for x in rig.data.bones}
J = {k: gl(v) for k, v in J.items() if k in REST}
r_at, r_rot = {k: np.array(v[1]) for k, v in REST.items()}, {k: np.array(v[2]) for k, v in REST.items()}
nrm = lambda v: v / max(1e-9, np.linalg.norm(v))
def turn(a, c):
    a, c = nrm(a), nrm(c); v, s = np.cross(a, c), a @ c
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + s)
def frame(x, y): x = nrm(x); z = nrm(np.cross(x, y)); return np.stack([x, np.cross(z, x), z], 1)
G = {k: np.eye(3) for k in BONES}
for s in ('Left', 'Right'):
    chain = [('Arm', 'ForeArm'), ('ForeArm', 'Hand'), ('UpLeg', 'Leg'), ('Leg', 'Foot')]
    for a, c in chain:
        par = {'Arm': None, 'ForeArm': 'Arm', 'UpLeg': None, 'Leg': 'UpLeg'}[a]; g = G[s + par] if par else np.eye(3)
        G[s + a] = turn(g @ (J[s + c] - J[s + a]), r_at[s + c] - r_at[s + a]) @ g
    f = lambda at: frame(at[s + 'HandMiddle1'] - at[s + 'Hand'], at[s + 'HandIndex1'] - at[s + 'HandPinky1'])
    G[s + 'Hand'] = f(r_at) @ f(J).T
    # half of what the hand turns about the forearm is the forearm's
    ax = nrm(r_at[s + 'Hand'] - r_at[s + 'ForeArm']); E = G[s + 'Hand'] @ G[s + 'ForeArm'].T
    q = math.atan2(ax @ np.array([E[2, 1] - E[1, 2], E[0, 2] - E[2, 0], E[1, 0] - E[0, 1]]), np.trace(E) - 1); print(s, 'hand turned about the forearm by', round(math.degrees(q)))
    K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); h = q * .5; G[s + 'ForeArm'] = (np.eye(3) + math.sin(h) * K + (1 - math.cos(h)) * K @ K) @ G[s + 'ForeArm']
    for d in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky'):
        for i in (1, 2, 3):
            g = G[f'{s}Hand{d}{i - 1}'] if i > 1 else G[s + 'Hand']
            G[f'{s}Hand{d}{i}'] = turn(g @ (J[f'{s}Hand{d}{i + 1}'] - J[f'{s}Hand{d}{i}']), r_at[f'{s}Hand{d}{i + 1}'] - r_at[f'{s}Hand{d}{i}']) @ g if i < 3 else g
    toe = lambda at: (lambda v: math.atan2(v[0], v[2]))(at[s + 'ToeBase'] - at[s + 'Foot']); y = toe(r_at) - toe(J)
    G[s + 'Foot'] = G[s + 'ToeBase'] = np.array([[math.cos(y), 0, math.sin(y)], [0, 1, 0], [-math.sin(y), 0, math.cos(y)]])
AT = {}
for k in sorted(BONES, key=lambda k: (lambda f: f(f, k))(lambda f, k: 0 if not REST[k][0] else 1 + f(f, REST[k][0]))):
    p = REST[k][0]; AT[k] = J[k].copy() if not p else AT[p] + G[p] @ (J[k] - J[p])
SG = np.stack([G[k] for k in BONES]); SJ = np.stack([J[k] for k in BONES]); SA = np.stack([AT[k] for k in BONES])
def pose(P, W, D=None):
    """from the way MakeHuman stands to the way the show's skeleton does; D: movements (morphs), turned only"""
    M = np.einsum('ij,jkl->ikl', W, SG); 
    if D is not None: return np.einsum('ikl,il->ik', M, gl(D))
    q = gl(P); return np.einsum('ikl,il->ik', M, q) + np.einsum('ij,jk->ik', W, SA - np.einsum('jkl,jl->jk', SG, SJ))
# feet on the floor, in their shoes
low = min([pose(p.P, p.W)[:, 1].min() for p in wear] + [pose(B0, BW)[skin_v, 1].min()])
def stand(P, W): q = pose(P, W); q[:, 1] -= low; return q
SA = SA - np.array([0, 0, 0]); FLOOR = np.array([0, low, 0])

# ---------------------------------------------------------------- pictures
import skin
FM = skin.paint(R, D, one, b, B0, BF, BUV, skin_v)   # {'face': Image, 'faceN':..., 'body':..., 'head': which triangles are the head}
OUTM = []  # name, positions, normals, uv, weights, colours, triangles, morphs, picture, normal picture
def corner_mesh(P, W, F, UV, D=None, smooth=None):
    """one point per (place, uv): what the graphics card wants"""
    key = np.concatenate([F.reshape(-1, 1), np.round(UV.reshape(-1, 2) * 8192).astype(int)], 1)
    u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); v = F.reshape(-1)[first]
    return v, UV.reshape(-1, 2)[first], inv.reshape(-1, 3)
def normals(P, F):
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); N = np.zeros_like(P)
    for i in range(3): np.add.at(N, F[:, i], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)

ALLP, ALLF, off = [], [], 0
def solid(P, F):
    global off
    ALLP.append(P); ALLF.append(F + off); off += len(P)
S = stand(B0, BW); vis = skin_v[BF].all(1) & ~hidden[BF].all(1)
Nskin = normals(S, BF[skin_v[BF].all(1)])
solid(S, BF[vis])
GP = [(p, stand(p.P, p.W)) for p in wear]
for p, q in GP:
    # a cap sits on the head, not above it
    if p.spec['what'] == 'toigo_maga_hat': t_ = S[skin_v, 1].max(); z_ = t_ - .085; k_ = q[:, 1] > z_; q[k_, 1] = z_ + (q[k_, 1] - z_) * (.085 + .012) / max(.02, q[:, 1].max() - z_)
legs = [q for p, q in GP if p.spec.get('slot') == 'legs']
for p, q in GP:
    if p.spec.get('slot', 'top') == 'top' and legs:
        belt = max(np.percentile(l[:, 1], 99) for l in legs); mid_ = np.abs(q[:, 0]) < .26; hem = q[mid_, 1].min(); want = belt - p.spec.get('over', .045)
        if hem > want and not p.spec.get('short'): band_ = p.spec.get('band', .16); k = np.clip((hem + band_ - q[:, 1]) / band_, 0, 1) * mid_; q[:, 1] -= (hem - want) * k
        # and hangs outside them all the way round
        lq = np.concatenate(legs); lq = lq[lq[:, 1] > belt - .30]; ax_ = np.array([0, (np.quantile(lq[:, 2], .02) + np.quantile(lq[:, 2], .98)) / 2]); pol = lambda v: (np.arctan2(v[:, 0] - ax_[0], v[:, 2] - ax_[1]), np.hypot(v[:, 0] - ax_[0], v[:, 2] - ax_[1])); lt, lr = pol(lq); qt, qr = pol(q); gap_ = p.spec.get('gap', .006)
        for i in np.nonzero((q[:, 1] < belt + .03) & mid_)[0]:
            near_ = (np.abs(np.angle(np.exp(1j * (lt - qt[i])))) < .16) & (np.abs(lq[:, 1] - q[i, 1]) < .03)
            if near_.any(): r_ = np.quantile(lr[near_], .96) + gap_; k = max(1, r_ / max(.03, qr[i])) if qr[i] < r_ else 1; q[i, 0] *= k; q[i, 2] = ax_[1] + (q[i, 2] - ax_[1]) * k
        # trousers under a long shirt can't show through it
        if p.spec.get('over', 0) >= .08:
            low_ = q[mid_, 1].min()
            for l, lq in GP:
                if l.spec.get('slot') == 'legs': ok = ~(lq[l.F][..., 1] > low_ + .035).all(1); l.F, l.UV = l.F[ok], l.UV[ok]
# of a shirt under a jacket only what shows in the opening is made, a touch closer to the body
for p, q in GP:
    if p.spec.get('slot') != 'under': continue
    q -= normals(q, p.F) * .004
    over_ = [(t, u) for t, u in GP if t.spec.get('slot', 'top') == 'top']; o_ = np.cumsum([0] + [len(u) for _, u in over_]); tr_ = BVHTree.FromPolygons([Vector(x) for _, u in over_ for x in u], [tuple(int(k) + int(z) for k in f) for (t, _), z in zip(over_, o_) for f in t.F])
    c_ = q[p.F].mean(1); n_ = np.cross(q[p.F[:, 1]] - q[p.F[:, 0]], q[p.F[:, 2]] - q[p.F[:, 0]]); n_ /= np.linalg.norm(n_, axis=1, keepdims=True) + 1e-9; hip_ = max((np.percentile(l[:, 1], 99) for l in legs), default=0); keep = np.zeros(len(c_), bool)
    for i in np.nonzero((c_[:, 1] > hip_ + .12) & (np.abs(c_[:, 0]) < .2))[0]:
        a_ = np.cross(n_[i], [0, 1., 0]); a_ /= np.linalg.norm(a_) + 1e-9; b_ = np.cross(n_[i], a_)
        keep[i] = any(tr_.ray_cast(Vector(c_[i]), Vector(d / np.linalg.norm(d)), .16)[0] is None for d in (n_[i], n_[i] + a_, n_[i] - a_, n_[i] + b_, n_[i] - b_))
    print('shirt under', int(keep.sum()), 'of', len(keep)); p.F, p.UV = p.F[keep], p.UV[keep]
for p, q in GP: solid(q, p.F)
body_tree = BVHTree.FromPolygons([Vector(x) for x in np.concatenate(ALLP)], [tuple(map(int, f)) for f in np.concatenate(ALLF)])

HEAD = FM['head']
def give(name, P, N, F, UV, W, img, nor=None, D=None, col=None, rough=None):
    v, uv, tri = corner_mesh(P, W, F, UV)
    OUTM.append(dict(name=name, P=P[v], N=N[v], uv=uv, W=W[v], F=tri, img=img, nor=nor, rough=rough, D={k: x[v] for k, x in (D or {}).items()}, C=None if col is None else col[v]))
BD = {k: pose(None, BW, d) for k, d in MORPH.items()}
fh, fb = vis & HEAD, vis & ~HEAD
CF = np.ones((len(S), 3)); inmouth = FM['uv_face'][fh][..., 1].mean(1) < .125; CF[np.setdiff1d(BF[fh][inmouth], BF[fh][~inmouth])] = .16
give('Face', S, Nskin, BF[fh], FM['uv_face'][fh], BW, FM['face'], FM['faceN'], BD, CF)
if fb.any(): give('Skin', S, Nskin, BF[fb], FM['uv_body'][fb], BW, FM['body'], FM['bodyN'])

# eyes, teeth and tongue share a picture
EY = stand(eyes.P, eyes.W); mid = {}
eyD = {k: np.zeros_like(EY) for k in KEEP if k.startswith('eyeLook')}
for s, side in (('Left', EY[:, 0] > 0), ('Right', EY[:, 0] < 0)):
    c = (EY[side].max(0) + EY[side].min(0)) / 2; mid[s] = c
    for way, (ax, a) in dict(Up=((1, 0, 0), -.5), Down=((1, 0, 0), .5), Out=((0, 1, 0), .5 if s == 'Left' else -.5), In=((0, 1, 0), -.5 if s == 'Left' else .5)).items():
        ax = np.array(ax, float); q = EY[side] - c; eyD[f'eyeLook{way}{s}'][side] = np.cross(ax, q) * math.sin(a) + np.outer(q @ ax, ax) * (1 - math.cos(a)) + q * (math.cos(a) - 1)
inner = Image.new('RGB', (1024, 512)); wet = []
def shelf(p, box, img):
    x, y, w, h = box; inner.paste(img.convert('RGB').resize((w, h), Image.LANCZOS), (x, y)); uv = p.UV.copy(); uv[..., 0] = (x + np.clip(uv[..., 0], 0, 1) * w) / 1024; uv[..., 1] = 1 - (y + np.clip(1 - uv[..., 1], 0, 1) * h) / 512; return uv
eye_img = skin.eye(R.get('eyes', '#5b4632'), eyes.img)
clear = np.asarray(eyes.img.convert('RGBA').resize((512, 512)))[..., 3]
cu = eyes.UV.mean(1); a = clear[np.clip(((1 - cu[:, 1]) * 511).astype(int), 0, 511), np.clip((cu[:, 0] * 511).astype(int), 0, 511)]
ef = eyes.F[a > 128] if (a > 128).any() else eyes.F
uv_e = shelf(eyes, (0, 0, 512, 512), eye_img)[a > 128 if (a > 128).any() else slice(None)]
TP, TG = stand(teeth.P, teeth.W), stand(tongue.P, tongue.W)
def enamel(p):
    """teeth the colour of teeth, and no black from between them in the picture"""
    from scipy.ndimage import distance_transform_edt, binary_erosion
    a = np.asarray(p.img.convert('RGB').resize((1024, 640), Image.LANCZOS), float) / 255; on = binary_erosion(a.max(-1) > .16, iterations=2); i = distance_transform_edt(~on, return_distances=False, return_indices=True); a = a[i[0], i[1]]
    white = np.clip(1 - (a[..., 0] - a[..., 1]) / .16, 0, 1)[..., None]; lum = a.mean(-1, keepdims=True); tooth = np.clip(.62 + .42 * lum, 0, .93) * np.array([.97, .92, .82]); gum = a * [.86, .74, .74]
    return Image.fromarray((np.clip(tooth * white + gum * (1 - white), 0, 1) * 255).astype('uint8'))
# the mouth is dark further in
zf = TP[:, 2].max(); deep = lambda q, k: k * np.clip(1 - (zf - q[:, 2]) / .042, .06, 1) ** 1.3
C3 = np.repeat(np.concatenate([np.ones(len(EY)), deep(TP, .95), deep(TG, .62)])[:, None], 3, 1)
P3 = np.concatenate([EY, TP, TG]); F3 = np.concatenate([ef, teeth.F + len(EY), tongue.F + len(EY) + len(TP)])
U3 = np.concatenate([uv_e, shelf(teeth, (512, 0, 512, 320), enamel(teeth)), shelf(tongue, (512, 320, 256, 192), tongue.img)])
W3 = np.concatenate([eyes.W, teeth.W, tongue.W]); D3 = {}
# two rows of teeth, each as solid as it is: the upper one stays with the skull, the lower one and the tongue go where the chin goes
lab = np.arange(len(TP))
while True:
    m_ = lab.copy(); np.minimum.at(m_, teeth.F.ravel(), np.repeat(lab[teeth.F].min(1), 3)); m_ = m_[m_]
    if (m_ == lab).all(): break
    lab = m_
parts_ = np.unique(lab); mid3 = np.array([TP[lab == p].mean(0) for p in parts_]); one_ = np.array([np.ptp(TP[lab == p][:, 0]) < .02 for p in parts_]); best_ = (-1, 0, 0)
for tilt in np.linspace(-.45, .1, 23):  # the rows slope towards the back
    o_ = np.sort((mid3[:, 1] - tilt * mid3[:, 2])[one_]); i_ = len(o_) // 2 - 1; g_ = o_[i_ + 1] - o_[i_]
    if g_ > best_[0]: best_ = (g_, tilt, (o_[i_] + o_[i_ + 1]) / 2)
side_ = np.where(one_[np.searchsorted(parts_, lab)], (mid3[:, 1] - best_[1] * mid3[:, 2])[np.searchsorted(parts_, lab)], TP[:, 1] - best_[1] * TP[:, 2]); lower = side_ < best_[2]; line = best_[2] + best_[1] * zf  # (the gums are one piece: cut between the rows)
TP[~lower, 1] -= .0016; P3[len(EY):len(EY) + len(TP)] = TP
chin = np.unique(BF[fh]); chin = chin[(S[chin, 1] < line - .022) & (S[chin, 1] > line - .055) & (np.abs(S[chin, 0]) < .022) & (S[chin, 2] > zf - .012)]
print('teeth', len(parts_), 'parts,', int(lower.sum()), 'of', len(TP), 'points below; gap', round(best_[0] * 1000, 1), 'tilt', round(best_[1], 2), 'chin', len(chin))
def follow(P, d):
    """P moved as the chin turns and shifts"""
    A_, B_ = S[chin], S[chin] + d[chin]; a0, b0 = A_.mean(0), B_.mean(0); u, _, vt = np.linalg.svd((A_ - a0).T @ (B_ - b0)); r_ = vt.T @ np.diag([1, 1, np.sign(np.linalg.det(vt.T @ u.T))]) @ u.T; return (P - a0) @ r_.T + b0 - P
for k in KEEP:
    jaw = k.startswith('jaw') and len(chin) > 5; te, to = np.zeros_like(TP), np.zeros_like(TG)
    if jaw: te[lower] = follow(TP[lower], BD[k]); to = follow(TG, BD[k])
    elif k.startswith('tongue'): to = pose(None, tongue.W, carried(tongue, MORPH[k]))
    D3[k] = np.concatenate([eyD.get(k, np.zeros_like(EY)), te, to])
give('Eyes', P3, normals(P3, F3), F3, U3, W3, inner, None, D3, C3)

# what they wear on the head and round the neck
from gear import Gear
A3 = {k: SA[i] - [0, low, 0] for i, k in enumerate(BONES)}; GR = Gear(BONES, S, Nskin, BW, BF, fh, body_tree, mid, AT, A3); under_hat = None
for name, a in R.get('gear', []):
    getattr(GR, name)(*a.get('args', []), **{k: v for k, v in a.items() if k != 'args'})
    if name in ('beanie', 'tophat', 'bucket'): under_hat = lambda at: at[:, 1] < mid['Left'][1] + .030 + .25 * (at[:, 2] - mid['Left'][2] + .09)
caps = [q for p, q in GP if p.spec.get('slot') == 'hat']
if caps: tt = BVHTree.FromPolygons([Vector(x) for x in caps[0]], [tuple(map(int, f)) for f in next(p for p, q in GP if p.spec.get('slot') == 'hat').F]); under_hat = lambda at: np.array([tt.ray_cast(Vector(x), Vector((0, 1, 0)), .25)[0] is None or x[1] < mid['Left'][1] + .015 for x in at])
# hair: every strand grown from the scalp
hair = groom.grow(R, S, Nskin, BW, BF, BUV, fh, body_tree, D, BD, BONES, (brows, stand(brows.P, brows.W), {k: pose(None, brows.W, carried(brows, MORPH[k])) for k in KEEP}), (lashes, stand(lashes.P, lashes.W), {k: pose(None, lashes.W, carried(lashes, MORPH[k])) for k in KEEP}), mid, under_hat)
OUTM += hair

# clothes: one picture for all of them
import cloth
R['_bones'] = BONES; OUTM += cloth.pack(R, GP, normals, give, GR.parts)
for o in OUTM:
    if o['name'] == 'Clothes': o['mr'] = R.get('_mr')

# soft contact shade, from rays off the resting body
def shade(o):
    rng = np.random.default_rng(1); n = 40; d = rng.normal(size=(n, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); out = np.ones(len(o['P']))
    for i, (p, q) in enumerate(zip(o['P'], o['N'])):
        w = d * np.sign(d @ q)[:, None]; w = w + q * .35; w /= np.linalg.norm(w, axis=1, keepdims=True); at = Vector(p + q * .0025); s = 0
        for r in w: 
            hit = body_tree.ray_cast(at, Vector(r), .22)
            if hit[0] is not None: s += 1 - (hit[3] / .22) ** .6
        out[i] = 1 - s / n
    return out
for o in OUTM:
    if o['name'] in ('Face', 'Skin', 'Clothes', 'Eyes'):
        a = shade(o); a = np.clip(.42 + .72 * a, 0, 1); o['C'] = np.repeat(a[:, None], 3, 1) if o.get('C') is None else o['C'] * a[:, None]
print('built', round(time.time() - T0, 1), 's', {o['name']: len(o['F']) for o in OUTM}, 'tris', sum(len(o['F']) for o in OUTM))
import glb
glb.write(OUT, OUTM, BONES, REST, AT, r_rot, FLOOR)
print('written', round(os.path.getsize(OUT) / 1e6, 2), 'MB', round(time.time() - T0, 1), 's')
