"""finish_sfx.py: finish a picked sound take for a game: one gain to a loudness target, with the edits Riverheart's sounds
got first (silence trimmed off a one-shot, a seamless loop for ambience or music, loud stretches cut out of a loop).

  ~/.local/opt/coacd-1.0.14/bin/python -I finish_sfx.py KIND IN [IN ...] --out OUT.wav [options] [--json RECORD.json]
(numpy is needed; Homebrew's python3 doesn't have it.) Input: 16-bit WAV (ElevenLabs' wav_48000, or pcm_48000 wrapped
with ffmpeg -f s16le -ar 48000 -ac 2). Output: 16-bit WAV, same rate and channels.

KIND
  oneshot  [--trim]  one gain so the loudest 400 ms (EBU momentary) sits at --target (default -18 LUFS).
           --trim first cuts what is quieter than 45 dB under the peak before and after the sound, keeping 8 ms in front
           and 60 ms after, with a 4 ms fade in and a 30 ms fade out (so the sound starts when its cue fires).
  bed      one gain to --target integrated (default -23 LUFS), no edit. For a take that already loops (ElevenLabs'
           sound-effect --loop true) or a bed that doesn't loop.
  loop     IN [IN ...]: the takes joined with --join second equal-power crossfades (default 1.0); then each --cut A-B
           (seconds of the joined audio) cut out, its ends joined with a --cut-fade crossfade centred on the cut
           (default 0.4); then the last --seam seconds crossfaded into the first and those first seconds dropped
           (default 0.25), so the end flows into the start; then one gain to --target integrated (default -23).
  music    the piece kept from --head seconds in (default 4) to before any closing fade (the last half second within
           4 dB of the piece's median level, less 0.5 s, and at least --tail seconds before the end, default 4), its
           last --fade seconds (default 4) crossfaded (equal power) into the --fade seconds before the start; then one
           gain to --target integrated (default -23). --head must be at least --fade.
  measure  FILE [FILE ...]: integrated, true peak, loudest momentary and LRA of each file (ffmpeg ebur128), one JSON line each.
Every gain is capped so the true peak stays at or under --tp (default -1.5 dBTP); a peaky take then ends up quieter
than its target, and the printed line shows it.

Prints: OUT  seconds  gain -> I M TP. --json writes the same as a record (in, out, kind, edits, gainDb, loudness).

From ~/ai-runs/riverheart/content/sfx/tools/finish_sfx.py (one-shots, beds, music; 2026-11-25) and sound3_finish.py
(loops, cuts, joins, the door's trim; 2026-11-25), made general for the voices-and-sounds skill 2026-11-26: the game's
sound list, manifest and creature-sound branch are left out. Proven by rebuilding seven of Riverheart's finished sounds
sample for sample from copies of their takes (see the skill's Scripts section).
"""
import argparse
import json
import os
import sys
import tempfile

import numpy as np

sys.dont_write_bytecode = True   # no __pycache__ in the skill folder
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _audio import ebur128, read_pcm16, write_wav  # noqa: E402


def trim(x, sr, below_db=-45, lead=0.008, tail=0.06):
    mono = np.abs(x).max(axis=1)
    win = max(1, int(0.005 * sr))
    env = np.array([mono[i:i + win].max() for i in range(0, len(mono), win)])
    loud = np.where(env >= env.max() * 10 ** (below_db / 20))[0]
    if len(loud) == 0:
        return x
    a = max(0, int(loud[0]) * win - int(lead * sr))
    b = min(len(x), (int(loud[-1]) + 1) * win + int(tail * sr))
    y = x[a:b].copy()
    fi = min(len(y), int(0.004 * sr))
    fo = min(len(y), int(0.03 * sr))
    y[:fi] *= np.linspace(0, 1, fi)[:, None]
    y[-fo:] *= np.linspace(1, 0, fo)[:, None]
    return y


def chain(parts, sr, fade=1.0):
    F = int(fade * sr)
    t = np.linspace(0, np.pi / 2, F)[:, None]
    x = parts[0]
    for y in parts[1:]:
        x = np.concatenate([x[:-F], x[-F:] * np.cos(t) + y[:F] * np.sin(t), y[F:]])
    return x


def splice(x, sr, cuts, fade=0.4):
    F = int(fade * sr)
    h = F // 2
    t = np.linspace(0, np.pi / 2, F)[:, None]
    for a, b in sorted(cuts, reverse=True):
        A, B = int(a * sr), int(b * sr)
        x = np.concatenate([x[:A - h], x[A - h:A - h + F] * np.cos(t) + x[B - h:B - h + F] * np.sin(t), x[B - h + F:]])
    return x


def seamless(x, sr, fade=0.25):
    F = int(fade * sr)
    t = np.linspace(0, np.pi / 2, F)[:, None]
    y = x[F:].copy()
    y[-F:] = x[-F:] * np.cos(t) + x[:F] * np.sin(t)
    return y


def loop_music(x, sr, head=4.0, tail=4.0, fade=4.0):
    mono = x.mean(axis=1)
    win = sr // 2
    rms = np.array([20 * np.log10(np.sqrt(np.mean(mono[i:i + win] ** 2)) + 1e-9) for i in range(0, len(mono) - win + 1, win)])
    med = np.median(rms)
    ok = np.where(rms >= med - 4)[0]
    end = min(len(x) - int(tail * sr), int(ok[-1]) * win) if len(ok) else len(x) - int(tail * sr)
    a, b, F = int(head * sr), end - win, int(fade * sr)
    out = x[a:b].copy()
    t = np.linspace(0, np.pi / 2, F)[:, None]
    out[-F:] = x[b - F:b] * np.cos(t) + x[a - F:a] * np.sin(t)
    return out, a / sr, b / sr


