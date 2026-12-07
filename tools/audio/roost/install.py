"""Put the finished roost sounds into the game repo: the files, the takes they came from (with their prompts), the
finishing record, the cue table and the sound list's entries.

  ~/.local/opt/coacd-1.0.14/bin/python -I install.py SOUNDS_DIR REPO_DIR

Copies SOUNDS_DIR/final/{chalk,perch,gearling,help} (not help/candidates) to REPO/audio/game/roost/, each source take
(.wav and its .json record) to REPO/audio/source/elevenlabs/sfx/roost/<take id>/, writes REPO/audio/game/roost/
finish-record.json (paths made repo-relative) and cues.json (cue_table.py), and replaces the roost block in
REPO/audio/manifest.yaml (between its two "# roost-sounds" marker lines, added at the end the first time).
"""
import json
import os
import re
import shutil
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cue_table  # noqa: E402

S, R = sys.argv[1], sys.argv[2]
final = os.path.join(S, 'final')
dst = os.path.join(R, 'audio/game/roost')
src_root = os.path.join(R, 'audio/source/elevenlabs/sfx/roost')
readme = os.path.join(dst, 'README.md')
keep = open(readme).read() if os.path.exists(readme) else None   # the README is written by hand: keep it
if os.path.isdir(dst):
    shutil.rmtree(dst)
os.makedirs(dst)
if keep is not None:
    open(readme, 'w').write(keep)
if os.path.isdir(src_root):
    shutil.rmtree(src_root)   # only the takes the finished files come from
rec = json.load(open(os.path.join(final, 'finish-record.json')))
moved = {}
for r in rec['sounds']:
    if r['out'].startswith('help/candidates/'):
        continue
    os.makedirs(os.path.dirname(os.path.join(dst, r['out'])), exist_ok=True)
    shutil.copy2(os.path.join(final, r['out']), os.path.join(dst, r['out']))
    src = r['from']
    if src.startswith(os.path.join(S, 'takes')):
        take_id = os.path.basename(os.path.dirname(src))
        name = os.path.basename(src)
        os.makedirs(os.path.join(src_root, take_id), exist_ok=True)
        if src not in moved:
            shutil.copy2(src, os.path.join(src_root, take_id, name))
            j = src[:-4] + '.json'
            if os.path.exists(j):
                shutil.copy2(j, os.path.join(src_root, take_id, name[:-4] + '.json'))
            moved[src] = f'audio/source/elevenlabs/sfx/roost/{take_id}/{name}'
        r['from'] = moved[src]
    else:
        raise SystemExit(f'{r["out"]}: its source {src} is not a take; add it by hand')
rec['sounds'] = [r for r in rec['sounds'] if not r['out'].startswith('help/candidates/')]
for r in rec['sounds']:
    r['file'] = f"audio/game/roost/{r.pop('out')}"
json.dump(rec, open(os.path.join(dst, 'finish-record.json'), 'w'), indent=1)
cue_table.main.__globals__['sys'].argv = ['cue_table.py', os.path.join(dst, 'cues.json')]
cue_table.main()


def sid(path):
    """audio/game/roost/chalk/mark-01.wav -> chalk.mark.01; gearling/wheels-loop.wav -> gearling.wheels.loop"""
    rel = path[len('audio/game/roost/'):-4]
    group, name = rel.split('/')
    m = re.match(r'(.+?)-(\d\d|loop|alt)$', name)
    return f"{group}.{m.group(1)}.{m.group(2)}" if m else f"{group}.{name}"


lines = ["  # roost-sounds: begin (made by tools/audio/roost/install.py; edit there, not here)",
         "  # Rafi's roost (lane roost-sounds, 2026-12-06): chalk on Rafi's board, a Gearling landing on its perch, each",
         "  # Gearling family's moving sound and Tassel's help offer. ElevenLabs sound effects (eleven_text_to_sound_v3,",
         "  # wav_48000); every take, its prompt and its blind rounds are in audio/source/elevenlabs/sfx/roost/<take>/",
         "  # (take<N>.json) and audio/game/roost/finish-record.json (which take, every edit, the gain and why). Finished by",
         "  # tools/audio/roost/finish_roost.py: mono, cut to the moment, the voices-and-sounds skill's levels (one-shots",
         "  # -18 LUFS momentary or the -1.5 dBTP cap, loops -23 LUFS integrated), each family evened to its median.",
         "  # When and how loud each plays: audio/game/roost/cues.json (tools/audio/roost/cue_table.py)."]
for r in sorted(rec['sounds'], key=lambda r: r['file']):
    lines.append(f"  - {{id: {sid(r['file'])}, file: {r['file']}, from: {r['from']}}}")
lines.append("  # roost-sounds: end")
man_path = os.path.join(R, 'audio/manifest.yaml')
man = open(man_path).read()
block = '\n'.join(lines) + '\n'
if '# roost-sounds: begin' in man:
    man = re.sub(r'  # roost-sounds: begin.*?  # roost-sounds: end\n', block, man, flags=re.S)
else:
    man = man.rstrip('\n') + '\n\n' + block
open(man_path, 'w').write(man)
print(len(rec['sounds']), 'sounds in', dst, '|', len(moved), 'source takes in', src_root, '| manifest block:', len(lines) - 9, 'ids')
