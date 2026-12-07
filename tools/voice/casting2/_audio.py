"""Shared helpers for the voices-and-sounds scripts: ffmpeg's loudness tools, noise floor, Opus copies, and WAV
reading and writing. ffmpeg-only parts use the standard library; the WAV helpers import numpy when called.

Collected 2026-11-26 from Riverheart's sound tools (~/ai-runs/riverheart/wed/granny-voice-b/tools/measure.py,
~/ai-runs/riverheart/content/sfx/tools/finish_sfx.py, listen_file.py). Not run on its own.
"""
import json
import os
import re
import shutil
import subprocess

FF = '/opt/homebrew/bin/ffmpeg' if os.path.exists('/opt/homebrew/bin/ffmpeg') else (shutil.which('ffmpeg') or 'ffmpeg')
FFPROBE = '/opt/homebrew/bin/ffprobe' if os.path.exists('/opt/homebrew/bin/ffprobe') else (shutil.which('ffprobe') or 'ffprobe')


def run(args):
    return subprocess.run(args, capture_output=True, text=True)


def loudnorm_to(src, dst, I=-23.0, TP=-1.5, LRA=11):
    """Two-pass ffmpeg loudnorm with linear=true (one gain for the whole file, no squashing), written as 48 kHz
    mono 16-bit WAV. Returns the second pass's JSON (normalization_type says if loudnorm fell back to dynamic)."""
    p1 = run([FF, '-hide_banner', '-nostats', '-i', src, '-af', f'loudnorm=I={I}:TP={TP}:LRA={LRA}:print_format=json', '-f', 'null', '-'])
    m = re.findall(r'\{[^{}]*\}', p1.stderr, re.S)
    if not m:
        raise RuntimeError(f'loudnorm could not measure {src}: {p1.stderr[-300:]}')
    j = json.loads(m[-1])
    f = (f"loudnorm=I={I}:TP={TP}:LRA={LRA}:measured_I={j['input_i']}:measured_TP={j['input_tp']}:measured_LRA={j['input_lra']}"
         f":measured_thresh={j['input_thresh']}:offset={j['target_offset']}:linear=true:print_format=json")
    p2 = run([FF, '-hide_banner', '-nostats', '-y', '-i', src, '-af', f, '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', dst])
    m2 = re.findall(r'\{[^{}]*\}', p2.stderr, re.S)
    if p2.returncode != 0:
        raise RuntimeError(f'loudnorm failed on {src}: {p2.stderr[-300:]}')
    return json.loads(m2[-1]) if m2 else {}


def opus_copy(src, dst, kbps=48):
    """The web copy as Riverheart's tools/audio/import-audio.mjs makes it: Opus in .ogg, VBR, 48 kHz, bitexact
    (the same input always gives the same bytes)."""
    p = run([FF, '-v', 'error', '-y', '-i', src, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
             '-c:a', 'libopus', '-b:a', f'{kbps}k', '-vbr', 'on', '-ar', '48000', dst])
    if p.returncode != 0:
        raise RuntimeError(f'opus encode failed on {src}: {p.stderr[-300:]}')


def astats_floor(path):
    """ffmpeg astats' 'Noise floor dB' for the whole file (None if it reports -inf or nothing)."""
    out = run([FF, '-hide_banner', '-nostats', '-i', path, '-af', 'astats=metadata=0:reset=0', '-f', 'null', '-']).stderr
    m = re.findall(r'Noise floor dB: (-?[\d.]+|-inf)', out)
    return float(m[-1]) if m and m[-1] != '-inf' else None


def ebur128(path):
    """Integrated loudness (LUFS), true peak (dBTP), loudest momentary (400 ms) loudness and LRA, from ffmpeg's ebur128.
    Silence reports -99."""
    p = run([FF, '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'])
    t = p.stderr
    cut = t.rfind('Summary:')
    if cut < 0:
        raise RuntimeError(f'ebur128 failed on {path}: {t[-300:]}')
    summ = t[cut:]
    num = lambda pat: float(re.search(pat, summ).group(1).replace('-inf', '-99')) if re.search(pat, summ) else -99.0
    ms = [float(v) for v in re.findall(r' M:\s*(-?[\d.]+)', t[:cut])]
    return {'integrated': num(r'I:\s+(-?[\d.]+|-inf) LUFS'), 'truePeak': num(r'Peak:\s+(-?[\d.]+|-inf) dBFS'),
            'momentaryMax': max(ms) if ms else -99.0, 'lra': num(r'LRA:\s+(-?[\d.]+|-inf) LU')}


