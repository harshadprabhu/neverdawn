"""The recordings everyone moves with: long takes of real people, whole, with the way they went over the floor.

    python library.py STYLES_DIR CMU_DIR ANY_PERFORMER.glb OUT_DIR [name ...]

How somebody walks, stops, turns and waits comes from the 100STYLE dataset by Ian Mason (CC BY 4.0,
ianxmason.com/100style; the bare skeletons from huggingface.co/datasets/codepawl/100style-glb), what they do on the
spot from CMU Graphics Lab motion capture (mocap.cs.cmu.edu, free to use; huggingface.co/datasets/codepawl/cmu-mocap-glb).
Nothing is looped or cut to length: src/engine/mover.ts goes through a take, and finds the next moment to go on from.
"""
import base64, json, os, struct, sys, urllib.request
import numpy as np

# the hundred ways of walking we use: file name, style
WALKS = {'strut': 'Strutting', 'shoulders': 'SwingShoulders', 'proud': 'Proud', 'leanback': 'LeanBack', 'wide': 'WideLegs', 'heavy': 'Heavyset', 'elated': 'Elated',
         'pendulum': 'PendulumHands', 'rushed': 'Rushed', 'bent': 'BentKnees', 'angry': 'Angry', 'round': 'SwingArmsRound', 'pockets': 'HandsInPockets', 'shuffle': 'SlideFeet',
         'hips': 'WiggleHips', 'big': 'BigSteps', 'stopgo': 'StartStop', 'plain': 'Neutral', 'wild': 'WildArms', 'knees': 'HighKnees', 'skip': 'Skip', 'old': 'Old', 'cross': 'CrossOver',
         'forward': 'BentForward', 'graceful': 'GracefulArms', 'chop': 'KarateChop', 'bouncy': 'BouncyLeft', 'apart': 'LegsApart', 'loose': 'Drunk'}
# what is done on the spot: recording, what it is, and the part of it that is any use (seconds)
ACTS = {
    'tell1': ('18_08', 'talk'), 'tell2': ('19_08', 'talk'), 'argue1': ('18_10', 'talk'), 'argue2': ('19_10', 'talk'), 'argue3': ('18_11', 'talk'), 'argue4': ('19_11', 'talk'),
    'direct1': ('14_25', 'talk'), 'direct2': ('13_27', 'talk'), 'conduct': ('120_04', 'talk'), 'joy': ('142_09', 'loud'), 'signals': ('15_05', 'talk', [47, 64]),
    'wait1': ('139_02', 'stand'), 'wait2': ('140_06', 'stand'), 'wait3': ('140_07', 'stand'), 'wait4': ('40_10', 'stand', [38, 56]), 'wait5': ('40_11', 'stand', [0, 28]), 'wait6': ('141_20', 'stand'),
    'salsa1': ('60_03', 'groove'), 'salsa2': ('60_08', 'groove'), 'salsa3': ('60_15', 'groove'), 'salsa4': ('61_08', 'groove'), 'salsa5': ('61_15', 'groove'), 'salsa6': ('61_03', 'groove'),
    'club': ('15_05', 'groove', [112, 190]), 'club2': ('15_04', 'groove', [112, 188]), 'footwork': ('85_04', 'loud'), 'toprock': ('85_03', 'loud', [0, 14]), 'lambada': ('55_02', 'groove'),
    'goofy1': ('120_05', 'groove'), 'goofy2': ('120_06', 'groove'), 'goofy3': ('120_07', 'groove'), 'dance1': ('111_05', 'groove'), 'dance2': ('113_04', 'groove'),
    'box1': ('13_17', 'loud'), 'box2': ('13_18', 'loud'), 'box3': ('14_01', 'loud'), 'box4': ('14_02', 'loud'), 'keys1': ('80_70', 'groove'), 'keys2': ('79_19', 'groove'),
}
HOST = 'https://huggingface.co/datasets/codepawl/'
CMU = {'Hips': 'root', 'Spine': 'lowerback', 'Spine1': 'upperback', 'Spine2': 'thorax', 'Neck': 'lowerneck', 'Head': 'head'}
STY = {'Hips': 'Hips', 'Spine': 'Chest', 'Spine1': 'Chest2', 'Spine2': 'Chest4', 'Neck': 'Neck', 'Head': 'Head'}
for S, s in (('Left', 'l'), ('Right', 'r')):
    CMU.update({f'{S}Shoulder': s + 'clavicle', f'{S}Arm': s + 'humerus', f'{S}ForeArm': s + 'radius', f'{S}Hand': s + 'wrist',
                f'{S}UpLeg': s + 'femur', f'{S}Leg': s + 'tibia', f'{S}Foot': s + 'foot', f'{S}ToeBase': s + 'toes'})
    STY.update({f'{S}Shoulder': S + 'Collar', f'{S}Arm': S + 'Shoulder', f'{S}ForeArm': S + 'Elbow', f'{S}Hand': S + 'Wrist',
                f'{S}UpLeg': S + 'Hip', f'{S}Leg': S + 'Knee', f'{S}Foot': S + 'Ankle', f'{S}ToeBase': S + 'Toe'})
