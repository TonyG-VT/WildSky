"""Use the existing modeled face on the motion rig. Coordinates are glTF metres, Y up."""
import argparse
import copy
import json
import math
import struct
from pathlib import Path

FACE = Path('/Users/tony.guillaro/ai-runs/char-proof/build/face2/out/boy_face.glb')
LANE = Path(__file__).resolve().parents[4]
OUT = LANE / 'public/child-moves-2'


class Glb:
    def __init__(self, path):
        with path.open('rb') as f:
            magic, version, _ = struct.unpack('<4sII', f.read(12))
            assert (magic, version) == (b'glTF', 2)
            length, kind = struct.unpack('<I4s', f.read(8))
            assert kind == b'JSON'
            self.j = json.loads(f.read(length))
            length, kind = struct.unpack('<I4s', f.read(8))
            assert kind == b'BIN\0'
            self.bin = bytearray(f.read(length))

    def append_view(self, data, **kwargs):
        self.bin.extend(b'\0' * (-len(self.bin) % 4))
        index = len(self.j['bufferViews'])
        self.j['bufferViews'].append(dict(buffer=0, byteOffset=len(self.bin), byteLength=len(data), **kwargs))
        self.bin.extend(data)
        return index

    def values(self, accessor, fmt):
        a = self.j['accessors'][accessor]
        v = self.j['bufferViews'][a['bufferView']]
        start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        count = a['count']
        stride = v.get('byteStride', struct.calcsize('<' + fmt))
        data = struct.Struct('<' + fmt)
        return [data.unpack_from(self.bin, start + i * stride) for i in range(count)]

    def compact(self):
        # Source face contains older motion tracks. Only retain bytes used by this review edition.
        uses = []
        for mesh in self.j['meshes']:
            for p in mesh['primitives']:
                uses += [(p, 'indices')] if 'indices' in p else []
                for attrs in [p['attributes'], *p.get('targets', [])]:
                    uses += [(attrs, k) for k in attrs]
        for a in self.j['animations']:
            for s in a['samplers']:
                uses.extend([(s, 'input'), (s, 'output')])
        uses += [(s, 'inverseBindMatrices') for s in self.j['skins'] if 'inverseBindMatrices' in s]
        old = self.j['accessors']
        ids = sorted({obj[key] for obj, key in uses})
        remap = {v: i for i, v in enumerate(ids)}
        for obj, key in uses:
            obj[key] = remap[obj[key]]
        self.j['accessors'] = [old[i] for i in ids]
        refs = [a for a in self.j['accessors'] if 'bufferView' in a] + list(self.j.get('images', []))
        for a in self.j['accessors']:
            if 'sparse' in a:
                refs.extend(a['sparse'][k] for k in ('indices', 'values'))
        ids = sorted({a['bufferView'] for a in refs})
        old_views = self.j['bufferViews']
        prev = self.bin
        self.bin = bytearray()
        self.j['bufferViews'] = []
        remap = {}
        for i in ids:
            v = old_views[i]
            o = v.get('byteOffset', 0)
            remap[i] = self.append_view(prev[o:o + v['byteLength']], **{k: v[k] for k in ('target', 'byteStride') if k in v})
        for a in refs:
            a['bufferView'] = remap[a['bufferView']]

    def save(self, path):
        self.compact()
        self.j['buffers'] = [{'byteLength': len(self.bin)}]
        self.bin.extend(b'\0' * (-len(self.bin) % 4))
        j = json.dumps(self.j, separators=(',', ':')).encode()
        j += b' ' * (-len(j) % 4)
        with path.open('wb') as f:
            f.write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(j) + len(self.bin), len(j), 0x4e4f534a))
            f.write(j)
            f.write(struct.pack('<I4s', len(self.bin), b'BIN\0'))
            f.write(self.bin)


