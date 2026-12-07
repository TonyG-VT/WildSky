"""Finish the picked takes into the roost's game sounds: mono, cut to the moment they play for, one gain to the
voices-and-sounds skill's targets, and a record of every edit.

  ~/.local/opt/coacd-1.0.14/bin/python -I finish_roost.py SPEC.json OUT_DIR

SPEC.json: {"sounds": [{"out": "chalk/mark-01.wav", "from": "/path/take5.wav", "kind": "stroke", ...}, ...]}
kinds:
  oneshot  from the first sound (8 ms before the first 5 ms window within 40 dB of the peak) to where it has died 45 dB
           under its peak, plus 60 ms; 4 ms fade in, 30 ms fade out. Optional "start"/"end" (s) cut a stretch first.
  stroke   a chalk stroke as long as Rafi's: from the first sound for "stroke_s" seconds (Rafi's clips: 0.30 for a mark,
           0.33 for a cross), then the chalk lifts: a 35 ms fade, and nothing after. Optional "start" skips into the take.
  event    a stretch already cut ("start"/"end" in seconds of the take, e.g. from cut_events.py), 4 ms in, 30 ms out.
  loop     a loop: the whole take (or "start"/"end"); if its wrap jumps (level step over 1.5 dB between the last and first
           50 ms, or a sample jump over 6 times the median step), the last "seam" s (default 0.25) is crossfaded into the
           start (equal power); "speed" (default 1.0) resamples it first.
A loop may take "stereo": true (keeps both channels) and "smooth" (s: a slow level follower that evens its bumps). Every kind takes "highpass" and "lowpass" (Hz, 24 dB an octave, before the edit), "family" (sounds the game picks from at random for one cue: evened to their median), "gain_db" (an extra trim after levelling, default 0) and "pitch" (a resampling ratio, default 1.0: 1.03
plays 3% higher and shorter).
Levels: one-shots, strokes and events: the loudest 400 ms at -18 LUFS momentary (measured with half a second of
silence each side, so sounds shorter than 400 ms get a value); loops: -23 LUFS integrated; true
peak never over -1.5 dBTP (a capped sound ends quieter, and the record says so). 48 kHz, 16-bit, mono (a stereo loop keeps its two channels).
"""
import json
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.expanduser('~/.claude/skills/voices-and-sounds/scripts'))
from _audio import ebur128_array  # noqa: E402

SR = 48000


def read_any(path, stereo=False):
    import wave
    with wave.open(path) as w:
        sr, ch = w.getframerate(), w.getnchannels()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64).reshape(-1, ch) / 32768
    if sr != SR:
        raise SystemExit(f'{path}: {sr} Hz, not {SR}')
    return x if stereo and ch == 2 else x.mean(axis=1)


def read_mono(path):
    import wave
    with wave.open(path) as w:
        sr, ch = w.getframerate(), w.getnchannels()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64).reshape(-1, ch) / 32768
    if sr != SR:
        raise SystemExit(f'{path}: {sr} Hz, not {SR}')
    return x.mean(axis=1)


