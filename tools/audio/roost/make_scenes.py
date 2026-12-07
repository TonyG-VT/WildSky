"""Play the finished roost sounds the way the game would, as WAV files for blind rounds and the user's listening file.

  ~/.local/opt/coacd-1.0.14/bin/python -I make_scenes.py FINAL_DIR AETHERWILD_DIR OUT_DIR

Writes OUT_DIR/seq-*.wav (each family's sounds in a row, the way code fires them: a random pick that never repeats the
last one, a touch higher or lower and louder or softer each time) and OUT_DIR/moment-*.wav (the roost's moments with
the counting chimes, at the cue table's gains: cue_table.GAINS), plus bad-mix controls for the moment round.
The game's own mixer (src/audio/mixer.ts: effects bus 0.9, beds 1.0) is left out on purpose: every sound here goes
to the same bus, so only the gains between them matter. Fixed seeds: every run writes the same files.
"""
import os
import sys
import wave

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cue_table import GAINS  # noqa: E402

SR = 48000


def read(path):
    with wave.open(path) as w:
        sr, ch = w.getframerate(), w.getnchannels()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64).reshape(-1, ch) / 32768
    assert sr == SR, path
    return x.mean(axis=1)


def write(path, x, peak_ceiling=0.89):
    pk = np.abs(x).max()
    if pk > peak_ceiling:   # never clip a scene: one gain down for the whole file (reported)
        x = x * peak_ceiling / pk
        print(f'  {os.path.basename(path)}: lowered {20 * np.log10(peak_ceiling / pk):.1f} dB to stay under the ceiling')
    y = np.clip(np.round(x * 32767), -32768, 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(y.tobytes())


def resample(x, ratio):
    if abs(ratio - 1) < 1e-6:
        return x
    n = int(len(x) / ratio)
    return np.interp(np.arange(n) * ratio, np.arange(len(x)), x)


def lay(total, events):
    out = np.zeros(int(total * SR))
    for at, x, g in events:
        o = int(at * SR)
        n = min(len(x), len(out) - o)
        out[o:o + n] += g * x[:n]
    return out


def picks(files, n, rng):
    last, out = None, []
    for _ in range(n):
        choice = [f for f in files if f != last] or files
        f = choice[int(rng.integers(len(choice)))]
        out.append(f)
        last = f
    return out


def sequence(files, n, every, rng, gain, jitter=0.0, pitch=0.04, level_db=1.5, lead=0.3, tail=0.8):
    clips = {f: read(f) for f in files}
    events, t = [], lead
    for f in picks(files, n, rng):
        x = resample(clips[f], 1 + rng.uniform(-pitch, pitch))
        events.append((t + rng.uniform(-jitter, jitter), x, gain * 10 ** (rng.uniform(-level_db, 0) / 20)))
        t += every
    return lay(t + tail, events)


def tail_fade(x, seconds=0.4):
    """A loop played a few times for listening ends with a short fade, not mid-sound (the listen-back heard the shuffle
    stop dead at the end of its part)."""
    n = min(len(x), int(seconds * SR))
    x = x.copy()
    x[-n:] *= np.linspace(1, 0, n)
    return x


def main():
    final, aw, out = sys.argv[1], sys.argv[2], sys.argv[3]
    os.makedirs(out, exist_ok=True)
    F = lambda *p: os.path.join(final, *p)
    fam = lambda pre: sorted(os.path.join(final, 'gearling', f) for f in os.listdir(F('gearling')) if f.startswith(pre))
    chime = lambda n: read(os.path.join(aw, 'audio/game/chimes', f'chime-{n:02d}.wav'))
    bed = read(os.path.join(aw, 'audio/game/ambience/wind-meadow.wav'))
    rng = np.random.default_rng(2026)

    # each family in a row
    write(os.path.join(out, 'seq-legs.wav'), sequence(fam('step-'), 12, 0.24, rng, GAINS['gearling.step'], jitter=0.015))
    if os.path.exists(F('gearling', 'shuffle-loop.wav')):   # round 5: the shuffle is a loop (cut single steps were heard as clacks)
        x = read(F('gearling', 'shuffle-loop.wav'))
        write(os.path.join(out, 'seq-shuffle.wav'), tail_fade(GAINS['gearling.shuffle'] * np.concatenate([x, x])))
    else:
        write(os.path.join(out, 'seq-shuffle.wav'), sequence(fam('shuffle-'), 14, 0.13, rng, GAINS['gearling.shuffle'], jitter=0.01))
    write(os.path.join(out, 'seq-rock.wav'), sequence(fam('rock-'), 5, 0.6, rng, GAINS['gearling.rock'], pitch=0.03))
    write(os.path.join(out, 'seq-spring.wav'), sequence(fam('spring-'), 4, 0.75, rng, GAINS['gearling.spring'], pitch=0.03))
    for name, key in (('wheels', 'gearling.wheels'), ('float', 'gearling.float')):
        if not os.path.exists(F('gearling', f'{name}-loop.wav')):
            continue
        x = read(F('gearling', f'{name}-loop.wav'))
        write(os.path.join(out, f'seq-{name}.wav'), tail_fade(GAINS[key] * np.concatenate([x, x])))
    marks = sorted(os.path.join(final, 'chalk', f) for f in os.listdir(F('chalk')) if f.startswith('mark-'))
    crosses = sorted(os.path.join(final, 'chalk', f) for f in os.listdir(F('chalk')) if f.startswith('cross-'))
    m = picks(marks, 4, rng)
    write(os.path.join(out, 'seq-chalk-five.wav'),
          lay(7.0, [(0.3 + 1.5 * i, read(f), GAINS['chalk.mark']) for i, f in enumerate(m)] + [(6.3, read(crosses[0]), GAINS['chalk.cross'])]))

    # the roost's moments: Gearlings 4, 5 and 6 land 1.5 s apart (counting on from 3); at each landing its perch's
    # chime and the landing, and Rafi's chalk stroke 0.45 s later (his clips touch the slate 0.43 to 0.50 s in)
    lands = sorted(os.path.join(final, 'perch', f) for f in os.listdir(F('perch')) if f.startswith('land-'))
    ev = []
    for i, n in enumerate((4, 5, 6)):
        t = 0.6 + 1.5 * i
        ev += [(t, chime(n), GAINS['chime']), (t, read(lands[i % len(lands)]), GAINS['perch.land']),
               (t + 0.45, read(crosses[0] if n == 5 else m[i % len(m)]), GAINS['chalk.cross' if n == 5 else 'chalk.mark'])]
    total = 0.6 + 1.5 * 2 + 2.6
    scene = lay(total, ev)
    bedpart = bed[:len(scene)] * GAINS['bed.wind']
    write(os.path.join(out, 'moment-three-land.wav'), scene + bedpart)
    # bad mixes for the moment round: the landing 12 dB too loud (it covers the chimes), and a metal clang instead
    loud = lay(total, [(a, x, g * (4.0 if x is not None and g == GAINS['perch.land'] else 1.0)) for a, x, g in ev])
    write(os.path.join(out, 'control-moment-loud.wav'), loud + bedpart)
    S = os.path.dirname(os.path.normpath(final))
    clang = read(os.path.join(S, 'takes/ctl-landing-clang/take1.wav'))
    clang = clang / np.abs(clang).max() * 0.5
    bad = lay(total, [(a, clang if g == GAINS['perch.land'] else x, g) for a, x, g in ev])
    write(os.path.join(out, 'control-moment-clang.wav'), bad + bedpart)

    # the help offer as the child hears it: a counting chime, then quiet, then the offer over the wind
    hdir = F('help', 'candidates') if os.path.isdir(F('help', 'candidates')) else F('help')
    helps = sorted(os.path.join(hdir, f) for f in os.listdir(hdir) if f.endswith('.wav'))
    for h in helps:
        name = os.path.basename(h)[:-4].replace('offer-', '')
        x = lay(5.0, [(0.5, chime(4), GAINS['chime']), (2.8, read(h), GAINS['help.offer'])])
        write(os.path.join(out, f'moment-help-{name}.wav'), x + bed[:len(x)] * GAINS['bed.wind'])
    # bad offers for the help round: a struck xylophone note, a phone's ding and a cartoon wand sparkle in the offer's place
    for tag, take in (('note', 'ctl-xylophone'), ('ding', 'ctl-phone-ding'), ('sparkle', 'ctl-wand')):
        y = read(os.path.join(S, 'takes', take, 'take1.wav'))
        y = y / np.abs(y).max() * 0.5
        x = lay(5.0, [(0.5, chime(4), GAINS['chime']), (2.8, y, GAINS['help.offer'])])
        write(os.path.join(out, f'control-help-{tag}.wav'), x + bed[:len(x)] * GAINS['bed.wind'])
    print('scenes in', out)


if __name__ == '__main__':
    main()
