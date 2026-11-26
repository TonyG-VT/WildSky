#!/opt/homebrew/bin/python3 -I
"""frames.py: pull pictures out of a film to judge it: one frame, every frame of a stretch, a motion strip
(a stretch of frames tiled into one picture, read left to right, top to bottom) and a grid of pictures.

Made general from the look jobs' ffmpeg helpers in ~/ai-runs/riverheart/wed/look3 and look4 (frame.sh,
seq.sh, quad.sh) and check3's scripts/sheet.sh, which judged Riverheart's Build 3 and Build 4 films
(2026-11-26). ffmpeg is /opt/homebrew/bin/ffmpeg unless $FFMPEG says otherwise. Times are seconds (83.5)
or m:ss(.ms) (1:23.5); crops are ffmpeg's w:h:x:y in film pixels.

  frames.py info  FILM                                  length, size, frame rate, sound or not
  frames.py frame FILM T OUT.jpg [--crop w:h:x:y]       one frame at T, full size (or the crop)
  frames.py burst FILM START DUR OUTDIR [--crop ...]    every frame from START for DUR seconds, as OUTDIR/f-0001.png ...
  frames.py strip FILM START DUR FPS OUT.jpg [--crop w:h:x:y] [--grid 4x4] [--cell 480:270]
                                                        DUR*FPS frames tiled in one picture; prints each cell's film time
  frames.py grid  OUT.jpg PICTURE... [--cols 3] [--cell 640:360]
                                                        pictures side by side, in rows, black where a row is short
Exit 0 done, 1 ffmpeg failed, 2 a wrong call.
"""
import argparse, json, math, os, pathlib, subprocess, sys

FFMPEG = os.environ.get('FFMPEG', '/opt/homebrew/bin/ffmpeg')
FFPROBE = os.environ.get('FFPROBE', str(pathlib.Path(FFMPEG).with_name('ffprobe')))


def seconds(t):
    """83.5, '83.5', '1:23.5' or '0:01:23.5' as seconds."""
    parts = str(t).split(':')
    if len(parts) > 3:
        raise argparse.ArgumentTypeError(f'not a time: {t}')
    try:
        total = 0.0
        for p in parts:
            total = total * 60 + float(p)
    except ValueError:
        raise argparse.ArgumentTypeError(f'not a time: {t}')
    return total


def clock(s):
    m, sec = divmod(s, 60)
    return f'{int(m)}:{sec:05.2f}'


def run(args):
    r = subprocess.run([FFMPEG, '-hide_banner', '-loglevel', 'error', '-y', *args], capture_output=True, text=True)
    if r.returncode != 0:
        sys.stderr.write(r.stderr)
    return r.returncode


def info(film):
    out = subprocess.run([FFPROBE, '-v', 'error', '-show_entries',
                          'stream=codec_type,codec_name,width,height,avg_frame_rate:format=duration,size',
                          '-of', 'json', film], capture_output=True, text=True)
    if out.returncode != 0:
        sys.stderr.write(out.stderr)
        return None
    j = json.loads(out.stdout)
    v = next((s for s in j.get('streams', []) if s.get('codec_type') == 'video'), {})
    a = next((s for s in j.get('streams', []) if s.get('codec_type') == 'audio'), None)
    num, _, den = str(v.get('avg_frame_rate', '0/1')).partition('/')
    fps = float(num) / float(den or 1) if float(den or 1) else 0.0
    return {'seconds': float(j.get('format', {}).get('duration', 0)), 'width': v.get('width'), 'height': v.get('height'),
            'fps': round(fps, 3), 'video': v.get('codec_name'), 'sound': a.get('codec_name') if a else None,
            'bytes': int(j.get('format', {}).get('size', 0))}