def measured(x, sr):
    # measured from the 16-bit file, as the Riverheart tools did, so the gain matches theirs to the sample
    with tempfile.TemporaryDirectory() as t:
        p = os.path.join(t, 'm.wav')
        write_wav(p, x, sr)
        return ebur128(p)


def parse_cut(s):
    try:
        a, b = (float(v) for v in s.split('-', 1))
    except ValueError:
        raise argparse.ArgumentTypeError(f'--cut wants A-B in seconds, like 3.7-13.05 (got {s!r})')
    if not b > a >= 0:
        raise argparse.ArgumentTypeError(f'--cut {s}: B must be after A')
    return a, b


def main():
    ap = argparse.ArgumentParser(description='Finish a sound take (see the header of this file)')
    ap.add_argument('kind', choices=['oneshot', 'bed', 'loop', 'music', 'measure'])
    ap.add_argument('inputs', nargs='+')
    ap.add_argument('--out')
    ap.add_argument('--target', type=float, help='LUFS: momentary max for oneshot (default -18), integrated otherwise (default -23)')
    ap.add_argument('--tp', type=float, default=-1.5, help='true-peak cap, dBTP (default -1.5)')
    ap.add_argument('--trim', action='store_true', help='oneshot: cut the silence before and after first')
    ap.add_argument('--cut', type=parse_cut, action='append', default=[], help='loop: a stretch to cut out, A-B seconds')
    ap.add_argument('--cut-fade', type=float, default=0.4)
    ap.add_argument('--seam', type=float, default=0.25)
    ap.add_argument('--join', type=float, default=1.0)
    ap.add_argument('--head', type=float, default=4.0)
    ap.add_argument('--tail', type=float, default=4.0)
    ap.add_argument('--fade', type=float, default=4.0)
    ap.add_argument('--json', help='write a record of what was done here')
    a = ap.parse_args()

    for f in a.inputs:
        if not os.path.exists(f):
            print(f'missing: {f}', file=sys.stderr)
            sys.exit(2)
    if a.kind == 'measure':
        for f in a.inputs:
            print(json.dumps({'file': f, **ebur128(f)}))
        return
    if not a.out:
        ap.error('--out is needed')
    if len(a.inputs) > 1 and a.kind != 'loop':
        ap.error('only loop takes more than one input')

    reads = [read_pcm16(f) for f in a.inputs]
    sr = reads[0][1]
    if any(r[1] != sr or r[0].shape[1] != reads[0][0].shape[1] for r in reads):
        ap.error('the inputs differ in rate or channels')
    x = reads[0][0]
    edits = []
    if a.kind == 'oneshot':
        target = -18.0 if a.target is None else a.target
        if a.trim:
            n0 = len(x)
            x = trim(x, sr)
            edits.append(f'trimmed: {n0 / sr:.3f} s to {len(x) / sr:.3f} s (quieter than 45 dB under the peak cut, 8 ms kept in front, 60 ms after)')
    else:
        target = -23.0 if a.target is None else a.target
    if a.kind == 'loop':
        if len(reads) > 1:
            x = chain([r[0] for r in reads], sr, a.join)
            edits.append(f'{len(reads)} takes joined, {a.join} s equal-power crossfades')
        for c0, c1 in a.cut:
            if c1 + a.cut_fade / 2 > len(x) / sr or c0 < a.cut_fade / 2:
                ap.error(f'--cut {c0}-{c1} runs past the audio ({len(x) / sr:.2f} s) with its crossfade')
        if a.cut:
            x = splice(x, sr, a.cut, a.cut_fade)
            edits.append(f'cut out {[list(c) for c in a.cut]} s, ends joined with a {a.cut_fade} s equal-power crossfade')
        if len(x) <= 2 * int(a.seam * sr):
            ap.error('the audio is too short for the seam')
        x = seamless(x, sr, a.seam)
        edits.append(f'the last {a.seam} s crossfaded (equal power) into the first {a.seam} s, which are then dropped')
    elif a.kind == 'music':
        if a.head < a.fade:
            ap.error('--head must be at least --fade (the crossfade reads the --fade seconds before the loop start)')
        x, s0, s1 = loop_music(x, sr, a.head, a.tail, a.fade)
        edits.append(f'kept {s0:.2f}-{s1:.2f} s, the last {a.fade} s crossfaded (equal power) into the {a.fade} s before {s0:.2f} s')

    m = measured(x, sr)
    gain = target - (m['momentaryMax'] if a.kind == 'oneshot' else m['integrated'])
    capped = gain > a.tp - m['truePeak']
    gain = min(gain, a.tp - m['truePeak'])
    y = x * 10 ** (gain / 20)
    write_wav(a.out, y, sr)
    after = ebur128(a.out)
    rec = {'in': a.inputs, 'out': a.out, 'kind': a.kind, 'edits': edits, 'target': target, 'gainDb': round(gain, 2),
           'cappedByTruePeak': capped, 'loudness': after, 'seconds': round(len(y) / sr, 3), 'channels': y.shape[1], 'sampleRate': sr}
    print(f"{a.out}  {rec['seconds']:.2f} s  gain {gain:+.2f} dB{' (true-peak cap)' if capped else ''} -> "
          f"I {after['integrated']} M {after['momentaryMax']} TP {after['truePeak']}")
    if a.json:
        json.dump(rec, open(a.json, 'w'), indent=1)


if __name__ == '__main__':
    main()
