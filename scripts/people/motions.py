"""Everyone's own way of moving: recordings of real people (CMU Graphics Lab motion capture, mocap.cs.cmu.edu,
free to use) put on the performers' skeleton, as short loops.

    python motions.py CACHE_DIR ANY_PERFORMER.glb OUT_DIR [name ...]

The recordings come as bare skeletons from huggingface.co/datasets/codepawl/cmu-mocap-glb. A walk is cut down to
its one cleanest double step and stays on the spot (the band code moves them, at the speed written in the file).
"""
import base64, json, os, struct, sys, urllib.request
import numpy as np

# name: (recording, kind, seconds, [from, to] of the recording to look in)
#   walk: a double step; side: the same, travelling sideways; loop: a stretch that ends as it began; once: played through
CLIPS = {
    'w-macho': ('105_33-machowalk', 'walk'), 'w-cool': ('105_23-coolwalk', 'walk'), 'w-toocool': ('105_12-toocoolwalk', 'walk'),
    'w-swagger': ('105_28', 'walk'), 'w-lavish': ('105_11-lavishwalk', 'walk'), 'w-stern': ('104_28', 'walk'),
    'w-attitude': ('104_45', 'walk'), 'w-angry': ('17_01', 'walk'), 'w-jaunty': ('17_06', 'walk'), 'w-heavy': ('17_08', 'walk'),
    'w-bowlegs': ('132_53', 'walk'), 'w-low': ('132_15', 'walk'), 'w-shoulders': ('132_42', 'walk'), 'w-bouncy': ('132_29', 'walk'),
    'w-wild': ('132_54', 'walk'), 'w-bent': ('136_01', 'walk'), 'w-cat': ('137_04', 'walk'), 'w-strong': ('137_42', 'walk'),
    'w-happy': ('104_11', 'walk'), 'w-hips': ('105_30', 'walk'), 'w-gangly': ('137_20', 'walk'), 'w-quick': ('105_17', 'walk'),
    'w-crab': ('141_32', 'side'), 'r-run': ('143_04', 'walk'), 'r-circles': ('139_12', 'walk'),
    's-strong': ('137_41', 'loop', 7), 's-cat': ('137_03', 'loop', 7), 's-gangly': ('137_19', 'loop', 7), 's-hips': ('137_37', 'loop', 7),
    's-easy': ('137_28', 'loop', 7), 's-still': ('111_28', 'loop', 6),
    'g-boxer': ('13_17', 'loop', 4), 'g-boxer2': ('14_01', 'loop', 4), 'g-lambada': ('55_02', 'loop', 4), 'g-dance1': ('111_05', 'loop', 4),
    'g-dance2': ('113_04', 'loop', 4), 'g-twist': ('141_12', 'loop', 2.5), 'g-salsa': ('60_01', 'loop', 4), 'g-goofy': ('120_05', 'loop', 4),
    'o-kick': ('143_24', 'once', 2.2), 'o-frontkick': ('144_05', 'once', 2.2), 'o-hop': ('143_31', 'once', 3), 'o-rain': ('142_20', 'once', 3),
    'o-jump': ('118_10', 'once', 2.4), 'o-twistjump': ('141_06', 'once', 2.4),
    # standing about: nobody stands the way the next one does
    's-shift': ('139_02', 'loop', 7), 's-idle1': ('140_06', 'loop', 8, [20, 29.6]), 's-idle2': ('140_06', 'loop', 9, [6, 18]), 's-idle3': ('140_07', 'loop', 7),
    's-wait2': ('40_10', 'loop', 6, [42, 51.5]), 's-wait3': ('40_11', 'loop', 6, [0.5, 9]), 's-wait4': ('40_11', 'loop', 7, [17, 27]),
    's-quiet': ('77_02', 'loop', 7, [7, 15.4]),
    # talking with the hands: telling, arguing, showing the way, delighted
    't-tell': ('18_08', 'loop', 8.2, [7, 17.2]), 't-tell2': ('19_08', 'loop', 6, [9, 17.2]), 't-tell3': ('19_08', 'loop', 6, [3.5, 11.5]),
    't-argue': ('18_11', 'loop', 6.4, [8.5, 15.8]), 't-argue2': ('19_11', 'loop', 7, [6.5, 15.8]), 't-argue3': ('18_10', 'loop', 6, [0.2, 7.5]), 't-argue4': ('19_10', 'loop', 6, [0.2, 7.5]),
    't-direct': ('14_25', 'loop', 7.8, [23, 32.5]), 't-direct2': ('14_25', 'loop', 7.6, [5, 14.5]), 't-direct3': ('13_27', 'loop', 6.6, [3.5, 12]),
    't-happy': ('79_69', 'loop', 11, [0.5, 13.4]), 't-signals': ('15_05', 'loop', 11, [49, 63]), 't-conduct': ('120_04', 'loop', 8, [16, 26]),
    # riding the beat
    'g-salsa2': ('60_15', 'loop', 6, [21, 28.5]), 'g-salsa4': ('61_15', 'loop', 6, [21, 28.5]), 'g-salsa5': ('60_03', 'loop', 6, [18, 26]), 'g-salsa6': ('61_03', 'loop', 7, [0.2, 9]), 'g-salsa7': ('61_08', 'loop', 6, [0.1, 7.5]),
    'g-box3': ('14_02', 'loop', 6.6, [0.5, 9]), 'g-box5': ('13_18', 'loop', 7, [0.2, 9]), 'g-box6': ('14_01', 'loop', 6.2, [38, 46.4]),
    'g-club1': ('15_05', 'loop', 5, [118, 130]), 'g-club3': ('15_05', 'loop', 5, [150, 162]), 'g-club4': ('15_05', 'loop', 5, [166, 186]),
    # the body of someone playing
    'p-keys': ('80_70', 'loop', 10, [12, 25]), 'p-keys2': ('79_19', 'loop', 10),
}
HOST = 'https://huggingface.co/datasets/codepawl/cmu-mocap-glb/resolve/main/'
MAP = {'Hips': 'root', 'Spine': 'lowerback', 'Spine1': 'upperback', 'Spine2': 'thorax', 'Neck': 'lowerneck', 'Head': 'head'}
for S, s in (('Left', 'l'), ('Right', 'r')):
    MAP.update({f'{S}Shoulder': s + 'clavicle', f'{S}Arm': s + 'humerus', f'{S}ForeArm': s + 'radius', f'{S}Hand': s + 'wrist',
                f'{S}UpLeg': s + 'femur', f'{S}Leg': s + 'tibia', f'{S}Foot': s + 'foot', f'{S}ToeBase': s + 'toes'})