def main(argv):
    ap = argparse.ArgumentParser(prog='frames.py', description='Pull pictures out of a film to judge it.')
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('info'); p.add_argument('film')
    p = sub.add_parser('frame'); p.add_argument('film'); p.add_argument('t', type=seconds); p.add_argument('out'); p.add_argument('--crop')
    p = sub.add_parser('burst'); p.add_argument('film'); p.add_argument('start', type=seconds); p.add_argument('dur', type=float)
    p.add_argument('outdir'); p.add_argument('--crop')
    p = sub.add_parser('strip'); p.add_argument('film'); p.add_argument('start', type=seconds); p.add_argument('dur', type=float)
    p.add_argument('fps', type=float); p.add_argument('out'); p.add_argument('--crop'); p.add_argument('--grid', default='4x4')
    p.add_argument('--cell', default='480:270')
    p = sub.add_parser('grid'); p.add_argument('out'); p.add_argument('pictures', nargs='+'); p.add_argument('--cols', type=int, default=3)
    p.add_argument('--cell', default='640:360')
    a = ap.parse_args(argv)

    if a.cmd == 'info':
        i = info(a.film)
        if i is None:
            return 1
        print(json.dumps(i))
        return 0

    if a.cmd == 'frame':
        vf = f'crop={a.crop}' if a.crop else 'null'
        rc = run(['-ss', f'{a.t:.3f}', '-i', a.film, '-frames:v', '1', '-vf', vf, '-q:v', '2', a.out])
        if rc == 0:
            print(f'{a.out}: the frame at {clock(a.t)}')
        return 1 if rc else 0

    if a.cmd == 'burst':
        out = pathlib.Path(a.outdir)
        out.mkdir(parents=True, exist_ok=True)
        args = ['-ss', f'{a.start:.3f}', '-t', f'{a.dur:.3f}', '-i', a.film]
        if a.crop:
            args += ['-vf', f'crop={a.crop}']
        rc = run([*args, str(out / 'f-%04d.png')])
        if rc == 0:
            n = len(list(out.glob('f-*.png')))
            print(f'{out}: {n} frames from {clock(a.start)} (f-0001.png) to about {clock(a.start + a.dur)}')
        return 1 if rc else 0

    if a.cmd == 'strip':
        try:
            cols, rows = (int(x) for x in a.grid.lower().split('x'))
        except ValueError:
            ap.error('--grid wants COLSxROWS, such as 4x4')
        want = int(round(a.dur * a.fps))
        cells = cols * rows
        if want > cells:
            print(f'note: {want} frames asked for and only {cells} cells: frames after {clock(a.start + (cells - 1) / a.fps)} are left out '
                  f'(use a bigger --grid, a lower FPS or a shorter stretch)', file=sys.stderr)
        vf = f'fps={a.fps}' + (f',crop={a.crop}' if a.crop else '') + f',scale={a.cell},tile={cols}x{rows}:padding=4'
        rc = run(['-ss', f'{a.start:.3f}', '-t', f'{a.dur:.3f}', '-i', a.film, '-vf', vf, '-frames:v', '1', '-q:v', '2', a.out])
        if rc == 0:
            shown = min(want, cells)
            print(f'{a.out}: {shown} frames, {cols} across and {rows} down, read left to right, top to bottom')
            print('cells: ' + ', '.join(f'{k + 1}={clock(a.start + k / a.fps)}' for k in range(shown)))
        return 1 if rc else 0

    if a.cmd == 'grid':
        n = len(a.pictures)
        cols = max(1, min(a.cols, n))
        rows = math.ceil(n / cols)
        try:
            w, h = (int(x) for x in a.cell.split(':'))
        except ValueError:
            ap.error('--cell wants W:H, such as 640:360')
        args = []
        for pic in a.pictures:
            args += ['-i', pic]
        scaled = ''.join(f'[{k}:v]scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[s{k}];'
                         for k in range(n))
        if n == 1:
            graph = scaled + '[s0]null[out]'
        else:
            layout = '|'.join(f'{(k % cols) * w}_{(k // cols) * h}' for k in range(n))
            graph = scaled + ''.join(f'[s{k}]' for k in range(n)) + f'xstack=inputs={n}:layout={layout}:fill=black[out]'
        rc = run([*args, '-filter_complex', graph, '-map', '[out]', '-frames:v', '1', '-q:v', '2', a.out])
        if rc == 0:
            print(f'{a.out}: {n} pictures, {cols} across and {rows} down, each {w}x{h}')
        return 1 if rc else 0
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