CHAIN = [('Arm', 'ForeArm'), ('ForeArm', 'Hand'), ('Hand', None), ('UpLeg', 'Leg'), ('Leg', 'Foot')]
HANDS = {'lwrist': 'lhand', 'rwrist': 'rhand', 'LeftWrist': 'LeftWrist_end', 'RightWrist': 'RightWrist_end'}
FPS = 60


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
j, _ = glb(sys.argv[3])
N, par = skeleton(j)
Q0, P0, UP = {}, {}, {}
for i in order(N, par):
    x = N[i]
    q, t = np.array(x.get('rotation', [0, 0, 0, 1.0])), np.array(x.get('translation', [0, 0, 0.0]))
    p = N[par[i]]['name'] if i in par else None
    Q0[x['name']] = mul(Q0[p], q) if p else q
    P0[x['name']] = P0[p] + rot(Q0[p], t) if p else t
    UP[x['name']] = p
ORDER = [n for n in (N[i]['name'] for i in order(N, par)) if n in CMU]
OFF = {n: rot(inv(Q0[UP[n]]), P0[n] - P0[UP[n]]) for n in ORDER}



def load(path, url):
    if not os.path.exists(path):
        urllib.request.urlretrieve(HOST + url, path)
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



def soft(x, s):
    """smoothed over s seconds"""
    r = int(3 * s * FPS); k = np.exp(-0.5 * (np.arange(-r, r + 1) / (s * FPS)) ** 2); k /= k.sum()
    x = x.reshape(len(x), -1); return np.stack([np.convolve(np.pad(c, r, mode='edge'), k, 'valid') for c in x.T], 1)


def beats(hips, feet):
    """the beat a dancer moves to: their tempo, and when each beat falls (seconds)"""
    down = np.gradient(soft(hips[:, 1:2], 0.03)[:, 0]) * FPS
    speed = sum(np.linalg.norm(np.gradient(soft(f, 0.03), axis=0), axis=1) for f in feet) * FPS
    on = np.maximum(0, -np.gradient(speed)) ; on = on / (on.std() + 1e-9) + np.maximum(0, np.gradient(down)) / (np.gradient(down).std() + 1e-9); on = soft(on - on.mean(), 0.04)[:, 0]
    lag = np.arange(int(FPS * 60 / 140), int(FPS * 60 / 75)); ac = np.array([(on[l:] * on[:-l]).mean() + 0.5 * (on[2 * l:] * on[:-2 * l]).mean() for l in lag]) * np.exp(-0.5 * (np.log2(lag / (FPS * 60 / 105)) / 0.5) ** 2); L = lag[ac.argmax()]
    score = on.copy(); back = np.full(len(on), -1); w = np.arange(int(L * 0.7), int(L * 1.4)); cost = -6 * np.log(w / L) ** 2 * on.std()
    for t in range(w[-1], len(on)):
        c = score[t - w] + cost; k = c.argmax()
        if c[k] > 0: score[t] += c[k]; back[t] = t - w[k]
    t = len(on) - w[-1] + int(score[-w[-1]:].argmax()); out = []
    while t >= 0: out.append(t); t = back[t]
    return 60 * FPS / L, [round(x / FPS, 3) for x in reversed(out)]


