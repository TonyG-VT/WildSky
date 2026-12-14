#!/opt/homebrew/bin/python3 -I
"""Web copies of the sound pools this build ships (the voices-and-sounds skill, step 15).

    /opt/homebrew/bin/python3 -I tools/audio/import_sounds.py [--check]

Reads content/sound/pools.json (made by the sound build from the blind rounds' passed takes) and, for every pool
marked `ship`, writes each take as Opus in .ogg at 96 kbps with the bitexact flags (a re-run changes no bytes) under
audio/game/sfx/<pool>/, plus audio/game/sfx/index.json (pool -> files). Identical masters (same sha1) share one file.
The WAV masters stay outside the repo, where the sound jobs made them. Extra pools (footsteps cut from walks, sounds
made in code) are listed in content/sound/extra-pools.json the same way.
--check: exits 1 when the index or a file would change (nothing is written).
"""
import hashlib, json, os, re, subprocess, sys, tempfile

LANE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(LANE, 'audio/game/sfx')
FF = '/opt/homebrew/bin/ffmpeg'


def encode(src, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    subprocess.run([FF, '-v', 'error', '-y', '-i', src, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
                    '-c:a', 'libopus', '-b:a', '96k', '-vbr', 'on', '-ar', '48000', dst], check=True)


def lufs(path):
    """Integrated loudness of a web copy (beds and loops: src/audio/ambience.ts sets each bed's gain from it)."""
    p = subprocess.run([FF, '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True)
    m = re.findall(r'I:\s*(-?[\d.]+) LUFS', p.stderr)
    return float(m[-1]) if m else None


def pools():
    out = {}
    for name in ('pools.json', 'extra-pools.json'):
        path = os.path.join(LANE, 'content/sound', name)
        if os.path.exists(path):
            for k, v in json.load(open(path))['sounds'].items():
                if v.get('ship'):
                    out[k] = v
    return out


def main():
    check = '--check' in sys.argv
    index, seen, changed = {}, {}, []
    with tempfile.TemporaryDirectory() as tmp:
        for name, pool in sorted(pools().items()):
            files = []
            for take in pool['takes']:
                data = open(take['src'], 'rb').read()
                digest = hashlib.sha1(data).hexdigest()
                if digest not in seen:
                    # a file name safe in a web address: no '#' (a step's take id is "t1#01")
                    place, label = take['id'].split('/')[0].split('__')[0], re.sub(r'[^A-Za-z0-9._-]', '-', take['id'].split('/')[-1])
                    rel = f"{name}/{place}-{label}.ogg"
                    dst = os.path.join(OUT, rel)
                    built = os.path.join(tmp, rel.replace('/', '__'))
                    encode(take['src'], built)
                    new = open(built, 'rb').read()
                    if not os.path.exists(dst) or open(dst, 'rb').read() != new:
                        changed.append(rel)
                        if not check:
                            os.makedirs(os.path.dirname(dst), exist_ok=True)
                            open(dst, 'wb').write(new)
                    seen[digest] = rel
                rel = seen[digest]
                if all(f['f'] != rel for f in files):
                    entry = {'f': rel, 'take': take['id'], 'sha1': digest[:12]}
                    if pool['kind'] in ('loop', 'bed'):
                        entry['lufs'] = lufs(os.path.join(OUT, rel) if not check or os.path.exists(os.path.join(OUT, rel)) else take['src'])
                    files.append(entry)
            index[name] = files
    text = json.dumps({'format': 'aetherwild/sound-files/1',
                       'note': 'Made by tools/audio/import_sounds.py from content/sound/pools.json. Do not edit: run it again.',
                       'pools': index}, indent=1) + '\n'
    path = os.path.join(OUT, 'index.json')
    if not os.path.exists(path) or open(path).read() != text:
        changed.append('index.json')
        if not check:
            open(path, 'w').write(text)
    kept = {f['f'] for files in index.values() for f in files}
    stale = sorted(os.path.relpath(os.path.join(d, f), OUT) for d, _, fs in os.walk(OUT) for f in fs
                   if f.endswith('.ogg') and os.path.relpath(os.path.join(d, f), OUT) not in kept)
    print(f"import_sounds: {len(index)} pools, {len(kept)} files, {len(changed)} changed, {len(stale)} stale")
    if check:
        for c in changed + stale:
            print('  would change:', c)
        sys.exit(1 if changed or stale else 0)
    for s in stale:
        os.remove(os.path.join(OUT, s))


if __name__ == '__main__':
    main()
