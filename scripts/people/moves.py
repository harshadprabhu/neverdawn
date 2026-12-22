"""The one motion file every performer shares: Microsoft Rocketbox motion capture (MIT licence).

    python moves.py ROCKETBOX_ASSETS_DIR OUT.glb

All Rocketbox adults have the same skeleton, so a clip made of joint rotations fits every one of them.
The dances, cheer and clap are the ones the festival crowd does (CMU motion capture, already cut to
eight beats: see docs/ASSETS.md), carried over joint by joint so the band moves in time as well.
"""
import bpy, os, sys
import numpy as np
from mathutils import Matrix, Quaternion
sys.argv, args = [sys.argv[0], '{}', sys.argv[-2], '/dev/null'], sys.argv[-2:]
assets, out = args
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'person.py')).read()
ns = {}
exec(compile(src.split('recipe_path, assets')[0] + src[src.index('RENAME = {'):src.index('def hexrgb')], 'person.py', 'exec'), ns)
RENAME = ns['RENAME']
ns['src'], ns['name'] = os.path.join(assets, 'Avatars', 'Adults/Male_Adult_11'), 'Male_Adult_11'
arm, meshes = ns['load']()
for m in meshes:
    m.hide_render = True
FPS = 15
# name: (file, seconds to keep or 0 for all, -1 for a walk or run cycle)
CLIPS = {
    'Idle': ('motextr_static/m_idle_neutral_01', 6, 0),
    'Dance (groove)|8': ('crowd', 0, 0),
    'Dance (party bounce)|8': ('crowd', 0, 0),
    'Cheer': ('crowd', 0, 0),
    'Clap': ('crowd', 0, 0),
    'Wave': ('motextr_static/m_wave_01', 0, 0),
    'Walk': ('motextr_xy/m_walk_cool_01', 0, -1),
    'Run': ('motextr_xy/m_run_neutral', 0, -1),
    'Crouch idle': ('motextr_static/m_crouch_idle', 5, 0),
    'Sit idle (chair)': ('motextr_static/m_sit_chair_idle_neutral_01', 6, 0),
}
BONES = [b.name for b in arm.data.bones if not b.name.startswith('Face_') and b.name != 'Jaw']
back = {v: k for k, v in RENAME.items()}
rest = {}
for n in BONES:
    b = arm.data.bones[n]
    rest[n] = (b.parent.matrix_local.inverted() @ b.matrix_local if b.parent else b.matrix_local).copy()


def sample(path):
    before = set(bpy.data.objects)
    acts = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=os.path.join(assets, 'Animations', 'all_animations_max_' + path + '.max.fbx'))
    new = [o for o in bpy.data.objects if o not in before]
    a = next(o for o in new if o.type == 'ARMATURE')
    a0, a1 = (int(x) for x in a.animation_data.action.frame_range)
    pb = {n: a.pose.bones.get(next((b.name for b in a.data.bones if b.name.replace('Bip01 ', '') == back[n]), '')) for n in BONES}
    par = {n: (arm.data.bones[n].parent.name if arm.data.bones[n].parent else None) for n in BONES}
    Q, P = [], []
    for f in range(a0, a1 + 1):
        bpy.context.scene.frame_set(f)
        W = a.matrix_world
        row = []
        for n in BONES:
            m = (pb[par[n]].matrix.inverted() @ pb[n].matrix) if par[n] else (W @ pb[n].matrix)
            row.append(tuple(m.to_quaternion()))
            if not par[n]:
                P.append(tuple(m.to_translation()))
        Q.append(row)
    for o in new:
        bpy.data.objects.remove(o)
    for x in set(bpy.data.actions) - acts:
        bpy.data.actions.remove(x)
    return np.array(Q), np.array(P)


crowd = {}


def from_crowd(clip):
    """A clip of the crowd's, on this skeleton: each joint turns as far from its resting pose, in the
    world, as it does there."""
    if not crowd:
        objs, acts = set(bpy.data.objects), set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets-src/models/people/p0.glb'))
        crowd['arm'] = next(o for o in bpy.data.objects if o not in objs and o.type == 'ARMATURE')
        crowd['objs'] = [o for o in bpy.data.objects if o not in objs]
        crowd['acts'] = [a for a in bpy.data.actions if a not in acts]
    a = crowd['arm']
    act = next(x for x in crowd['acts'] if x.name.startswith(clip))
    for t in a.animation_data.nla_tracks:
        t.mute = True
    a.animation_data.action = act
    a.animation_data.action_slot = act.slots[0]
    f0, f1 = (int(round(x)) for x in act.frame_range)
    names = {n: 'Bip01_' + back[n].replace(' ', '_') for n in BONES}
    names = {n: (v if v in a.pose.bones else v.replace('Bip01_', 'Bip01 ')) for n, v in names.items()}
    W0 = a.matrix_world.to_quaternion()
    r0 = {n: W0 @ a.data.bones[names[n]].matrix_local.to_quaternion() for n in BONES}
    mine = {n: arm.data.bones[n].matrix_local.to_quaternion() for n in BONES}
    # the two rest facing different ways: turn one resting pose to the other's, and the dance to the front
    if 'rest' not in crowd:
        yaw = lambda v: np.arctan2(v.y, v.x)
        side = lambda f: f('LeftUpLeg') - f('RightUpLeg')
        crowd['rest'] = yaw(side(lambda n: a.matrix_world @ a.data.bones[names[n]].head_local))
        idle = next(x for x in crowd['acts'] if x.name.startswith('Idle'))
        a.animation_data.action, a.animation_data.action_slot = idle, idle.slots[0]
        bpy.context.scene.frame_set(int(idle.frame_range[0]))
        crowd['face'] = yaw(side(lambda n: a.matrix_world @ a.pose.bones[names[n]].head))
        a.animation_data.action, a.animation_data.action_slot = act, act.slots[0]
    to_rest, front = Quaternion((0, 0, 1), crowd['rest']), Quaternion((0, 0, 1), -crowd['face'])
    Q, P = [], []
    for f in range(f0, f1 + 1):
        bpy.context.scene.frame_set(f)
        w = {n: (a.matrix_world @ a.pose.bones[names[n]].matrix) for n in BONES}
        full = {n: front @ (w[n].to_quaternion() @ r0[n].inverted()) @ to_rest @ mine[n] for n in BONES}
        row = []
        for n in BONES:
            par = arm.data.bones[n].parent
            row.append(tuple(full[par.name].inverted() @ full[n] if par else full[n]))
        Q.append(row)
        P.append(tuple(front @ w['Hips'].to_translation()))
    return np.array(Q), np.array(P)