def add_review_clothes(face):
    """A fitted rehearsal outfit. Duplicate only its skin triangles and preserve their original weights."""
    j = face.j
    body = next(m for m in j['meshes'] if m['name'] == 'boy_body')
    skin = next(p for p in body['primitives'] if j['materials'][p['material']]['name'] == 'skin')
    attrs = skin['attributes']
    positions = face.values(attrs['POSITION'], '3f')
    normals = face.values(attrs['NORMAL'], '3f')
    idx = skin['indices']
    indices = [i for i, in face.values(idx, {5123: 'H', 5125: 'I'}[j['accessors'][idx]['componentType']])]
    colors = {'shirt': (.065, .18, .29), 'trousers': (.15, .105, .067),
              'trim': (.80, .53, .25), 'scarf': (.62, .16, .037),
              'cap': (.048, .105, .13), 'band': (.102, .211, .214)}
    # Trim at a continuous plane through each triangle, including new cut-edge weights.
    # Selecting whole body polygons leaves a conspicuous sawtooth hem at motion-review scale.
    joints = face.values(attrs['JOINTS_0'], {5121:'4B',5123:'4H'}[j['accessors'][attrs['JOINTS_0']]['componentType']])
    weights = face.values(attrs['WEIGHTS_0'], '4f')
    # Multiple slots can reference joint zero with weight zero. Gather repeated joint entries.
    source = [(positions[i], normals[i], {joint:sum(w for jid,w in zip(joints[i], weights[i]) if jid==joint)
                             for joint in joints[i]}) for i in range(len(positions))]

    def cut(poly, field):
        result=[]
        for a,b in zip(poly,poly[1:]+poly[:1]):
            va,vb=field(*a[0]),field(*b[0])
            if va>=0:
                result.append(a)
            if (va>=0) != (vb>=0):
                t=va/(va-vb)
                pos,nor=[tuple(x+(y-x)*t for x,y in zip(a[k],b[k])) for k in (0,1)]
                ww={joint:a[2].get(joint,0)*(1-t)+b[2].get(joint,0)*t for joint in a[2].keys()|b[2].keys()}
                result.append((pos,nor,ww))
        return result

    # The forehead rises toward the face. The collar stays below the chin.
    cap=lambda x,y,z: y-1.051-.34*z
    band=lambda x,y,z: cap(x,y,z)-.012
    neck=lambda x,y,z: .881-y
    collar=lambda x,y,z: y-(.852+.23*max(0,z))
    shoulder=lambda x,y,z: .224-abs(x)
    cuff=lambda x,y,z: .206-abs(x)
    waist=lambda x,y,z: y-.568
    belt=lambda x,y,z: y-.556
    hem=lambda x,y,z: y-.228
    pants=lambda x,y,z: .152-abs(x)
    inv=lambda fn: lambda x,y,z:-fn(x,y,z)
    outlines={'shirt':[waist,neck,inv(collar),cuff],
              'scarf':[collar,neck,cuff],
              'trim':[waist,neck,shoulder,inv(cuff)],
              'trousers':[hem,inv(belt),pants],
              'belt':[belt,inv(waist),pants],
              'cap':[band], 'band':[cap,inv(band)]}
    colors['belt']=(.35,.18,.07)
    primitives=[]
    for name,fields in outlines.items():
        verts=[]; tris=[]; cache={}
        for k in range(0,len(indices),3):
            poly=[source[i] for i in indices[k:k+3]]
            for test in fields:
                if not poly: break
                poly=cut(poly,test)
            if len(poly)<3: continue
            local=[]
            for co,norm,ww in poly:
                scale=math.sqrt(sum(v*v for v in norm))
                norm=tuple(v/max(1e-8,scale) for v in norm)
                thick=.007 if name in ('trousers','belt') else .005
                if name in ('cap','band'): thick=.008+max(0,co[1]-1.05)*.13
                if name in ('band','scarf','trim','belt'): thick+=.0014
                pos=tuple(v+d*thick for v,d in zip(co,norm))
                sortedw=sorted(ww.items(),key=lambda v:-v[1])[:4]
                sortedw.extend([(0,0)]*(4-len(sortedw)))
                total=sum(w for _,w in sortedw)
                row=(*pos,*norm,*(idx for idx,_ in sortedw),*(w/total for _,w in sortedw))
                if row not in cache:
                    cache[row]=len(verts); verts.append(row)
                local.append(cache[row])
            for k2 in range(1,len(local)-1):
                tris.extend([local[0],local[k2],local[k2+1]])
        if not verts: continue
        def acc(data,fmt,typ,component,target,bounds=False):
            values=[tuple(row) for row in data]
            view=face.append_view(b''.join(struct.pack('<'+fmt,*row) for row in values),target=target)
            record=dict(bufferView=view,componentType=component,type=typ,count=len(values))
            if bounds: record.update(min=list(map(min,zip(*values))),max=list(map(max,zip(*values))))
            j['accessors'].append(record)
            return len(j['accessors'])-1
        pos=acc((v[:3] for v in verts),'3f','VEC3',5126,34962,True)
        nor=acc((v[3:6] for v in verts),'3f','VEC3',5126,34962)
        bones=acc((v[6:10] for v in verts),'4B','VEC4',5121,34962)
        wts=acc((v[10:] for v in verts),'4f','VEC4',5126,34962)
        idx=acc(((i,) for i in tris),'H','SCALAR',5123,34963,True)
        mat=len(j['materials'])
        j['materials'].append(dict(name='Rehearsal '+name,doubleSided=True,
                                   pbrMetallicRoughness=dict(baseColorFactor=[*colors[name],1],metallicFactor=0,roughnessFactor=.87)))
        primitives.append(dict(attributes=dict(POSITION=pos,NORMAL=nor,JOINTS_0=bones,WEIGHTS_0=wts),indices=idx,material=mat))
    node = next(i for i,n in enumerate(j['nodes']) if n.get('name')=='boy_body')
    p = next(n for n in j['nodes'] if node in n.get('children',[]))
    p['children'].append(len(j['nodes']))
    j['nodes'].append(dict(name='Rehearsal wardrobe', mesh=len(j['meshes']),skin=j['nodes'][node]['skin']))
    j['meshes'].append(dict(name='Rehearsal wardrobe',primitives=primitives))


