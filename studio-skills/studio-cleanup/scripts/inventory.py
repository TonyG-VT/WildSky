#!/usr/bin/env python3
"""Inventory big folders: size by kind of file, newest change, biggest subfolders. Never follows symlinks."""
import os, sys, json, time, stat

IMG = {'.png','.jpg','.jpeg','.webp','.gif','.bmp','.tga','.exr','.hdr','.tif','.tiff','.avif','.ktx2','.dds','.psd'}
VID = {'.mp4','.webm','.mov','.mkv','.avi','.m4v','.y4m'}
AUD = {'.wav','.mp3','.m4a','.aiff','.aif','.ogg','.flac','.opus','.caf'}
M3D = {'.glb','.gltf','.fbx','.obj','.blend','.blend1','.blend2','.usd','.usdz','.usdc','.ply','.stl','.casc','.abc','.bvh','.vrm'}
TXT = {'.md','.json','.txt','.log','.js','.mjs','.cjs','.ts','.py','.sh','.html','.css','.csv','.yaml','.yml','.toml','.jsonl','.xml','.tsv','.gd','.cs','.tscn','.tres','.cfg','.ini'}
ARC = {'.zip','.tar','.gz','.tgz','.xz','.7z','.dmg','.pck','.wasm','.data','.unityweb','.br'}

def kind(path, name, parts):
    if 'node_modules' in parts: return 'node_modules'
    if '.git' in parts: return 'git'
    if 'Library' in parts and ('ProjectSettings' in parts or True):
        # Unity Library cache folders sit next to Assets/ProjectSettings; we flag any Library/ path
        pass
    ext = os.path.splitext(name)[1].lower()
    if ext in IMG: return 'image'
    if ext in VID: return 'video'
    if ext in AUD: return 'audio'
    if ext in M3D: return '3d'
    if ext in TXT: return 'text'
    if ext in ARC: return 'archive/build'
    return 'other'

def walk(top):
    res = {'path': top, 'bytes': 0, 'files': 0, 'kinds': {}, 'newest': 0, 'newest_file': '', 'sub': {}, 'unity_library_bytes': 0, 'symlinks': 0}
    stack = [(top, ())]
    while stack:
        d, parts = stack.pop()
        try:
            it = os.scandir(d)
        except OSError:
            continue
        with it:
            for e in it:
                try:
                    st = e.stat(follow_symlinks=False)
                except OSError:
                    continue
                if stat.S_ISLNK(st.st_mode):
                    res['symlinks'] += 1
                    continue
                if stat.S_ISDIR(st.st_mode):
                    stack.append((e.path, parts + (e.name,)))
                    continue
                b = st.st_blocks * 512
                res['bytes'] += b; res['files'] += 1
                k = kind(e.path, e.name, parts)
                kk = res['kinds'].setdefault(k, [0, 0]); kk[0] += 1; kk[1] += b
                if 'Library' in parts:
                    # Unity's Library cache: a Library folder that has a sibling ProjectSettings
                    i = parts.index('Library')
                    proj = os.path.join(top, *parts[:i])
                    if os.path.isdir(os.path.join(proj, 'ProjectSettings')):
                        res['unity_library_bytes'] += b
                if st.st_mtime > res['newest']:
                    res['newest'] = st.st_mtime; res['newest_file'] = e.path
                if parts:
                    s = res['sub'].setdefault(parts[0], [0, 0, 0]); s[0] += b; s[1] += 1
                    if st.st_mtime > s[2]: s[2] = st.st_mtime
    res['sub'] = sorted(([k, v[0], v[1], time.strftime('%Y-%m-%d', time.localtime(v[2]))] for k, v in res['sub'].items()), key=lambda x: -x[1])[:12]
    res['newest_str'] = time.strftime('%Y-%m-%d %H:%M', time.localtime(res['newest'])) if res['newest'] else ''
    return res

if __name__ == '__main__':
    out = sys.argv[1]
    roots = sys.argv[2:]
    results = []
    for root in roots:
        for name in sorted(os.listdir(root)):
            p = os.path.join(root, name)
            if os.path.islink(p):
                results.append({'path': p, 'symlink_to': os.readlink(p)}); continue
            if os.path.isdir(p):
                results.append(walk(p))
            else:
                st = os.lstat(p)
                results.append({'path': p, 'bytes': st.st_blocks*512, 'files': 1, 'kinds': {}, 'newest_str': time.strftime('%Y-%m-%d %H:%M', time.localtime(st.st_mtime))})
            with open(out, 'w') as f: json.dump(results, f)
    with open(out, 'w') as f: json.dump(results, f)
    print('done', len(results))