# the two resting poses hold these differently: bone, its end, the recording's bone and its end
LIMBS = [(f'{S}{a}', b and f'{S}{b}', s + c, s + d) for S, s in (('Left', 'l'), ('Right', 'r')) for a, b, c, d in
         (('Arm', 'ForeArm', 'humerus', 'radius'), ('ForeArm', 'Hand', 'radius', 'wrist'), ('Hand', None, 'wrist', 'hand'), ('UpLeg', 'Leg', 'femur', 'tibia'), ('Leg', 'Foot', 'tibia', 'foot'))]
FPS = 30


def mul(a, b):
    ax, ay, az, aw = np.moveaxis(a, -1, 0)
    bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)


def inv(q):
    return q * np.array([-1, -1, -1, 1.0])


def rot(q, v):
    u, w = q[..., :3], q[..., 3:]
    t = 2 * np.cross(u, v)
    return v + w * t + np.cross(u, t)


def between(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    q = np.append(np.cross(a, b), 1 + a @ b)
    return q / np.linalg.norm(q)


def about_y(a):
    a = np.asarray(a, float)
    z = np.zeros_like(a)
    return np.stack([z, np.sin(a / 2), z, np.cos(a / 2)], -1)


def glb(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    return json.loads(b[20:20 + n]), b[28 + n:]


def accessor(j, data, i):
    a = j['accessors'][i]
    v = j['bufferViews'][a['bufferView']]
    w = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
    assert a['componentType'] == 5126
    return np.frombuffer(data, '<f4', a['count'] * w, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, w).astype(float)


def skeleton(j):
    N = j['nodes']
    par = {c: i for i, x in enumerate(N) for c in x.get('children', [])}
    return N, par


def order(N, par):
    out = []
    def go(i):
        if i in out:
            return
        if i in par:
            go(par[i])
        out.append(i)
    for i in range(len(N)):
        go(i)
    return out


# ---- our performers' resting pose, in the world
j, _ = glb(sys.argv[2])
N, par = skeleton(j)
Q0, P0, UP = {}, {}, {}
for i in order(N, par):
    x = N[i]
    q, t = np.array(x.get('rotation', [0, 0, 0, 1.0])), np.array(x.get('translation', [0, 0, 0.0]))
    p = N[par[i]]['name'] if i in par else None
    Q0[x['name']] = mul(Q0[p], q) if p else q
    P0[x['name']] = P0[p] + rot(Q0[p], t) if p else t
    UP[x['name']] = p
ORDER = [n for n in (N[i]['name'] for i in order(N, par)) if n in MAP]
OFF = {n: rot(inv(Q0[UP[n]]), P0[n] - P0[UP[n]]) for n in ORDER}


def load(cache, clip):
    path = os.path.join(cache, clip + '.glb')
    if not os.path.exists(path):
        urllib.request.urlretrieve(f'{HOST}skeleton/{clip}/{clip}_skeleton.glb', path)
    j, d = glb(path)
    N, par = skeleton(j)
    a = j['animations'][0]
    names = [x['name'] for x in N]
    R, T, times = {}, {}, None
    for c in a['channels']:
        s = a['samplers'][c['sampler']]
        times = accessor(j, d, s['input'])[:, 0]
        (R if c['target']['path'] == 'rotation' else T)[names[c['target']['node']]] = accessor(j, d, s['output'])
    n = len(times)
    step = max(1, round((n - 1) / times[-1] / FPS))
    rest, W, P = {}, {}, {}
    for i in order(N, par):
        nm = names[i]
        t = np.array(N[i].get('translation', [0, 0, 0.0]))
        p = names[par[i]] if i in par else None
        rest[nm] = (rest[p] + t) if p else np.zeros(3)
        r = R.get(nm, np.tile([0, 0, 0, 1.0], (n, 1)))
        if len(r) == 1:
            r = np.tile(r, (n, 1))
        W[nm] = mul(W[p], r) if p else r
        P[nm] = P[p] + rot(W[p], np.tile(t, (n, 1))) if p else T.get(nm, np.tile(t, (n, 1)))
    return {k: v[::step] for k, v in W.items()}, {k: v[::step] for k, v in P.items()}, rest


def convert(cache, name):
    spec = CLIPS[name]
    W, P, rest = load(cache, IDS[spec[0]])
    kind, secs = spec[1], spec[2] if len(spec) > 2 else 0
    n = len(W['root'])
    align = {}
    for a, b, c, d in LIMBS:
        end = P0[b] - P0[a] if b else P0[a] - P0[a.replace('Hand', 'ForeArm')]
        align[a] = between(end, rest[d] - rest[c])
    leg = lambda p, h, k, f: np.linalg.norm(p[h] - p[k]) + np.linalg.norm(p[k] - p[f])
    scale = leg(P0, 'LeftUpLeg', 'LeftLeg', 'LeftFoot') / leg(rest, 'lfemur', 'ltibia', 'lfoot')
    world = {b: mul(mul(W[MAP[b]], np.tile(align.get(b, np.array([0, 0, 0, 1.0])), (n, 1))), np.tile(Q0[b], (n, 1))) for b in ORDER}
    hips = P['root'] * scale
    # which way they face, and go
    f = rot(W['root'], np.tile([0, 0, 1.0], (n, 1)))
    face = np.unwrap(np.arctan2(f[:, 0], f[:, 2]))
    level = {b: mul(about_y(-face), world[b]) for b in ORDER}
    feat = np.concatenate([level[b] * np.sign(level[b][:, 3:] + 1e-9) for b in ORDER if 'Shoulder' not in b], 1)
    vel = np.gradient(feat, axis=0) * 4
    lo, hi = (int(x * FPS) for x in spec[3]) if len(spec) > 3 else (min(15, n // 8), n - 5)
    best = None
    if kind in ('walk', 'side'):
        run = name.startswith('r-')
        for L in range(int((0.55 if run else 0.85) * FPS), int((0.95 if run else 2.0) * FPS)):
            s = np.arange(lo, max(lo, hi - L))
            if not len(s):
                continue
            go = hips[s + L] - hips[s]
            speed = np.hypot(go[:, 0], go[:, 2]) / (L / FPS)
            turn = np.abs(face[s + L] - face[s])
            bend = np.hypot(*(hips[s + L // 2] - (hips[s] + hips[s + L]) / 2)[:, [0, 2]].T)
            gap = np.abs(feat[s + L] - feat[s]).sum(1) + np.abs(vel[s + L] - vel[s]).sum(1) + 6 * turn * (0 if name == 'r-circles' else 1) + 4 * bend + np.where(speed < (1.6 if run else 0.35), 99, 0)
            if kind == 'walk' and name != 'r-circles':
                # forwards, not backwards
                off = np.arctan2(go[:, 0], go[:, 2]) - (face[s] + face[s + L]) / 2
                gap = gap + 8 * np.abs(np.arctan2(np.sin(off), np.cos(off)))
            k = int(gap.argmin())
            if best is None or gap[k] < best[0]:
                best = (float(gap[k]), int(s[k]), L)
    elif kind == 'loop':
        for L in range(int(secs * 0.75 * FPS), min(n - 8, int(secs * 1.25 * FPS))):
            s = np.arange(lo, max(lo + 1, hi - L))
            s = s[s + L < n]
            if not len(s):
                continue
            gap = np.abs(feat[s + L] - feat[s]).sum(1) + np.abs(vel[s + L] - vel[s]).sum(1) + 2 * np.abs(hips[s + L] - hips[s]).sum(1) + 2 * np.abs(face[s + L] - face[s])
            k = int(gap.argmin())
            if best is None or gap[k] < best[0]:
                best = (float(gap[k]), int(s[k]), L)
    else:
        # the stretch with the most going on
        L = min(n - 2, int(secs * FPS))
        busy = np.convolve(np.abs(np.gradient(feat, axis=0)).sum(1), np.ones(L), 'valid')
        best = (0.0, int(busy[:n - L].argmax()), L)
    gap, s, L = best
    i = np.arange(s, s + L + 1)
    way = hips[s + L] - hips[s]
    speed = float(np.hypot(way[0], way[2]) / (L / FPS)) if kind in ('walk', 'side') else 0.0
    front = face[i].mean() if kind != 'walk' or name == 'r-circles' else np.arctan2(way[0], way[2])
    turnback = about_y(np.full(L + 1, -front) - (np.linspace(0, 1, L + 1) - 0.5) * (face[s + L] - face[s]) * (kind != 'once'))
    p = rot(turnback, hips[i] - np.array([hips[i][:, 0].mean(), 0, hips[i][:, 2].mean()]))
    if kind != 'once':
        p -= np.linspace(-0.5, 0.5, L + 1)[:, None] * (p[-1] - p[0])
    p[:, [0, 2]] -= p[:, [0, 2]].mean(0)
    w = {b: mul(turnback, world[b][i]) for b in ORDER}
    local = {}
    for b in ORDER:
        up = UP[b]
        q = mul(inv(w[up]), w[b]) if up in w else mul(np.tile(inv(Q0[up]), (L + 1, 1)), w[b])
        for t in range(1, L + 1):
            if q[t] @ q[t - 1] < 0:
                q[t] = -q[t]
        local[b] = q
    if kind != 'once':
        # what is left of the seam is spread over the whole loop
        k = np.linspace(0, 1, L + 1)[:, None]
        for b, q in local.items():
            e = q[-1] if q[-1] @ q[0] > 0 else -q[-1]
            q += (k - 0.5) * (q[0] - e) * (1 if q[-1] @ q[0] > 0 else 0)
            q /= np.linalg.norm(q, axis=1, keepdims=True)
    # stand on the floor: where the soles are, as in the resting pose
    WW, PP = {}, {}
    for b in ORDER:
        up = UP[b]
        WW[b] = mul(WW[up], local[b]) if up in WW else mul(np.tile(Q0[up], (L + 1, 1)), local[b])
        PP[b] = PP[up] + rot(WW[up], np.tile(OFF[b], (L + 1, 1))) if up in PP else p.copy()
    low = np.min([PP[b][:, 1] - P0[b][1] for b in ('LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase')], 0)
    p[:, 1] -= np.percentile(low, 20 if kind != 'once' else 10)
    keep = np.arange(0, L + 1, 1 if speed > 1.6 or kind == 'once' else 2)
    if keep[-1] != L:
        keep = np.append(keep, L)
    q = np.stack([local[b][keep] for b in ORDER], 1)
    out = {'name': name, 'from': spec[0].split('-')[0], 'kind': kind, 'seconds': round(L / FPS, 3), 'speed': round(speed, 3), 'side': round(float(np.sign(rot(about_y(-front), way)[0])), 0) if kind == 'side' else 0,
           'hips': round(float(P0['Hips'][1]), 4), 'bones': ORDER, 'times': [round(float(t) / FPS, 3) for t in keep],
           'q': base64.b64encode((q * 32767).round().astype('<i2').tobytes()).decode(), 'p': base64.b64encode((p[keep] * 1000).round().astype('<i2').tobytes()).decode()}
    json.dump(out, open(os.path.join(sys.argv[3], name + '.json'), 'w'))
    print(f'{name:12s} seam {gap:5.2f}  {L / FPS:4.2f}s  {speed:4.2f} m/s  hips {p[:, 1].min():.2f}..{p[:, 1].max():.2f}  {os.path.getsize(os.path.join(sys.argv[3], name + ".json")) // 1000} kB', flush=True)


cache = sys.argv[1]
os.makedirs(cache, exist_ok=True)
os.makedirs(sys.argv[3], exist_ok=True)
index = os.path.join(cache, 'metadata.jsonl')
if not os.path.exists(index):
    urllib.request.urlretrieve(HOST + 'metadata.jsonl', index)
ALL = [json.loads(l)['id'] for l in open(index)]
IDS = {c[0]: next(x for x in ALL if x.split('-')[0] == c[0].split('-')[0]) for c in CLIPS.values()}
for c in sys.argv[4:] or CLIPS:
    convert(cache, c)