def attach_moves(face, motion):
    a, b = face.j, motion.j
    # Transfer props as well as action targets. Mesh and animation accessor bytes stay bit-identical.
    nodes = {n['name']: i for i, n in enumerate(a['nodes'])}
    joints = lambda j: {j['nodes'][i]['name']: j['nodes'][i] for i in j['skins'][0]['joints']}
    aj, bj = joints(a), joints(b)
    assert set(aj) == set(bj), (set(aj)-set(bj),set(bj)-set(aj))
    for name in aj:
        for key, default in [('translation',[0,0,0]),('scale',[1]*3),('rotation',[0,0,0,1])]:
            av, bv = aj[name].get(key,default), bj[name].get(key,default)
            if key == 'rotation' and sum(x*y for x,y in zip(av,bv)) < 0:
                bv = [-x for x in bv]
            assert max(abs(x-y) for x,y in zip(av,bv)) < 1e-4, (name,key,av,bv)
    base_view, base_accessor = len(a['bufferViews']), len(a['accessors'])
    for v in b['bufferViews']:
        start=v.get('byteOffset',0)
        face.append_view(motion.bin[start:start+v['byteLength']], **{k:v[k] for k in ('target','byteStride') if k in v})
    for acc in copy.deepcopy(b['accessors']):
        for ref in [acc, *acc.get('sparse',{}).values()]:
            if isinstance(ref,dict) and 'bufferView' in ref:
                ref['bufferView'] += base_view
        a['accessors'].append(acc)
    nodemap = {}
    for i, n in enumerate(b['nodes']):
        name = n['name']
        if name in nodes:
            nodemap[i] = nodes[name]
            continue
        if 'skin' in n:
            continue
        nn = copy.deepcopy(n)
        if 'mesh' in n:
            mesh = copy.deepcopy(b['meshes'][n['mesh']])
            for prim in mesh['primitives']:
                for attrs in [prim['attributes'],*prim.get('targets',[])]:
                    for k in attrs:
                        attrs[k] += base_accessor
                if 'indices' in prim:
                    prim['indices'] += base_accessor
                if 'material' in prim:
                    mat = b['materials'][prim['material']]
                    assert 'baseColorTexture' not in mat.get('pbrMetallicRoughness', {}), 'New textured prop needs texture remapping'
                    prim['material'] = len(a['materials'])
                    a['materials'].append(copy.deepcopy(mat))
            nn['mesh']=len(a['meshes'])
            a['meshes'].append(mesh)
        nn.pop('children',None)
        nodemap[i]=len(a['nodes'])
        a['nodes'].append(nn)
    for i,n in enumerate(b['nodes']):
        if i not in nodemap:
            continue
        nn = a['nodes'][nodemap[i]]
        for c in n.get('children', []):
            if c in nodemap and nodemap[c] not in nn.get('children', []):
                nn.setdefault('children', []).append(nodemap[c])
    roots = a['scenes'][a.get('scene',0)]['nodes']
    for i in b['scenes'][b.get('scene',0)]['nodes']:
        if i in nodemap and nodemap[i] not in roots:
            roots.append(nodemap[i])
    a['animations'] = copy.deepcopy(b['animations'])
    for anim in a['animations']:
        # The body rig has two knee correctives; the face adds 34 shapes. Preserve knee data by name.
        for ch in anim['channels']:
            if ch['target']['path'] != 'weights':
                continue
            n = b['nodes'][ch['target']['node']]
            src = b['meshes'][n['mesh']]['extras']['targetNames']
            dest = next(m for m in a['meshes'] if m['name'] == n['name'])['extras']['targetNames']
            sampler = anim['samplers'][ch['sampler']]
            old = [v for v, in motion.values(sampler['output'], 'f')]
            assert sampler.get('interpolation','LINEAR') == 'LINEAR'
            times = [v for v, in motion.values(sampler['input'], 'f')]
            assert len(old) == len(times) * len(src)
            new = []
            for row,t in enumerate(times):
                keys = dict(zip(src,old[row*len(src):(row+1)*len(src)]))
                blink = max(0,1-abs(t - times[-1]*.75)/.077)
                for side in ('L','R'):
                    keys['blink.'+side]=blink
                    keys['blink_mid.'+side]=1-abs(2*blink-1)
                new.extend(keys.get(k,0) for k in dest)
            v = face.append_view(struct.pack(f'<{len(new)}f', *new))
            sampler['output'] = len(a['accessors']) - base_accessor
            a['accessors'].append(dict(bufferView=v,count=len(new),componentType=5126,type='SCALAR',min=[min(new)],max=[max(new)]))
        for s in anim['samplers']:
            s['input'] += base_accessor
            s['output'] += base_accessor
        for ch in anim['channels']:
            ch['target']['node']=nodemap[ch['target']['node']]
    print('Joint transforms matched:',len(aj),'clips:',[anim['name'] for anim in a['animations']])


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--motion',type=Path,default=OUT/'child-moves.glb')
    parser.add_argument('--out',type=Path,default=OUT/'child-moves-face.glb')
    args=parser.parse_args()
    face=Glb(FACE)
    add_review_clothes(face)
    attach_moves(face, Glb(args.motion))
    face.save(args.out)
