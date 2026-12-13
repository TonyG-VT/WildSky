#!/opt/homebrew/bin/python3 -I
"""Each loud sound's loud part (the sound plan's BUILD-LIST 1.13; the voices-and-sounds skill's pitfall about lines
under a loud sound): the last moment its 10 ms level is within 20 dB of its peak, measured on every passed take's
master, not its length. A line that follows the sound waits until then (src/audio/cues.ts lineWaitMs).

    /opt/homebrew/bin/python3 -I tools/audio/loud_parts.py [--check]

Writes content/sound/loud-parts.json; --check exits 1 when it would change.
"""
import array, json, math, os, subprocess, sys

LANE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FF = '/opt/homebrew/bin/ffmpeg'
# The loud sounds lines wait for: the ferry horn, the bell of ten, the mill starting, the island rising, the roots,
# and Orin's strikes.
LOUD = ['horn-toot', 'horn-pull', 'mill-start-smooth', 'island-level-rise', 'roots-grow-deep', 'orin-clock-chime', 'bell-of-ten']
UNDER_PEAK_DB = 20


def loud_end(path):
    raw = subprocess.run([FF, '-v', 'error', '-i', path, '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], capture_output=True, check=True).stdout
    x = array.array('h', raw)
    hop = 480
    levels = []
    for i in range(0, len(x) - hop + 1, hop):
        frame = x[i:i + hop]
        rms = math.sqrt(sum(v * v for v in frame) / hop) / 32768
        levels.append(20 * math.log10(rms + 1e-12))
    peak = max(levels)
    last = max(i for i, l in enumerate(levels) if l >= peak - UNDER_PEAK_DB)
    return round((last + 1) * hop / 48000, 3), round(len(x) / 48000, 3)


def main():
    pools = json.load(open(os.path.join(LANE, 'content/sound/pools.json')))['sounds']
    out = {}
    for name in LOUD:
        if name not in pools:
            continue
        takes = {}
        for t in pools[name]['takes']:
            end, length = loud_end(t['src'])
            takes[t['id']] = {'loudUntil': end, 'seconds': length}
        out[name] = {'takes': takes, 'worst': max(v['loudUntil'] for v in takes.values())}
    text = json.dumps({'format': 'aetherwild/loud-parts/1', 'underPeakDb': UNDER_PEAK_DB,
                       'note': 'Made by tools/audio/loud_parts.py from the passed takes\' masters. Do not edit: run it again.',
                       'pools': out}, indent=1) + '\n'
    path = os.path.join(LANE, 'content/sound/loud-parts.json')
    same = os.path.exists(path) and open(path).read() == text
    print(f"loud_parts: {len(out)} pools; " + ', '.join(f"{k} {v['worst']} s" for k, v in out.items()) + ('' if same else ' (changed)'))
    if '--check' in sys.argv:
        sys.exit(0 if same else 1)
    open(path, 'w').write(text)


if __name__ == '__main__':
    main()
