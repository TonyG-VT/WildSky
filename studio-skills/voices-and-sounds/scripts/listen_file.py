"""listen_file.py: a listening file for the user. The Mac's voice announces each item, then the item plays.

  ~/.local/opt/coacd-1.0.14/bin/python -I listen_file.py PLAN.json OUT.m4a
  (numpy is needed; Homebrew's python3 doesn't have it). Writes OUT.m4a and OUT.timeline.json (when each labelled
  step starts), and prints the start times for the .txt you write for the user.

PLAN.json: {"steps": [...], "sayVoice": "Samantha", "game": {...}}. Steps:
  {"say": "Voice 1."}                                  the Mac's voice says it
  {"wav": "a.wav", "times": 1, "after": 1.0}           a clip, played `times` times (0.6 s apart), then `after` s of quiet
                                                       (even mode: "seconds": 40 keeps the first 40 s, with a 2 s fade)
  {"gap": 0.5}                                         quiet
  {"alone": ["a.wav", "b.wav"], "between": 0.9, "after": 1.4}     game mode: clips one after another at the game's level
  {"mix": ["a.wav", "b.wav"]}                          game mode: the clips inside the game's own sound (see "game")
Any step may carry "label": its start time goes in the timeline (a say step's words are its label by default).

Two modes:
  Even (no "game" key; Riverheart's listen_file.py): every announcement and clip is evened to -20 LUFS (one gain each;
    clips under 0.6 s by their loudest 400 ms less 3 dB), then the whole file gets one gain to about -16 LUFS for a
    laptop's speakers, never above -1.5 dBTP. AAC 192 kbps, mono. Good for sound effects and lines heard one by one.
  Game ("game" key; Riverheart's make_listen.py): clips play as the game holds and plays them (evened to the game's
    clip loudness, through its Opus encode, times the voice bus gain), announcements at sayLufs, and "mix" steps lay
    the clips over the game's beds at their gains, with the beds fading in and out and ducking under each clip the way
    the game's mixer does, then the whole file goes through a copy of the game's master limiter. No final evening:
    the levels are the game's. AAC 256 kbps, stereo. Use it for casting: each candidate alone, then in the mix.
"game" keys (Riverheart's values shown as the defaults; set your game's own, from its mixer):
  "clipLufs": -23, "clipOpusKbps": 48, "voiceGain": 1.6, "sayLufs": -21,
  "beds": [{"file": "river.ogg", "gain": 0.32}, ...], "bedFade": [1.6, 2.4],
  "duck": {"gain": 0.4, "down": 0.18, "up": 0.7}, "mixTiming": {"leadIn": 2.4, "between": 1.3, "tail": 1.6, "after": 1.6},
  "limiter": "acompressor=threshold=-3dB:ratio=16:attack=3:release=200:knee=3:makeup=1.215:detection=peak:link=maximum",
  "start": 0.6
The default limiter copies a Web Audio DynamicsCompressor at threshold -3 dB, knee 3, ratio 16, attack 3 ms, release
200 ms; makeup 1.215 (about +1.7 dB) stands in for Chrome's own makeup gain (make_listen.py's choice).

From ~/ai-runs/riverheart/content/sfx/tools/listen_file.py (sound2 lane, 2026-11-24) and
~/ai-runs/riverheart/wed/granny-voice-b/tools/make_listen.py (granny-voice-b, 2026-11-26), joined and made general
for the voices-and-sounds skill, 2026-11-26.
"""
import json
import os
import subprocess
import sys
import tempfile

import numpy as np

sys.dont_write_bytecode = True   # no __pycache__ in the skill folder
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _audio import FF, ebur128, ebur128_array, loudnorm_to, read_wav  # noqa: E402

SR = 48000
GAME_DEFAULTS = {
    'clipLufs': -23.0, 'clipOpusKbps': 48, 'voiceGain': 1.6, 'sayLufs': -21.0, 'beds': [], 'bedFade': [1.6, 2.4],
    'duck': {'gain': 0.4, 'down': 0.18, 'up': 0.7}, 'mixTiming': {'leadIn': 2.4, 'between': 1.3, 'tail': 1.6, 'after': 1.6},
    'limiter': 'acompressor=threshold=-3dB:ratio=16:attack=3:release=200:knee=3:makeup=1.215:detection=peak:link=maximum',
    'start': 0.6,
}


def say_file(text, voice, tmp, idx):
    aiff = os.path.join(tmp, f'say{idx}.aiff')
    cmd = ['say'] + (['-v', voice] if voice else []) + ['-o', aiff, text]
    subprocess.run(cmd, check=True)
    return aiff


