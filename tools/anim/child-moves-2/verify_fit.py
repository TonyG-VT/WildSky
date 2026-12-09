"""Measure skin clearance on each authored sample, in the Blender rig's Z-up axes."""
import json
import sys
from pathlib import Path
import numpy as np
import fit_moves as fit

C = fit.C
IDENTITY = np.eye(3)


def fixture_distances(move, skin, centre, turn):
    def box(origin, extent):
        return C.sd_box(skin, centre + turn @ origin, turn, np.asarray(extent) / 2)

    if move in ('pickup-waist', 'place-exact'):
        yield 'bench board', C.sd_box(skin, np.array([0, -.333, .552]), IDENTITY, [.235, .1375, .017])
        for x in [-.17, .17]:
            for y in [-.435, -.233]:
                yield 'bench legs', C.sd_box(skin, [x, y, .268], IDENTITY, [.0165, .018, .2675])
    if move == 'carry-large':
        yield 'crate box', box([0, 0, -.047], [.231, .175, .132])
        yield 'crate lid', box([0, 0, .023], [.236, .181, .015])
    if move in ('push', 'pull'):
        yield 'cart floor', box([0, -.250, -.559], [.35, .43, .023])
        for y in [-.450, -.055]:
            yield 'cart ends', box([0, y, -.491], [.34, .022, .125])
        for x in [-.163, .163]:
            for z in [-.534, -.469]:
                yield 'cart slats', box([x, -.249, z], [.017, .400, .049])
    if move == 'carry-long':
        # The independent GLB check measures palm, fingers and thumb on the grip.
        others = np.concatenate([v for k, v in C.PIDX.items() if k != 'R_hand'])
        yield 'staff shaft against the rest of the child', C.sd_cyl(skin[others], centre, turn[:, 1], .014, .49)


def verify(archive):
    data = np.load(archive)
    rows = []
    for entry in json.loads(str(data['manifest']))['clips']:
        move = entry['id']
        worst, obstacles, lowest = {}, {}, float('inf')
        for f, (r, p, centre, turn) in enumerate(zip(*(data[move+'_'+k] for k in ['R', 'P', 'prop', 'turn']))):
            depths, skin = C.skin_depths(r, p)
            lowest = min(lowest, float(skin[:, 2].min()))
            for part, mm in depths.items():
                if mm > worst.get(part, [0, 0])[0]:
                    worst[part] = [float(mm), f]
            for name, distance in fixture_distances(move, skin, centre, turn):
                worst_mm = max(0., -1000 * float(distance.min()))
                obstacles[name] = max(worst_mm, obstacles.get(name, 0))
        rows.append(dict(move=move, frames=entry['frames'], minFloorHeightMm=round(lowest*1000, 3),
                         limbOverlapMm={k: [round(mm, 3), frame] for k, (mm, frame) in worst.items()},
                         fixtureOverlapMm={k: round(mm, 3) for k, mm in obstacles.items()}))
    return rows


if __name__ == '__main__':
    result = verify(sys.argv[1])
    Path(sys.argv[2]).write_text(json.dumps(result, indent=2)+'\n')
    for row in result:
        print(row['move'], max((v[0] for v in row['limbOverlapMm'].values()), default=0), row['fixtureOverlapMm'], row['minFloorHeightMm'])
    if any(max((v[0] for v in row['limbOverlapMm'].values()), default=0) > 2 or
           max(row['fixtureOverlapMm'].values(), default=0) > 2 or row['minFloorHeightMm'] < -2 for row in result):
        raise SystemExit(1)
