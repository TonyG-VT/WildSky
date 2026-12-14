"""Check camera provenance and run the studio shake test on both copies of each film and each shot."""
import json
import math
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent.parent
SHAKE = Path.home() / '.claude/skills/build-checks/scripts/shake.py'
FPS = 30


def read(path):
    return json.loads(path.read_text())


def xyz(point):
    return [point[k] for k in 'xyz']


def check_camera(work, result, ranges):
    view = read(work / 'engine/film-view.json')
    poses = read(work / 'media/films/moves-camera.json')
    rig = read(work / 'model/rig-map.json')
    if len(poses) != result['frames'] or sorted(result['order']) != sorted(rig['clips']):
        raise ValueError('Missing moves or camera samples')
    if [name for name, _, _ in ranges] != result['order']:
        raise ValueError('A move has no interval')
    # Compare every actual PlayCanvas pose to the fitted orbit, including the
    # kit's eased dolly during the last 0.8 seconds before a distance change.
    yaw, pitch = map(math.radians, [view['yaw'], view['pitch']])
    direction = (math.sin(yaw)*math.cos(pitch), math.sin(pitch), math.cos(yaw)*math.cos(pitch))
    distances = [view['clipDistances'].get(name, view['distance']) for name in result['order']]
    distances.append(view['distance'])
    misses = []
    for i, (name, start, end) in enumerate(ranges):
        # partInfo publishes engine lengths rounded to four decimal places.
        clip = rig['clips'][name]
        duration = round(clip['length'], 4)
        seconds = duration * math.ceil(3 / duration) if clip['loop'] else duration + 0.7
        if end - start != round(seconds * FPS):
            raise ValueError(f'Unexpected duration for {name}')
        for n in range(start, end):
            u = max(0, 1 - (seconds - (n - start) / FPS) / min(0.8, seconds / 2))
            d = distances[i] + (distances[i+1] - distances[i]) * u*u*(3-2*u)
            expected = [t + d*v for t, v in zip(view['target'], direction)]
            pose = poses[n]
            if (math.dist(xyz(pose['target']), view['target']) > 1e-6 or
                    math.dist(xyz(pose['position']), expected) > 1e-6 or pose['fov'] != view['fov']):
                misses.append(n)
    if misses:
        yield f"{len(misses)}/{len(poses)} frames off design camera, first frame {misses[0]}"
    if (HERE / result['film']).resolve() != work / 'media/films/moves.mp4':
        yield 'Moves report points outside the verified build'


def shots(name, result):
    if name == 'jump':
        return []  # A single continuous shot, measured in full.
    if name == 'moves':
        markers = [(m['what'].split()[0], round(m['at']*FPS)) for m in result['timeline']
                   if m['what'].split()[0] in result['order']]
    else:
        markers = [(m['what'], round(m['at']*FPS)) for m in result.get('timeline', [])]
    if name == 'idle':
        markers = [('idle 1', 0), ('idle 2', result['frames']//2)]
    if not markers or markers[0][1] != 0:
        raise ValueError(f'Missing start of {name}')
    ends = [n for _, n in markers[1:]] + [result['frames']]
    if any(start >= end for (_, start), end in zip(markers, ends)):
        raise ValueError(f'Empty or overlapping shots in {name}')
    return [(label, start, end) for (label, start), end in zip(markers, ends)]


def check(work, names):
    errors = []
    for name in names:
        report = read(work / f'media/film-{name}.json')
        result = report['result']
        ranges = shots(name, result)
        if name == 'moves':
            errors.extend(check_camera(work, result, ranges))
        if not report['device']['isWebGPU'] or any(report[k] for k in
                ['pageErrors', 'consoleErrors', 'missing', 'requestsOutside']):
            errors.append(f'{name} failed engine health')
        if not result['shakePass'] or result['shakeExit'] != 0:
            errors.append(f'{name} failed the original shake check')
        for path in (work / f'media/films/{name}.mp4', work.parent / f'films/hopper-{name}.mp4'):
            for label, start, end in [('whole', 0, result['frames']), *ranges]:
                args = [] if label == 'whole' else ['--from', str(start/FPS), '--to', str(end/FPS)]
                run = subprocess.run([sys.executable, '-I', SHAKE, path, '--json', *args],
                                     stdout=subprocess.PIPE, text=True)
                if run.returncode not in (0, 1):
                    raise RuntimeError(f'Could not measure {path}')
                row, = json.loads(run.stdout)
                print(json.dumps(dict(row, shot=label, start=start, end=end)), flush=True)
                if run.returncode or row['fps'] != FPS or row['frames'] != end - start:
                    errors.append(f'{path.name} {label} [{start},{end}) {row["why"]}')
    if errors:
        raise SystemExit('\n'.join(errors))


if __name__ == '__main__':
    check(Path(sys.argv[1]).resolve(), sys.argv[2:] or ['blink', 'idle', 'face', 'turntable', 'moves', 'fold', 'jump'])
