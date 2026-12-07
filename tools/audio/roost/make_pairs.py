"""The help-offer chime's "is it like a counting chime?" round: each file is a counting chime (or the hollow stand-in),
a pause, then a candidate, as a child would hear them at the roost. The listener says whether the second sound is the
same kind of sound as the first. Controls are second sounds that ARE the same kind: another counting chime, and the
counting chime's own bar at a pitch off its scale (made with chimes.py's strike), so a listener who can't hear "same
kind" voids the batch.

  ~/.local/opt/coacd-1.0.14/bin/python -I make_pairs.py SOUNDS_DIR AETHERWILD_DIR OUT_PLAN.json [CANDIDATES]
CANDIDATES: comma-separated elN (ElevenLabs take N of help-chime) and hc-* (code) names; default: round 1's 15.
Writes SOUNDS_DIR/pairs/*.wav (48 kHz mono, each half levelled to the same peak) and a blind_round.py classify plan.
"""
import importlib.util
import json
import os
import sys
import wave

import numpy as np

RATE = 48000


def read_mono(p):
    with wave.open(p) as w:
        sr, ch = w.getframerate(), w.getnchannels()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64).reshape(-1, ch) / 32768
    assert sr == RATE, p
    return x.mean(axis=1)


def write(p, x):
    y = np.clip(np.round(x * 32767), -32768, 32767).astype('<i2')
    with wave.open(p, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(y.tobytes())


def norm(x, peak_db=-6.0):
    return x / max(1e-9, np.abs(x).max()) * 10 ** (peak_db / 20)


def pair(first, second, gap=0.9):
    a = norm(first)[: int(1.6 * RATE)]
    fade = int(0.25 * RATE)
    a[-fade:] *= np.linspace(1, 0, fade)
    return np.concatenate([np.zeros(int(0.15 * RATE)), a, np.zeros(int(gap * RATE)), norm(second), np.zeros(int(0.2 * RATE))])


def main():
    S, AW, out_plan = sys.argv[1], sys.argv[2], sys.argv[3]
    chimes = os.path.join(AW, 'audio/game/chimes')
    spec = importlib.util.spec_from_file_location('chimes', os.path.join(AW, 'tools/audio/chimes.py'))
    ch = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ch)
    off_scale = np.array(ch.strike(601.0, ch.CHIME_MODES, 2.0, ch.CHIME_MALLET, seed=99, darken=ch.CHIME_DARKEN))
    od = os.path.join(S, 'pairs')
    os.makedirs(od, exist_ok=True)
    c4, c7 = read_mono(os.path.join(chimes, 'chime-04.wav')), read_mono(os.path.join(chimes, 'chime-07.wav'))
    hollow = read_mono(os.path.join(S, 'code/help-chime/ref-hollow-c5.wav'))
    names = sys.argv[4].split(',') if len(sys.argv) > 4 else [f'el{n}' for n in range(1, 10)] + ['hc-a1', 'hc-a2', 'hc-a3', 'hc-b1', 'hc-b2', 'hc-d1']
    cands = {n: (os.path.join(S, 'takes/help-chime', f'take{n[2:]}.wav') if n.startswith('el') else os.path.join(S, 'code/help-chime', f'{n}.wav')) for n in names}
    sounds = {}
    for cid, path in cands.items():
        x = read_mono(path)
        takes = {}
        for tag, first in (('after-count', c4), ('after-count7', c7), ('after-hollow', hollow)):
            f = os.path.join(od, f'{cid}-{tag}.wav')
            write(f, pair(first, x))
            takes[tag] = f
        sounds[cid] = {'want': 'Tassel\'s help offer, heard after a counting note or the hollow note', 'takes': takes}
    controls = {}
    for tag, first, second in (('same-a', c4, read_mono(os.path.join(chimes, 'chime-06.wav'))),
                               ('same-b', c7, off_scale),
                               ('same-c', hollow, read_mono(os.path.join(S, 'code/help-chime/ref-hollow-a4.wav')))):
        f = os.path.join(od, f'control-{tag}.wav')
        write(f, pair(first, second))
        controls[f'control-{tag}'] = {'want': 'same kind', 'file': f}
    plan = {'kind': 'classify', 'about': 'pairs', 'batch': 15, 'pass': 'different-kind',
            'answers': {'same-kind': 'the second sound is the same kind of sound as the first: it could be another note of the same instrument, or the same kind of struck note or bell',
                        'different-kind': 'the second sound is clearly a different kind of sound from the first, so nobody would take it for another note of that instrument'},
            'sounds': sounds, 'controls': controls}
    json.dump(plan, open(out_plan, 'w'), indent=1)
    print(len(cands) * 3, 'pair files and', len(controls), 'controls in', od)


if __name__ == '__main__':
    main()