def ebur128_array(x, sr=48000):
    """ebur128() of float samples in memory (n,) or (n, channels), piped to ffmpeg as 32-bit float, so nothing clips."""
    import numpy as np
    x = np.asarray(x, dtype=np.float32)
    if x.ndim == 1:
        x = x[:, None]
    p = subprocess.run([FF, '-hide_banner', '-nostats', '-f', 'f32le', '-ar', str(sr), '-ac', str(x.shape[1]), '-i', '-',
                        '-af', 'ebur128=peak=true', '-f', 'null', '-'], input=x.tobytes(), capture_output=True)
    t = p.stderr.decode('utf-8', 'replace')
    cut = t.rfind('Summary:')
    if cut < 0:
        raise RuntimeError(f'ebur128 failed: {t[-300:]}')
    summ = t[cut:]
    num = lambda pat: float(re.search(pat, summ).group(1).replace('-inf', '-99')) if re.search(pat, summ) else -99.0
    ms = [float(v) for v in re.findall(r' M:\s*(-?[\d.]+)', t[:cut])]
    return {'integrated': num(r'I:\s+(-?[\d.]+|-inf) LUFS'), 'truePeak': num(r'Peak:\s+(-?[\d.]+|-inf) dBFS'),
            'momentaryMax': max(ms) if ms else -99.0, 'lra': num(r'LRA:\s+(-?[\d.]+|-inf) LU')}


def duration(path):
    p = run([FFPROBE, '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path])
    return float(p.stdout.strip())


def read_wav(path, sr=48000, channels=None):
    """Any audio file decoded by ffmpeg to float64 samples, shape (n, channels). channels=None keeps the file's own."""
    import numpy as np
    if channels is None:
        p = run([FFPROBE, '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels', '-of', 'csv=p=0', path])
        channels = int(p.stdout.strip() or 1)
    raw = subprocess.run([FF, '-v', 'error', '-i', path, '-ac', str(channels), '-ar', str(sr), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64).reshape(-1, channels)


def write_wav(path, x, sr=48000):
    """float samples (n,) or (n, channels) in -1..1 to a 16-bit WAV."""
    import numpy as np
    import wave
    x = np.asarray(x)
    if x.ndim == 1:
        x = x[:, None]
    d = os.path.dirname(os.path.abspath(path))
    os.makedirs(d, exist_ok=True)
    y = np.clip(np.round(x * 32767), -32768, 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(x.shape[1]); w.setsampwidth(2); w.setframerate(sr); w.writeframes(y.tobytes())


def read_chapters(path):
    """A film's chapters as [(name, start_seconds)], from a JSON file with "chapters": [{"title" or "id", "startSeconds"}]
    (the shape of Riverheart's film.json) or a text file of "m:ss Name" lines (its chapters.txt)."""
    if path.endswith('.json'):
        j = json.load(open(path))
        return [(c.get('title') or c.get('id'), float(c['startSeconds'])) for c in j.get('chapters', []) if c.get('startSeconds') is not None]
    out = []
    for line in open(path):
        m = re.match(r'\s*(\d+):(\d+(?:\.\d+)?)\s+(.*)', line)
        if m:
            out.append((m.group(3).strip(), int(m.group(1)) * 60 + float(m.group(2))))
    return out


def read_pcm16(path):
    """A 16-bit WAV read exactly as stored (no resampling), as float64 (n, channels), and its rate."""
    import numpy as np
    import wave
    with wave.open(path) as w:
        sr = w.getframerate(); ch = w.getnchannels(); n = w.getnframes()
        assert w.getsampwidth() == 2, f'{path}: not 16-bit'
        x = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float64) / 32768
    return x.reshape(-1, ch), sr