def silence(sec, ch):
    return np.zeros((int(round(sec * SR)), ch))


# ---- even mode ----

def even(x, target=-20.0):
    m = ebur128_array(x, SR)
    ref = m['integrated'] if m['integrated'] > -60 and len(x) > SR * 0.6 else m['momentaryMax'] - 3
    return x * 10 ** ((target - ref) / 20)


def build_even(plan, out, tmp):
    parts, t, timeline = [], 0.0, []
    voice = plan.get('sayVoice', 'Samantha')
    for i, step in enumerate(plan['steps']):
        label = step.get('label', step.get('say'))
        if label:
            timeline.append({'label': label, 'at': round(t, 2)})
        if 'gap' in step:
            parts.append(silence(step['gap'], 1)); t += step['gap']; continue
        if 'say' in step:
            x = even(read_wav(say_file(step['say'], voice, tmp, i), SR, 1))
            parts += [x, silence(0.45, 1)]; t += len(x) / SR + 0.45
        elif 'wav' in step:
            x = read_wav(step['wav'], SR, 1)
            if step.get('seconds') and len(x) > step['seconds'] * SR:   # long music: the first N seconds, 2 s fade out
                x = x[:int(step['seconds'] * SR)].copy()
                f = min(len(x), 2 * SR); x[-f:] *= np.linspace(1, 0, f)[:, None]
            x = even(x)
            n = step.get('times', 1)
            for k in range(n):
                parts.append(x); t += len(x) / SR
                if k + 1 < n:
                    parts.append(silence(0.6, 1)); t += 0.6
            parts.append(silence(step.get('after', 1.0), 1)); t += step.get('after', 1.0)
        elif 'alone' in step or 'mix' in step:
            raise SystemExit(f'step {i + 1}: "alone" and "mix" need a "game" section (game mode)')
    y = np.concatenate(parts)
    m = ebur128_array(y, SR)
    g = min(-16 - m['integrated'], -1.5 - m['truePeak'])
    y = y * 10 ** (g / 20)
    encode(y, out, ['-c:a', 'aac', '-b:a', '192k'], tmp)
    return y, timeline


# ---- game mode ----

def game_clip(path, g, tmp, idx):
    """The clip as the game holds it: evened to the game's clip loudness (two-pass, linear), through its Opus encode, decoded."""
    wav = os.path.join(tmp, f'clip{idx}.wav')
    loudnorm_to(path, wav, I=g['clipLufs'])
    src = wav
    if g['clipOpusKbps']:
        src = wav + '.ogg'
        subprocess.run([FF, '-v', 'error', '-y', '-i', wav, '-c:a', 'libopus', '-b:a', f"{g['clipOpusKbps']}k", '-vbr', 'on', '-ar', '48000', src], check=True)
    mono = read_wav(src, SR, 1)[:, 0]
    return np.stack([mono, mono], axis=1)


def loop_to(x, n, offset=0):
    reps = int(np.ceil((n + offset) / len(x))) + 1
    return np.tile(x, (reps, 1))[offset:offset + n]


def duck_env(n, events, duck):
    """1 normally, duck['gain'] while a clip plays, with linear glides down and back up like the game's mixer."""
    pts = [(0, 1.0)]
    for start, end in events:
        pts += [(start, None), (start + int(duck['down'] * SR), duck['gain']), (end, duck['gain']), (end + int(duck['up'] * SR), 1.0)]
    xs, ys, cur = [], [], 1.0
    for s, v in pts:
        if v is None:
            v = cur
        xs.append(min(max(s, 0), n - 1)); ys.append(v); cur = v
    xs.append(n - 1); ys.append(cur)
    return np.interp(np.arange(n), xs, ys)


