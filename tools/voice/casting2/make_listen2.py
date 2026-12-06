"""Write the listening-file plan for the second voice round (casting/listen2-plan.json) from casting/choices.json, with
a 4 ms fade-in and an 8 ms fade-out on every clip, then run listen_file.py on it in game mode (the first voices run's
settings: clips at -23 LUFS through Opus 48 kbps, voice bus 1.6, the meadow wind bed, ducking to 0.4).
Run with the coacd python:  ~/.local/opt/coacd-1.0.14/bin/python -I tools/make_listen2.py
choices.json: {"tassel": [{"letter","slug","pick":bool}], "boys": [{"letter","slug","pick_for":"look 1"|null}],
               "girls": [...], "rafi": {"dir","slug"}, "lines": {"tassel": [keys], "kids": [keys]}, "mix_line": {...}}"""
import json, os, subprocess, sys
B = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(B)
FF = '/opt/homebrew/bin/ffmpeg'; FP = '/opt/homebrew/bin/ffprobe'
C = json.load(open('casting/choices.json'))
os.makedirs('casting/clips', exist_ok=True)
def clip(src, name):
    out = os.path.join(B, 'casting', 'clips', name + '.wav')
    dur = float(subprocess.run([FP, '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], capture_output=True, text=True).stdout)
    subprocess.run([FF, '-v', 'error', '-y', '-i', src, '-af', f'afade=t=in:st=0:d=0.004,afade=t=out:st={max(0, dur - 0.008):.3f}:d=0.008',
                    '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', out], check=True)
    return out
def take(part, slug, line):
    best = C.get('takes', {}).get(f'{part}/{slug}.{line}')
    return best or os.path.join(B, 'takes', part, f'{slug}.{line}.t1.wav')
steps = [{'say': C['intro'], 'label': 'intro'}, {'gap': 0.8}]
def add_voice(title, label, part, slug, lines, mix_line):
    files = [clip(take(part, slug, l), f'{part}-{slug}.{l}') for l in lines]
    steps.append({'say': title, 'label': label})
    steps.append({'alone': files, 'between': 0.8, 'after': 0.9})
    steps.append({'say': 'In the game.', 'label': label + ', in the game'})
    steps.append({'mix': [files[lines.index(mix_line)]]}); steps.append({'gap': 1.0})
steps.append({'say': C['tassel_intro'], 'label': 'Tassel'}); steps.append({'gap': 0.5})
for o in C['tassel']:
    add_voice(f"Tassel, {o['letter']}." + (' My pick.' if o.get('pick') else ''), f"Tassel, {o['letter']} ({o['slug']})" + (', my pick' if o.get('pick') else ''),
              'tassel', o['slug'], C['lines']['tassel'], C['mix_line']['tassel'])
for group in ('boys', 'girls'):
    steps.append({'say': C[group + '_intro'], 'label': group}); steps.append({'gap': 0.5})
    for o in C[group]:
        t = f"{C[group + '_word']} voice {o['letter']}." + (f" My pick for {o['pick_for']}." if o.get('pick_for') else '')
        add_voice(t, f"{C[group + '_word']} voice {o['letter']} ({o['slug']})" + (f", my pick for {o['pick_for']}" if o.get('pick_for') else ''),
                  'kids', o['slug'], C['lines']['kids'], C['mix_line']['kids'])
# the five picks one after another, saying hi as on the look-pick screen, then Rafi's voice for comparison
his = [clip(take('kids', s, 'h1'), f'kids-{s}.h1') for s in C['look_order']]
steps.append({'say': C['lookpick_say'], 'label': 'my five picks saying hi, looks 1 to 5'})
steps.append({'alone': his, 'between': 1.0, 'after': 1.2})
rf = [clip(os.path.join(C['rafi']['dir'], f"{C['rafi']['slug']}.{l}.t1.wav"), f"rafi-{C['rafi']['slug']}.{l}") for l in C['rafi']['lines']]
steps.append({'say': C['rafi_say'], 'label': "Rafi's voice (Chutki), for comparison"})
steps.append({'alone': rf, 'between': 0.8, 'after': 1.0})
steps.append({'say': C['outro'], 'label': 'end'})
plan = {'sayVoice': 'Samantha', 'game': {'clipLufs': -23, 'clipOpusKbps': 48, 'voiceGain': 1.6, 'sayLufs': -21,
        'beds': [{'file': '/Users/tony.guillaro/Code/nerdy-games/.helpers/aetherwild-voices/audio/game/ambience/wind-meadow.wav', 'gain': 1.0}],
        'duck': {'gain': 0.4, 'down': 0.18, 'up': 0.7}}, 'steps': steps}
json.dump(plan, open('casting/listen2-plan.json', 'w'), indent=1)
out = C['out']
raw = out[:-4] + '.raw.m4a'
r = subprocess.run([sys.executable, '-I', os.path.join(B, 'tools', 'listen_file.py'), 'casting/listen2-plan.json', raw], capture_output=True, text=True)
print(r.stdout[-5000:], r.stderr[-2000:])
os.replace(raw[:-4] + '.timeline.json', out[:-4] + '.timeline.json')
# game mode's limiter makeup can leave the true peak above -1.5 dBTP: lower the whole file by one gain until it isn't
def tp(f):
    e = subprocess.run([FF, '-hide_banner', '-nostats', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    import re
    return float(re.findall(r'Peak:\s+(-?[\d.]+) dBFS', e)[-1]), float(re.findall(r'I:\s+(-?[\d.]+) LUFS', e)[-1])
peak, lufs = tp(raw)
gain = min(0.0, -1.6 - peak)
subprocess.run([FF, '-v', 'error', '-y', '-i', raw, '-af', f'volume={gain:.2f}dB', '-c:a', 'aac', '-b:a', '256k', out], check=True)
os.unlink(raw)
peak2, lufs2 = tp(out)
print(f'final: gain {gain:.2f} dB, true peak {peak2:.1f} dBTP, {lufs2:.1f} LUFS')
tl = out[:-4] + '.timeline.json'; t = json.load(open(tl))
t['file'] = out; t['loudness'] = {'integrated': round(lufs2, 1), 'truePeak': round(peak2, 1), 'gainAfterMix': round(gain, 2)}
json.dump(t, open(tl, 'w'), indent=1)