def pack(q):
    """a turn in 32 bits: which part is the biggest, and the other three"""
    k = np.abs(q).argmax(-1); q = q * np.sign(np.take_along_axis(q, k[..., None], -1)); rest = np.stack([np.delete(row, i) for row, i in zip(q.reshape(-1, 4), k.reshape(-1))])
    v = np.clip(np.round((rest / 0.70710678 + 1) * 511.5), 0, 1023).astype(np.uint32); return (k.reshape(-1).astype(np.uint32) << 30) | (v[:, 0] << 20) | (v[:, 1] << 10) | v[:, 2]


def take(files, MAP, names, fps):
    """one file of takes that belong together, one after the other"""
    Q, G, H, E, C, cuts, marks = [], [], [], [], [], [], []
    for (path, url, part, kind) in files:
        W, P, rest = load(path, url); n = len(W[MAP['Hips']]); align = {}
        for S in ('Left', 'Right'):
            for a, b in CHAIN:
                a_, c = S + a, MAP[S + a]; d = MAP[S + b] if b else HANDS[c]
                align[a_] = between(P0[S + b] - P0[a_] if b else P0[a_] - P0[S + 'ForeArm'], rest[d] - rest[c])
        ends = lambda p, h, k, f: np.linalg.norm(p[h] - p[k]) + np.linalg.norm(p[k] - p[f])
        scale = ends(P0, 'LeftUpLeg', 'LeftLeg', 'LeftFoot') / ends(rest, MAP['LeftUpLeg'], MAP['LeftLeg'], MAP['LeftFoot'])
        world = {b: mul(mul(W[MAP[b]], np.tile(align.get(b, np.array([0, 0, 0, 1.0])), (n, 1))), np.tile(Q0[b], (n, 1))) for b in ORDER}
        hips = P[MAP['Hips']] * scale
        f = rot(W[MAP['Hips']], np.tile([0, 0, 1.0], (n, 1))) + 0.7 * rot(W[MAP['Spine2']], np.tile([0, 0, 1.0], (n, 1)))
        face = soft(np.unwrap(np.arctan2(f[:, 0], f[:, 2]))[:, None], 0.22)[:, 0]
        root = soft(hips[:, [0, 2]], 0.16)
        # where every joint is, on our body
        PP, local = {}, {}
        for b in ORDER:
            up = UP[b]; PP[b] = PP[up] + rot(world[up], np.tile(OFF[b], (n, 1))) if up in PP else hips.copy()
            local[b] = mul(inv(world[up]), world[b]) if up in world else mul(inv(mul(about_y(face), np.tile(Q0[up], (n, 1)))), world[b])
        low = np.min([PP[b][:, 1] - P0[b][1] for b in ('LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase')], 0)
        floor = np.percentile(low, 12); hips[:, 1] -= floor
        feet = [PP[S + 'Foot'] - [0, floor, 0] for S in ('Left', 'Right')]; toes = [PP[S + 'ToeBase'] - [0, floor, 0] for S in ('Left', 'Right')]
        still = []
        for S, a, t in zip(('Left', 'Right'), feet, toes):
            v = np.linalg.norm(np.gradient(soft(t, 0.02)[:, [0, 2]], axis=0), axis=1) * FPS
            on = (v < 0.34) & (t[:, 1] - P0[S + 'ToeBase'][1] < 0.04)  # the ball of the foot is down and still
            still.append(soft(on.astype(float)[:, None], 0.03)[:, 0] > 0.5)
        lo, hi = (int(x * FPS) for x in part) if part else (int(0.4 * FPS), n - int(0.4 * FPS)); hi = min(hi, n - 2)
        i = np.arange(lo, hi, FPS / fps); at = np.round(i).astype(int); back = about_y(-face[at])
        lead = lambda p: rot(back, p[at] - np.stack([root[at][:, 0], 0 * at, root[at][:, 1]], 1))
        start = sum(len(x) for x in G)
        Q.append(np.stack([local[b][at] for b in ORDER], 1)); G.append(np.concatenate([root[at] - root[at[0]], (face[at] - 2 * np.pi * np.round(face[at[0]] / 2 / np.pi))[:, None]], 1)); H.append(lead(hips)); E.append(np.concatenate([lead(feet[0]), lead(feet[1])], 1)); C.append(still[0][at] + 2 * still[1][at])
        cut = {'kind': kind, 'from': start, 'to': start + len(at)}
        if kind in ('groove', 'loud', 'talk'):
            # what faces away from the crowd is left out
            mid = np.arctan2(np.median(np.sin(face[at])), np.median(np.cos(face[at]))); away = np.abs(np.arctan2(np.sin(face[at] - mid), np.cos(face[at] - mid))) > 1.15; cut['off'] = round(float(np.arctan2(np.sin(face[at[0]] - mid), np.cos(face[at[0]] - mid))), 3); runs, a = [], None
            for k, x in enumerate(np.append(away, True)):
                if not x and a is None: a = k
                if x and a is not None:
                    if k - a > 2.2 * fps: runs.append([start + a, start + k])
                    a = None
            cut['good'] = runs
        if kind in ('groove', 'loud'):
            bpm, when = beats(hips[lo:hi], [f[lo:hi] for f in feet]); cut['bpm'] = round(bpm, 1); cut['beats'] = [round(start + t * fps, 2) for t in when]
        cuts.append(cut)
    Q, G, H, E, C = (np.concatenate(x) for x in (Q, G, H, E, C)); b64 = lambda a: base64.b64encode(a.tobytes()).decode()
    mm = lambda a, k=1000: np.clip(np.round(a * k), -32767, 32767).astype('<i2')
    return {'fps': fps, 'frames': len(Q), 'legs': round(float(P0['Hips'][1]), 4), 'bones': ORDER, 'cuts': cuts, 'q': b64(pack(Q).astype('<u4')), 'root': b64(mm(G)), 'hips': b64(mm(H)), 'feet': b64(mm(E)), 'on': b64(C.astype(np.uint8))}