ad = arm.animation_data_create()
for name, (path, secs, beats) in CLIPS.items():
    Q, P = from_crowd(name) if path == 'crowd' else sample(path)
    N = len(Q)
    # one sign per joint through time, so blends take the short way
    for t in range(1, N):
        flip = (Q[t] * Q[t - 1]).sum(axis=1) < 0
        Q[t][flip] *= -1
    note = ''
    length = min(N - 1, int(secs * 30)) if secs else N - 1
    if beats == -1 or length >= N - 1:
        start = 0
    else:
        def gap(s):
            d = 1 - np.abs((Q[s] * Q[s + length]).sum(axis=1))
            v = np.abs((Q[min(s + 2, N - 1)] * Q[min(s + length + 2, N - 1)]).sum(axis=1))
            return d.sum() + (1 - v).sum() + 4 * np.abs(P[s] - P[s + length]).sum()
        cand = range(0, N - length - 1)
        start = min(cand, key=gap)
        note += f' seam {gap(start):.3f}'
    idx = np.arange(start, start + length + 1)
    q, p = Q[idx].copy(), P[idx].copy()
    # close the loop: ease the last third of a second into the first frame
    if beats == 0 and path != 'crowd':
        fade = min(12, length // 3)
        for i in range(fade + 1):
            k = (i / fade) ** 2 * (3 - 2 * i / fade)
            j = length - fade + i
            sgn = np.sign((q[j] * q[0]).sum(axis=1, keepdims=True))
            q[j] = q[j] * (1 - k) + q[0] * sgn * k
            q[j] /= np.linalg.norm(q[j], axis=1, keepdims=True)
            p[j] = p[j] * (1 - k) + p[0] * k
    # stay on the spot: the band code moves them
    drift = np.linspace(0, 1, len(p))[:, None] * (p[-1] - p[0]) if beats == -1 else 0
    p = p - drift
    if beats == -1:
        p[:, :2] -= p[:, :2].mean(axis=0)
    else:
        mid = p[:, :2].mean(axis=0)
        p[:, :2] -= mid if 'Sit' not in name else 0
    full = name
    step = 1 if name in ('Run',) else 2
    keys = list(range(0, len(q), step))
    if keys[-1] != len(q) - 1:
        keys.append(len(q) - 1)
    act = bpy.data.actions.new(full)
    slot = act.slots.new('OBJECT', arm.name)
    strip = act.layers.new('l').strips.new(type='KEYFRAME')
    bag = strip.channelbag(slot, ensure=True)

    def curve(path, i, vals):
        fc = bag.fcurves.new(path, index=i)
        fc.keyframe_points.add(len(keys))
        co = np.empty(len(keys) * 2)
        co[0::2] = np.array(keys) + 1
        co[1::2] = vals
        fc.keyframe_points.foreach_set('co', co)
        for k in fc.keyframe_points:
            k.interpolation = 'LINEAR'
        fc.update()
    for bi, n in enumerate(BONES):
        inv = rest[n].to_quaternion().inverted()
        B = np.array([tuple(inv @ Quaternion(q[t][bi])) for t in keys])
        for t in range(1, len(B)):
            if (B[t] * B[t - 1]).sum() < 0:
                B[t] *= -1
        for i in range(4):
            curve(f'pose.bones["{n}"].rotation_quaternion', i, B[:, i])
        if n == 'Hips':
            ri = rest[n].inverted()
            L = np.array([tuple((ri @ Matrix.Translation(p[t])).to_translation()) for t in keys])
            for i in range(3):
                curve(f'pose.bones["{n}"].location', i, L[:, i])
    tr = ad.nla_tracks.new()
    tr.name = full
    st = tr.strips.new(full, 1, act)
    st.action_slot = slot
    print('MOVE', full, f'{length / 30:.2f}s', note, 'hips', p[:, 2].min().round(3), p[:, 2].max().round(3))
for m in meshes:
    bpy.data.objects.remove(m)
for b in arm.pose.bones:
    b.rotation_mode = 'QUATERNION'
bpy.context.scene.render.fps = 30
for o in crowd.get('objs', []):
    bpy.data.objects.remove(o)
for x in crowd.get('acts', []):
    bpy.data.actions.remove(x)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS', export_yup=True, export_force_sampling=False, export_optimize_animation_size=True)
print('MOVES', os.path.getsize(out))