def write(path, x):
    import wave
    os.makedirs(os.path.dirname(path), exist_ok=True)
    ch = 1 if x.ndim == 1 else x.shape[1]
    y = np.clip(np.round(x * 32767), -32768, 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(ch); w.setsampwidth(2); w.setframerate(SR); w.writeframes(y.tobytes())


def resample(x, ratio):
    if abs(ratio - 1.0) < 1e-6:
        return x
    n = int(len(x) / ratio)
    return np.interp(np.arange(n) * ratio, np.arange(len(x)), x)


def highpass(x, hz):
    """Two second-order high-pass stages (24 dB an octave, like the game mixer's highpass): takes out the rumble a
    small thing's sound shouldn't have (round 3 heard the first float loop's rumble as a big tarp in a gale)."""
    from scipy.signal import butter, sosfilt
    sos = butter(2, hz, 'highpass', fs=SR, output='sos')
    return sosfilt(sos, sosfilt(sos, x, axis=0), axis=0)


def lowpass(x, hz):
    """Two second-order low-pass stages (24 dB an octave): softens the hard top of a click or a whirr (round 4 heard the
    first walk, shuffle and wheels rows as hard, bright and scratchy)."""
    from scipy.signal import butter, sosfilt
    sos = butter(2, hz, 'lowpass', fs=SR, output='sos')
    return sosfilt(sos, sosfilt(sos, x, axis=0), axis=0)


def smooth(x, win=0.05, floor=0.4, ceil=2.0):
    """Evens a loop's bumps: divides by a slow level follower (win seconds), the gain kept between floor and ceil, so
    clattery peaks settle and the roll stays steady (the last round heard the wheels loop alone as uneven clatter)."""
    m = x if x.ndim == 1 else x.mean(axis=1)
    n = max(1, int(win * SR))
    env = np.sqrt(np.convolve(m ** 2, np.ones(n) / n, 'same')) + 1e-9
    g = np.clip(np.median(env) / env, floor, ceil)
    g = np.convolve(g, np.ones(n) / n, 'same')
    return x * (g if x.ndim == 1 else g[:, None])


def env5(x):
    w = int(0.005 * SR)
    return np.array([np.abs(x[i:i + w]).max() for i in range(0, len(x), w)]), w


def fades(y, fin=0.004, fout=0.03):
    a, b = min(len(y), int(fin * SR)), min(len(y) // 2, int(fout * SR))
    if a:
        y[:a] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)
    if b:
        y[-b:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(b) / b)
    return y


def first_sound(x, below=40.0):
    e, w = env5(x)
    loud = np.where(e >= e.max() * 10 ** (-below / 20))[0]
    return int(loud[0]) * w if len(loud) else 0


def oneshot(x, s):
    e, w = env5(x)
    loud = np.where(e >= e.max() * 10 ** (-45 / 20))[0]
    a = max(0, int(loud[0]) * w - int(0.008 * SR))
    b = min(len(x), (int(loud[-1]) + 1) * w + int(0.06 * SR))
    return fades(x[a:b].copy()), {'cut_s': [round(a / SR, 3), round(b / SR, 3)]}


def stroke(x, s):
    a = max(0, first_sound(x, 35.0) - int(0.006 * SR))
    n = int(s['stroke_s'] * SR)
    y = x[a:a + n].copy()
    return fades(y, 0.003, 0.035), {'cut_s': [round(a / SR, 3), round((a + n) / SR, 3)], 'stroke_s': s['stroke_s']}


def event(x, s):
    a, b = int(s['start'] * SR), int(s['end'] * SR)
    return fades(x[a:b].copy()), {'cut_s': [s['start'], s['end']]}


def loop(x, s):
    seam = s.get('seam', 0.25)
    w50 = int(0.05 * SR)
    rms = lambda v: np.sqrt((v ** 2).mean()) + 1e-12
    step_db = 20 * np.log10(rms(x[-w50:]) / rms(x[:w50]))
    m = x if x.ndim == 1 else x.mean(axis=1)
    d = np.abs(np.diff(m))
    jump = abs(m[-1] - m[0]) / (np.median(d) + 1e-12)
    edits = {'wrap_level_step_db': round(float(step_db), 2), 'wrap_jump_x_median': round(float(jump), 1)}
    if abs(step_db) > 1.5 or jump > 6:
        f = int(seam * SR)
        t = np.linspace(0, np.pi / 2, f)
        if x.ndim == 2:
            t = t[:, None]
        head = x[:f] * np.sin(t) + x[-f:] * np.cos(t)
        x = np.concatenate([head, x[f:-f]])
        edits['seam_crossfade_s'] = seam
    return x.copy(), edits


def measure(y):
    """ebur128 of the sound with half a second of silence on each side: ffmpeg gives no momentary value for a clip
    shorter than its 400 ms window, so a short sound is measured as its loudest 400 ms with the quiet around it."""
    pad = np.zeros((int(0.5 * SR),) + y.shape[1:])
    return ebur128_array(np.concatenate([pad, y, pad]), SR)


def level(y, kind):
    m = measure(y)
    target = -23.0 if kind == 'loop' else -18.0
    ref = m['integrated'] if kind == 'loop' else m['momentaryMax']
    gain = target - ref
    capped = gain > -1.5 - m['truePeak']
    if capped:
        gain = -1.5 - m['truePeak']
    return y * 10 ** (gain / 20), round(gain, 2), capped


def main():
    spec, out_dir = json.load(open(sys.argv[1])), sys.argv[2]
    records = []
    for s in spec['sounds']:
        x = read_any(s['from'], stereo=bool(s.get('stereo')))
        if s['kind'] != 'event' and ('start' in s or 'end' in s):
            x = x[int(s.get('start', 0) * SR): int(s['end'] * SR) if 'end' in s else len(x)]
        if s['kind'] == 'loop' and s.get('speed', 1.0) != 1.0:
            x = resample(x, s['speed'])
        if s.get('highpass'):
            x = highpass(x, s['highpass'])
        if s.get('lowpass'):
            x = lowpass(x, s['lowpass'])
        if s.get('smooth'):
            x = smooth(x, s['smooth'])
        y, edits = {'oneshot': oneshot, 'stroke': stroke, 'event': event, 'loop': loop}[s['kind']](x, s)
        if s.get('highpass'):
            edits['highpass_hz'] = s['highpass']
        if s.get('lowpass'):
            edits['lowpass_hz'] = s['lowpass']
        if s.get('smooth'):
            edits['smooth_s'] = s['smooth']
        if s.get('pitch', 1.0) != 1.0:
            y = resample(y, s['pitch'])
            edits['pitch'] = s['pitch']
        y, gain, capped = level(y, s['kind'])
        if s.get('gain_db'):
            y *= 10 ** (s['gain_db'] / 20)
        path = os.path.join(out_dir, s['out'])
        write(path, y)
        after = measure(y)
        rec = {'out': s['out'], 'from': s['from'], 'kind': s['kind'], 'edits': edits, 'gain_db': gain, 'capped': capped,
               'extra_gain_db': s.get('gain_db', 0), 'seconds': round(len(y) / SR, 3),
               'loudness': {k: after[k] for k in ('integrated', 'momentaryMax', 'truePeak')}, 'why': s.get('why', '')}
        records.append(rec)
        print(f"{s['out']:34s} {rec['seconds']:5.2f} s  gain {gain:+6.2f}{' (TP cap)' if capped else ''}  "
              f"M {after['momentaryMax']} I {after['integrated']} TP {after['truePeak']}  {edits}")
    # Even each family: a sound louder (loudest 400 ms) than its family's median comes down to it, so the takes the game
    # picks from at random sound alike (the voices-and-sounds skill: level the steps of one surface together). Short,
    # peaky sounds stop at the true-peak cap under the -18 target, so they can only come down, never up; a member more
    # than 3 dB under the median is reported (drop it from the spec).
    fams = {}
    for s, rec in zip(spec['sounds'], records):
        if s.get('family'):
            fams.setdefault(s['family'], []).append(rec)
    for fam, recs in fams.items():
        med = float(np.median([r['loudness']['momentaryMax'] for r in recs]))
        for r in recs:
            m = r['loudness']['momentaryMax']
            r['family'] = fam
            if m > med + 0.05:
                path = os.path.join(out_dir, r['out'])
                y = read_any(path, stereo=True) * 10 ** ((med - m) / 20)
                write(path, y)
                r['family_trim_db'] = round(med - m, 2)
                r['loudness'] = {k: v for k, v in measure(y).items() if k in ('integrated', 'momentaryMax', 'truePeak')}
            elif m < med - 3:
                r['family_quiet_db'] = round(m - med, 2)
                print(f"QUIET {r['out']}: {m - med:+.1f} dB under the {fam} family's median")
        print(f"family {fam}: median {med:.1f} LUFS momentary, {len(recs)} sounds")
    json.dump({'made_by': 'tools/audio/roost/finish_roost.py', 'sounds': records}, open(os.path.join(out_dir, 'finish-record.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