if __name__ == '__main__':
    sty, cmu, _, out = sys.argv[1:5]; os.makedirs(out, exist_ok=True); only = sys.argv[5:]
    IDS = {f.split('-')[0].replace('.glb', ''): f[:-4] for f in os.listdir(cmu) if f.endswith('.glb')}
    if any(v[0] not in IDS for v in ACTS.values()):
        meta = urllib.request.urlopen(HOST + 'cmu-mocap-glb/resolve/main/metadata.jsonl').read().decode().splitlines(); IDS = {json.loads(l)['id'].split('-')[0]: json.loads(l)['id'] for l in meta} | IDS
    for name in only or [*WALKS, *ACTS]:
        if name in WALKS:
            s = WALKS[name]; f = lambda m: (f'{sty}/{s}_{m}.glb', f'100style-glb/resolve/main/skeleton/{s}_{m}/{s}_{m}_skeleton.glb')
            r = take([(*f('TR1'), [2, 52], 'walk'), (*f('FR'), [8, 17], 'walk'), (*f('SW'), [4, 16], 'side'), (*f('ID'), None, 'stand')], STY, name, 20)
        else:
            i = IDS[ACTS[name][0]]; r = take([(f'{cmu}/{i}.glb', f'cmu-mocap-glb/resolve/main/skeleton/{i}/{i}_skeleton.glb', ACTS[name][2] if len(ACTS[name]) > 2 else None, ACTS[name][1])], CMU, name, 24)
        r = {'name': name, **r}; p = os.path.join(out, name + '.json'); json.dump(r, open(p, 'w'), separators=(',', ':'))
        say = [f"{c['kind']} {(c['to'] - c['from']) / r['fps']:.0f}s" + (f" bpm {c['bpm']} good {sum(b - a for a, b in c['good']) / r['fps']:.0f}s in {len(c['good'])}" if 'bpm' in c else f" good {sum(b - a for a, b in c['good']) / r['fps']:.0f}s" if 'good' in c else '') for c in r['cuts']]
        print(f'{name:10s} {os.path.getsize(p) // 1000:4d} kB', '; '.join(say), flush=True)
