"""A GLB by hand: the show's skeleton exactly as it is, one mesh per material, expressions as morph targets."""
import json, struct, io
import numpy as np
def quat(m):
    w = np.sqrt(max(0, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2; x = np.sqrt(max(0, 1 + m[0, 0] - m[1, 1] - m[2, 2])) / 2; y = np.sqrt(max(0, 1 - m[0, 0] + m[1, 1] - m[2, 2])) / 2; z = np.sqrt(max(0, 1 - m[0, 0] - m[1, 1] + m[2, 2])) / 2
    return np.array([np.copysign(x, m[2, 1] - m[1, 2]), np.copysign(y, m[0, 2] - m[2, 0]), np.copysign(z, m[1, 0] - m[0, 1]), w])
def write(path, meshes, bones, rest, at, rot, floor):
    G = dict(asset=dict(version='2.0', generator='Neverdawn (MakeHuman, CC0)'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], textures=[], images=[], samplers=[dict(magFilter=9729, minFilter=9987)], accessors=[], bufferViews=[], skins=[], buffers=[])
    buf = bytearray()
    def view(b, target=None):
        while len(buf) % 4: buf.append(0)
        v = dict(buffer=0, byteOffset=len(buf), byteLength=len(b)); buf.extend(b)
        if target: v['target'] = target
        G['bufferViews'].append(v); return len(G['bufferViews']) - 1
    def acc(a, ty, ct=5126, target=34962, box=False):
        x = dict(bufferView=view(a.tobytes(), target), componentType=ct, count=len(a), type=ty)
        if box: x['min'], x['max'] = [float(v) for v in a.min(0)], [float(v) for v in a.max(0)]
        G['accessors'].append(x); return len(G['accessors']) - 1
    def tex(im, name, q=95):
        f = io.BytesIO(); im.save(f, 'PNG'); G['images'].append(dict(bufferView=view(f.getvalue()), mimeType='image/png', name=name)); G['textures'].append(dict(source=len(G['images']) - 1, sampler=0, name=name)); return dict(index=len(G['textures']) - 1)
    ib = []
    for b in bones:
        p = rest[b][0]; local = (rot[p].T @ rot[b]) if p else rot[b]; t = at[b] - floor * 1.0
        off = rot[p].T @ (at[b] - at[p]) if p else t
        G['nodes'].append(dict(name=b, rotation=[float(x) for x in quat(local)], translation=[float(x) for x in off]))
        M = np.eye(4); M[:3, :3] = rot[b]; M[:3, 3] = t; ib.append(np.linalg.inv(M).T.reshape(-1))
    for i, b in enumerate(bones):
        if rest[b][0]: G['nodes'][bones.index(rest[b][0])].setdefault('children', []).append(i)
    G['skins'].append(dict(joints=list(range(len(bones))), skeleton=0, inverseBindMatrices=acc(np.array(ib, np.float32), 'MAT4', target=None)))
    top = [i for i, b in enumerate(bones) if not rest[b][0]]
    for o in meshes:
        W = o['W']; k = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, k, 1); w[w < .01] = 0; w /= w.sum(1, keepdims=True); k[w == 0] = 0
        at_ = dict(POSITION=acc(o['P'].astype(np.float32), 'VEC3', box=True), NORMAL=acc((o['N'] / np.maximum(np.linalg.norm(o['N'], axis=1, keepdims=True), 1e-9)).astype(np.float32), 'VEC3'), TEXCOORD_0=acc(np.stack([o['uv'][:, 0], 1 - o['uv'][:, 1]], 1).astype(np.float32), 'VEC2'), JOINTS_0=acc(k.astype(np.uint8), 'VEC4', 5121), WEIGHTS_0=acc(w.astype(np.float32), 'VEC4'))
        if o.get('C') is not None: at_['COLOR_0'] = acc(np.concatenate([np.clip(o['C'], 0, 1), np.ones((len(o['C']), 1))], 1).astype(np.float32), 'VEC4')
        mat = dict(name=o['name'], pbrMetallicRoughness=dict(baseColorTexture=tex(o['img'], o['name'].lower() + '_colour'), metallicFactor=0, roughnessFactor=o.get('rough') or .7))
        if o.get('mr') is not None: mat['pbrMetallicRoughness'].update(metallicRoughnessTexture=tex(o['mr'], 'clothes_shine'), metallicFactor=1, roughnessFactor=1)
        if o.get('nor') is not None: mat['normalTexture'] = tex(o['nor'], o['name'].lower() + '_normal')
        if o['name'].startswith('Hair'): mat.update(alphaMode='MASK', alphaCutoff=.4, doubleSided=True)
        if o['name'] == 'Clothes': mat['doubleSided'] = True
        G['materials'].append(mat); F = o['F'].astype(np.uint32)
        prim = dict(attributes=at_, indices=acc(F.reshape(-1), 'SCALAR', 5125, 34963), material=len(G['materials']) - 1); D = {n: d for n, d in o.get('D', {}).items() if np.abs(d).max() > 2e-5}; mesh = dict(name=o['name'], primitives=[prim])
        if D:
            prim['targets'] = [dict(POSITION=acc(d.astype(np.float32), 'VEC3', box=True)) for d in D.values()]; mesh['extras'] = dict(targetNames=list(D)); mesh['weights'] = [0] * len(D)
        G['meshes'].append(mesh); G['nodes'].append(dict(name=o['name'], mesh=len(G['meshes']) - 1, skin=0)); top.append(len(G['nodes']) - 1)
    G['nodes'].append(dict(name='Performer', children=top)); G['scenes'][0]['nodes'] = [len(G['nodes']) - 1]
    while len(buf) % 4: buf.append(0)
    G['buffers'] = [dict(byteLength=len(buf))]; j = json.dumps(G, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(buf)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf))