def build_game(plan, out, tmp):
    g = {**GAME_DEFAULTS, **plan['game']}
    g['duck'] = {**GAME_DEFAULTS['duck'], **plan['game'].get('duck', {})}
    g['mixTiming'] = {**GAME_DEFAULTS['mixTiming'], **plan['game'].get('mixTiming', {})}
    voice = plan.get('sayVoice', 'Samantha')
    beds = [(read_wav(b['file'], SR, 2), float(b['gain'])) for b in g['beds']]
    parts, t, timeline, idx = [silence(g['start'], 2)], g['start'], [], 0
    for i, step in enumerate(plan['steps']):
        label = step.get('label', step.get('say'))
        if label:
            timeline.append({'label': label, 'at': round(t, 2)})
        if 'gap' in step:
            parts.append(silence(step['gap'], 2)); t += step['gap']
        elif 'say' in step:
            wav = os.path.join(tmp, f'say{i}.wav')
            loudnorm_to(say_file(step['say'], voice, tmp, i), wav, I=g['sayLufs'])
            x = read_wav(wav, SR, 2)
            gap = step.get('after', 0.7)
            parts += [x, silence(gap, 2)]; t += len(x) / SR + gap
        elif 'wav' in step or 'alone' in step:
            files = [step['wav']] * step.get('times', 1) if 'wav' in step else step['alone']
            between = step.get('between', 0.9 if 'alone' in step else 0.6)
            seg = []
            for k, f in enumerate(files):
                idx += 1
                seg.append(game_clip(f, g, tmp, idx) * g['voiceGain'])
                if k + 1 < len(files):
                    seg.append(silence(between, 2))
            seg = np.concatenate(seg)
            after = step.get('after', 1.4 if 'alone' in step else 1.0)
            parts += [seg, silence(after, 2)]; t += len(seg) / SR + after
        elif 'mix' in step:
            if not beds:
                raise SystemExit(f'step {i + 1}: a "mix" step needs game.beds')
            mt = g['mixTiming']
            clips = []
            for f in step['mix']:
                idx += 1
                clips.append(game_clip(f, g, tmp, idx))
            segs, events, pos = [silence(mt['leadIn'], 2)], [], int(mt['leadIn'] * SR)
            for k, c in enumerate(clips):
                events.append((pos, pos + len(c)))
                segs.append(c * g['voiceGain']); pos += len(c)
                gap = mt['between'] if k < len(clips) - 1 else mt['tail']
                segs.append(silence(gap, 2)); pos += int(round(gap * SR))
            v = np.concatenate(segs)
            total = len(v) + int(g['bedFade'][1] * SR)
            v = np.concatenate([v, silence(g['bedFade'][1], 2)])[:total]
            bed = np.zeros((total, 2))
            for x, gain in beds:
                bed += loop_to(x, total) * gain
            fade = np.ones(total)
            fin = int(g['bedFade'][0] * SR); fade[:fin] = np.linspace(0, 1, fin)
            fo = total - int(g['bedFade'][1] * SR); fade[fo:] = np.linspace(1, 0, total - fo)
            mix = v + bed * (fade * duck_env(total, events, g['duck']))[:, None]
            parts += [mix, silence(mt['after'], 2)]; t += total / SR + mt['after']
    y = np.concatenate(parts)
    if g.get('limiter'):
        src = os.path.join(tmp, 'full.f32'); y.astype(np.float32).tofile(src)
        dst = os.path.join(tmp, 'lim.f32')
        subprocess.run([FF, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', src, '-af', g['limiter'], '-f', 'f32le', dst], check=True)
        y = np.fromfile(dst, dtype=np.float32).astype(np.float64).reshape(-1, 2)
    encode(y, out, ['-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart'], tmp)
    return y, timeline


def encode(y, out, codec, tmp):
    src = os.path.join(tmp, 'out.f32')
    y = np.asarray(y, dtype=np.float32)
    y.tofile(src)
    subprocess.run([FF, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(y.shape[1]), '-i', src] + codec + [out], check=True)


def clock(s):
    return f'{int(s // 60)}:{s % 60:04.1f}'


def main():
    if len(sys.argv) != 3:
        print(__doc__.split('\n\n')[1], file=sys.stderr); sys.exit(2)
    plan = json.load(open(sys.argv[1]))
    out = sys.argv[2]
    for st in plan['steps']:
        for f in ([st['wav']] if 'wav' in st else []) + st.get('alone', []) + st.get('mix', []):
            if not os.path.exists(f):
                print(f'missing: {f}', file=sys.stderr); sys.exit(2)
    with tempfile.TemporaryDirectory() as tmp:
        y, timeline = (build_game if 'game' in plan else build_even)(plan, out, tmp)
    m = ebur128(out)   # the written file, as the user will hear it
    tl = os.path.splitext(out)[0] + '.timeline.json'
    json.dump({'file': out, 'seconds': round(len(y) / SR, 2), 'mode': 'game' if 'game' in plan else 'even',
               'loudness': m, 'timeline': timeline}, open(tl, 'w'), indent=1)
    print(f"wrote {out}: {len(y) / SR:.1f} s, {m['integrated']} LUFS, true peak {m['truePeak']} dBTP; timeline {tl}")
    for row in timeline:
        print(f"  {clock(row['at'])}  {row['label']}")


if __name__ == '__main__':
    main()
