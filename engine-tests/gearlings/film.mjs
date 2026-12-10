// film.mjs: the Gearlings' films and stills, made frame by frame on the game clock in the engine test page.
//
// run.mjs calls makeFilm(s, name, o, info) for `node run.mjs film NAME --model SLUG [--copy web]`:
//   turntable  a full turn round the working body idling and blinking, then the fold, then a full turn round the block
//   moves      every clip in the rig map from the game camera, its name on screen, cross-faded as the runtime does
//   fold       fold and unfold, once close and once from the game distance (an eased dolly between)
//   face       the eyes follow a moving target, dart, blink, and the lids half-close
//   blink      close on the eyes, camera still: blinks, each eye shut alone, a big glance with its blink, lids following
//   idle       two working idle loops, with the runtime's eye darts and blinks
//   clasp      two blocks spaced as the rig map says play clasp, then unclasp
//   stills     PNGs from the game distance and close up: front three-quarter, side, back, the block
// Every film: 1920x1080, 30 frames a second, H.264 yuv420p mp4, the reference picture in a still panel on the
// right (a quarter of the width) with a one-line caption, the engine view on the left three quarters. Each frame
// is one step of the game clock (1/30 s) and one draw, so a film doesn't depend on the machine's speed or load.
// Camera moves run on the library's monotone curves (rh-camera-curve 1.0.0, MonotoneCurve: passes each key,
// never overshoots, at rest at both ends), and every film's camera log is measured with rh-camera-motion 1.0.0.
// Each film then gets the build-checks shake verdict (shake.py) and a frame strip (frames.py) to look at.
// Everything about the Gearling (clips, fold and unfold, eyes, boxes, clasp spacing) comes from the page's
// `info`, which reads the rig map: no clip or joint name lives here.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { HERE, runPart } from './run.mjs';
import { MonotoneCurve } from './library/rh-camera-curve/camera-curve.mjs';
import { measure } from './library/rh-camera-motion/camera-motion.mjs';

const FPS = 30;
const FFMPEG = '/opt/homebrew/bin/ffmpeg';
const SKILLS = path.join(process.env.HOME, '.claude', 'skills');
const SHAKE = [path.join(process.env.HOME, '.local', 'opt', 'coacd-1.0.14', 'bin', 'python'), '-I', path.join(SKILLS, 'build-checks', 'scripts', 'shake.py')];
const FRAMES = ['/opt/homebrew/bin/python3', '-I', path.join(SKILLS, 'build-checks', 'scripts', 'frames.py')];
const rel = (f) => path.relative(HERE, f);
const r3 = (x) => Math.round(x * 1000) / 1000;

// ---------------------------------------------------------------------------------------------------------
// Recording: one page step and one JPEG screenshot per film frame, piped straight into ffmpeg.

class Film {
    constructor(s, name, o) {
        this.s = s; this.name = name;
        this.file = path.join(o.out, 'films', `${name}.mp4`);
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        this.ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-',
            '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', this.file],
        { stdio: ['pipe', 'ignore', 'pipe'] });
        this.err = '';
        this.ff.stderr.on('data', (d) => { this.err += d; });
        this.closed = new Promise((res) => this.ff.on('close', (code) => res(code)));
        this.poses = []; this.timeline = []; this.n = 0;
    }
    get t() { return this.n / FPS; }
    mark(what) { this.timeline.push({ at: r3(this.t), what }); }
    async step(args = {}) {
        const r = await runPart(this.s.page, 'step', args);
        this.poses.push(r.pose);
        const buf = await this.s.page.screenshot({ type: 'jpeg', quality: 93 });
        if (!this.ff.stdin.write(buf)) await new Promise((res) => this.ff.stdin.once('drain', res));
        this.n++;
        return r;
    }
    /** `seconds` of frames; each(t, k) gives that frame's step args (t: seconds into this shot). */
    async shot(seconds, each = () => ({})) {
        const n = Math.round(seconds * FPS);
        for (let k = 0; k < n; k++) await this.step(each(k / FPS, k) || {});
    }
    async finish() {
        this.ff.stdin.end();
        const code = await this.closed;
        if (code !== 0) throw new Error(`ffmpeg: exit ${code}: ${this.err.trim().slice(-400)}`);
        return verdict(this);
    }
}

/** Shake verdict, frame strip and camera-motion numbers for a finished film. */
function verdict(film) {
    const out = { film: rel(film.file), frames: film.n, seconds: r3(film.n / FPS), timeline: film.timeline };
    const sh = spawnSync(SHAKE[0], [...SHAKE.slice(1), film.file, '--json'], { encoding: 'utf8', timeout: 600000 });
    try {
        const j = JSON.parse(sh.stdout);
        out.shake = Array.isArray(j) ? j[0] : (j.films ? j.films[0] : j);
    } catch { out.shake = { error: (sh.stdout + sh.stderr).trim().slice(-600) }; }
    out.shakeExit = sh.status;
    out.shakePass = sh.status === 0;
    const strip = film.file.replace(/\.mp4$/, '-strip.jpg');
    const dur = film.n / FPS;
    const st = spawnSync(FRAMES[0], [...FRAMES.slice(1), 'strip', film.file, '0', String(dur), String(16 / dur), strip, '--grid', '4x4', '--cell', '480:270'], { encoding: 'utf8', timeout: 300000 });
    out.strip = fs.existsSync(strip) ? rel(strip) : null;
    out.stripSays = (st.stdout || st.stderr || '').trim().split('\n').slice(-3);
    const m = measure(film.poses);
    const w = (k, d = 3) => (m.worst[k]?.value === null || m.worst[k]?.value === undefined ? null : Math.round(m.worst[k].value * 10 ** d) / 10 ** d);
    out.camera = {
        mostTurnDegPerFrame: w('turn'), mostTurnChangeDeg: w('turnChange', 4), mostJoltM: w('jolt', 6), mostStepM: w('step', 5), mostFovChange: w('fovChange'),
        cuts: m.cuts.length, by: 'library rh-camera-motion 1.0.0 measure() on the per-frame camera log (turn: degrees a frame; jolt: second difference of the camera position, metres)'
    };
    fs.writeFileSync(film.file.replace(/\.mp4$/, '-camera.json'), JSON.stringify(film.poses));
    return out;
}

// ---------------------------------------------------------------------------------------------------------
// Camera paths: orbit numbers (yaw, pitch, log distance, target) each on a monotone curve through keys.

function orbit(keys, fov) {
    const ts = keys.map((k) => k.at);
    if (keys.length === 1) { const k = keys[0]; return () => ({ target: k.target, yaw: k.yaw, pitch: k.pitch, distance: k.distance, fov, label: 'film' }); }
    const c = (f) => new MonotoneCurve(ts, keys.map(f));
    const yaw = c((k) => k.yaw), pitch = c((k) => k.pitch), dist = c((k) => Math.log(k.distance));
    const tx = c((k) => k.target[0]), ty = c((k) => k.target[1]), tz = c((k) => k.target[2]);
    return (t) => ({ target: [tx.at(t), ty.at(t), tz.at(t)], yaw: yaw.at(t), pitch: pitch.at(t), distance: Math.exp(dist.at(t)), fov, label: 'film' });
}
const smooth = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };

async function setup(s, info, page, caption) {
    const ref = info.reference && path.dirname(info.reference) === info.dir ? `/models/${info.slug}/${path.basename(info.reference)}` : null;
    await runPart(s.page, 'stage', { count: 1 });
    await runPart(s.page, 'act', { rest: true, still: false, autoBlinks: true, autoGlances: true, look: null, lids: null, marker: null });
    await runPart(s.page, 'text', { label: '', note: '' });
    const panel = await runPart(s.page, 'panel', { on: true, src: ref ?? undefined, caption: ref ? (caption ?? `${info.slug} reference (${path.basename(info.reference)})`) : `${info.slug}: no reference picture` });
    return { ...page, panel, ref };
}

const centre = (b) => b.centre;

// ---------------------------------------------------------------------------------------------------------
// The films.

async function turntable(s, o, info, P) {
    const f = new Film(s, 'turntable', o);
    // A still can hug the drawn silhouette. An orbit also needs room for the boom
    // pointing toward the lens, the opposite track and the moving idle pose.
    const rest = P.review
        ? { ...P.review, target: centre(P.boxes.rest), distance: P.review.distance * 1.22 }
        : { target: centre(P.boxes.rest), distance: P.fit.rest * 1.2 };
    const startYaw = rest.yaw ?? 30, pitch = rest.pitch ?? 12;
    const fieldScale = Math.tan(25 * Math.PI / 180) / Math.tan((rest.fov ?? 50) * Math.PI / 360);
    const block = P.boxes.block ? { target: centre(P.boxes.block), distance: P.fit.block * 1.1 * fieldScale } : rest;
    // 9 s a turn: the eased turn peaks at 1.5x its average, 2.0 degrees a frame (Riverheart's cutscene bar)
    const turn = 9, foldLen = P.clips[P.fold]?.engineLength ?? 0;
    const t1 = turn, t2 = t1 + 0.6, t3 = t2 + foldLen + 0.4, t4 = t3 + turn, t5 = t4 + 0.6;
    const cam = orbit([
        { at: 0, ...rest, yaw: startYaw, pitch },
        { at: t1, ...rest, yaw: startYaw + 360, pitch },
        { at: t2, ...rest, yaw: startYaw + 360, pitch },
        { at: t3, ...block, yaw: startYaw + 360, pitch: 18 },
        { at: t4, ...block, yaw: startYaw + 720, pitch: 18 },
        { at: t5, ...block, yaw: startYaw + 720, pitch: 18 }
    ], rest.fov);
    const idle = P.loops[0] ?? null;
    f.mark(`working body${idle ? `, ${idle}` : ''}, blinking: one full turn`);
    await f.step({ cam: cam(0), acts: idle ? [{ play: { clip: idle, fade: 0 } }] : [], label: `${info.slug} · working body${idle ? ` · ${idle}` : ''} · blinking`, note: 'turntable: one full turn' });
    await f.shot(t2 - f.t, (t) => ({ cam: cam(f.t) }));
    if (P.fold) {
        f.mark(`${P.fold} (${foldLen} s)`);
        await f.step({ cam: cam(f.t), acts: [{ play: { clip: P.fold } }], label: `${info.slug} · ${P.fold}`, note: '' });
        await f.shot(t3 - f.t, () => ({ cam: cam(f.t) }));
    }
    f.mark('the block: one full turn');
    await f.step({ cam: cam(f.t), label: `${info.slug} · the block`, note: 'turntable: one full turn' });
    await f.shot(t5 - f.t, () => ({ cam: cam(f.t) }));
    return f.finish();
}

async function moves(s, o, info, P) {
    const f = new Film(s, 'moves', o);
    await runPart(s.page, 'act', { autoGlances: true, autoBlinks: true });
    const order = P.order;
    const base = P.review ?? { name: 'game' };
    const distances = P.review?.clipDistances ?? {};
    f.mark(P.review ? 'Reference view' : 'game camera: ' + JSON.stringify(P.game));
    for (const [i, name] of order.entries()) {
        const c = P.clips[name];
        const D = c.engineLength;
        if (!D) { f.mark(`${name}: not in the file, skipped`); continue; }
        const seconds = c.loop ? Math.max(1, Math.ceil(3 / D)) * D : D + 0.7;
        // Open the frame before a long stroke, during the preceding clip's settle.
        // Each change starts and ends at zero camera speed.
        const distance = distances[name] ?? base.distance;
        const next = distances[order[i + 1]] ?? base.distance;
        const cam = (t) => {
            if (distance === next) return { ...base, distance };
            const ease = Math.min(0.8, seconds / 2);
            return { ...base, distance: distance + (next - distance) * smooth((t - seconds + ease) / ease) };
        };
        f.mark(`${name} (${D} s, ${c.loop ? 'loop' : 'once'}, fade 0.2 s)`);
        await f.step({ cam: cam(0), acts: [{ play: { clip: name } }], label: o.studio ? name.replaceAll('.', ' ') : `${name}  ·  ${D} s  ·  ${c.loop ? 'loop' : 'once'}`, note: o.studio ? `Move ${i + 1} of ${order.length}` : `moves: ${i + 1} of ${order.length}, game camera ${P.game.distance} m, ${P.game.pitch}° down; cross-fade 0.2 s` });
        await f.shot(seconds - 1 / FPS, (t) => ({ cam: cam(t + 1 / FPS) }));
    }
    return f.finish();
}

async function fold(s, o, info, P) {
    const f = new Film(s, 'fold', o);
    if (!P.fold || !P.unfold) throw new Error(`fold film: the rig map names no fold (ends_in block) or unfold (starts_in block) clip`);
    const target = centre(P.boxes.rest);
    const close = { target, yaw: 30, pitch: 15, distance: P.fit.rest * 1.1 };
    const far = { target, yaw: 30, pitch: P.game.pitch, distance: P.game.distance };
    const Df = P.clips[P.fold].engineLength, Du = P.clips[P.unfold].engineLength;
    const idle = P.loops[0] ?? null;
    const half = async (view, label) => {
        f.mark(`${label}: ${P.fold}`);
        await f.step({ cam: view, acts: [{ play: { clip: P.fold } }], label: `${P.fold}  ·  ${label}`, note: `${Df} s` });
        await f.shot(Df + 0.9 - 1 / FPS, () => ({ cam: view }));
        f.mark(`${label}: ${P.unfold}`);
        await f.step({ cam: view, acts: [{ play: { clip: P.unfold } }], label: `${P.unfold}  ·  ${label}`, note: `${Du} s` });
        await f.shot(Du + 0.9 - 1 / FPS, () => ({ cam: view }));
    };
    f.mark('close: idle');
    await f.step({ cam: { ...close, label: 'film' }, acts: idle ? [{ play: { clip: idle, fade: 0 } }] : [], label: `${info.slug}  ·  close`, note: '' });
    await f.shot(0.8, () => ({ cam: { ...close, label: 'film' } }));
    await half({ ...close, label: 'film' }, 'close');
    f.mark('dolly out to the game distance (eased)');
    const t0 = f.t, dolly = 2.5;
    const cam = orbit([{ at: t0, ...close }, { at: t0 + dolly, ...far }]);
    if (idle) await f.step({ cam: cam(f.t), acts: [{ play: { clip: idle } }], label: `${info.slug}  ·  to the game distance`, note: '' });
    await f.shot(t0 + dolly - f.t, () => ({ cam: cam(f.t) }));
    await f.shot(0.5, () => ({ cam: { ...far, label: 'film' } }));
    await half({ ...far, label: 'film' }, `game distance ${P.game.distance} m`);
    return f.finish();
}

async function idle(s, o, info, P) {
    const clip = P.clips.idle;
    if (!clip?.loop || !clip.engineLength) throw new Error('The idle film needs a looping idle clip.');
    const f = new Film(s, 'idle', o);
    const cam = P.review ?? { name: 'close' };
    f.mark('Two idle loops, with eye darts and blinks');
    await f.step({ cam, acts: [{ play: { clip: 'idle', fade: 0 } }], label: 'Idle', note: '' });
    const eyeSamples = [];
    while (f.n < Math.round(2 * clip.engineLength * FPS)) {
        await f.step({ cam });
        if (f.n % 3 === 0) {
            const { states: [state] } = await runPart(s.page, 'act', {});
            eyeSamples.push({ seconds: r3((f.n - 1) / FPS), glance: state.glance, blink: state.blink, eyes: state.eyes });
        }
    }
    return { ...await f.finish(), eyeSamples };
}

async function face(s, o, info, P) {
    const f = new Film(s, 'face', o);
    const e = P.eyesMid;                                   // the eyes' middle, world
    const reach = o.studio ? P.eyeSpread * 1.1 : Math.max(0.3, P.boxes.rest.size[2]);  // the target plane, this far in front of the eyes
    const at = (x, y) => [e[0] + x, e[1] + y, e[2] + reach];
    // the eyes and the target zone both in view: a three-quarter camera on the middle between them
    const mid = [e[0], e[1], e[2] + reach * 0.45];
    const view = o.studio
        ? { target: mid, yaw: P.review?.yaw ?? -42, pitch: P.review?.pitch ?? 10, distance: P.eyeSpread * 5.8, fov: 22, label: 'film' }
        : { target: mid, yaw: 38, pitch: 8, distance: Math.max(0.35, reach * 2.1), label: 'film' };
    const sx = Math.tan(Math.min(...P.eyeLimits.map((l) => l.yaw)) * 0.85 * Math.PI / 180) * reach;
    const sy = Math.tan(Math.min(...P.eyeLimits.map((l) => l.pitch)) * 0.8 * Math.PI / 180) * reach;
    // The target's ball is off unless asked for (film args {"dots": true}): a blind grade read it as a fault in the
    // face, and the film is there to show the eyes, not the test's target.
    const dot = (p) => (o.dots ? [...p, o.studio ? reach * 0.06 : 0.014] : null);
    await runPart(s.page, 'act', { autoBlinks: false, autoGlances: false, still: false });
    f.mark('looks at the camera');
    await f.step({ cam: view, acts: [{ look: 'camera' }], label: 'eyes  ·  look at the camera', note: o.studio ? '' : `limits from the rig map: ${P.eyeLimits.map((l) => `${l.side} yaw ±${l.yaw}°, pitch ±${l.pitch}°`).join('; ')}` });
    await f.shot(1.0, () => ({ cam: view, acts: [{ look: 'camera' }] }));
    f.mark(o.dots ? 'follows a moving target (pink ball)' : 'follows a moving target');
    const followT = 6, t0 = f.t;
    await f.shot(followT, (t) => {
        const u = smooth(t / 0.8) * (1 - smooth((t - (followT - 0.8)) / 0.8));
        const p = at(sx * Math.sin((2 * Math.PI * t) / followT) * u, sy * Math.sin((4 * Math.PI * t) / followT) * u);
        return { cam: view, acts: [{ look: p, dart: 0.12, marker: dot(p) }], label: 'eyes  ·  follow the target' };
    });
    f.mark('darts between four points');
    const pts = [at(-sx, sy * 0.6), at(sx, sy * 0.6), at(sx * 0.4, -sy), at(-sx * 0.8, -sy * 0.3)];
    for (const p of pts) {
        await f.step({ cam: view, acts: [{ look: p, marker: dot(p) }], label: 'eyes  ·  dart' });
        await f.shot(0.8 - 1 / FPS, () => ({ cam: view }));
    }
    f.mark('looks back at the camera and blinks');
    await f.step({ cam: view, acts: [{ look: 'camera', marker: null }], label: 'eyes  ·  blink' });
    await f.shot(0.5, () => ({ cam: view }));
    await f.step({ cam: view, acts: [{ blink: true }] });
    await f.shot(0.9, () => ({ cam: view }));
    await f.step({ cam: view, acts: [{ blink: true }] });
    await f.shot(0.9, () => ({ cam: view }));
    f.mark('lids half-close and open again');
    const lt = 3.0;
    await f.shot(lt, (t) => {
        const v = 0.5 * smooth(t / 0.6) * (1 - smooth((t - (lt - 0.6)) / 0.6));
        return { cam: view, acts: [{ lids: v }], label: 'lids  ·  half-closed' };
    });
    await f.step({ cam: view, acts: [{ lids: null }], label: 'eyes  ·  blink' });
    await f.shot(0.4, () => ({ cam: view }));
    await f.step({ cam: view, acts: [{ blink: true }] });
    await f.shot(0.8, () => ({ cam: view }));
    return f.finish();
}

/** Close on the eyes from a camera that never moves: blinks, each eye shut alone, a big glance with its blink, and
 *  the lids following a slow look up and down. */
async function blink(s, o, info, P) {
    const f = new Film(s, 'blink', o);
    const e = P.eyesMid;                                   // the eyes' middle, world
    const reach = P.eyeSpread * 6;                         // the plane the eyes look at: far enough in front that they don't cross
    const at = (x, y) => [e[0] + x, e[1] + y, e[2] + reach];
    const view = { target: e, yaw: -18, pitch: 5, distance: P.eyeSpread * 3.5, fov: 22, label: 'film' };
    const sx = Math.tan(Math.min(...P.eyeLimits.map((l) => l.yaw)) * 0.85 * Math.PI / 180) * reach;
    const sy = Math.tan(Math.min(...P.eyeLimits.map((l) => l.pitch)) * 0.8 * Math.PI / 180) * reach;
    const wait = (seconds) => f.shot(seconds, () => ({ cam: view }));
    await runPart(s.page, 'act', { autoBlinks: false, autoGlances: false, still: false });
    f.mark('eyes open, looking ahead');
    await f.step({ cam: view, acts: [{ look: at(0, 0), lookBlink: false, marker: null }], label: 'eyes  ·  open', note: '' });
    await wait(0.8);
    f.mark('two blinks');
    for (let k = 0; k < 2; k++) {
        await f.step({ cam: view, acts: [{ blink: true }], label: 'eyes  ·  blink' });
        await wait(0.9);
    }
    for (const side of P.eyeLimits.map((l) => l.side)) {
        f.mark(`eye ${side} shuts alone`);
        await f.step({ cam: view, acts: [{ blink: { eye: side, hold: 0.5 } }], label: `eyes  ·  one shuts alone (${side})` });
        await wait(1.3);
    }
    // To one side first, slowly and with no blink: from there the glance to the other side is a big change of
    // look (LOOK_BLINK degrees or more), and the runtime gives it its blink by itself.
    await f.step({ cam: view, acts: [{ look: at(-sx, 0), dart: 0.4, lookBlink: false }], label: 'eyes  ·  to one side' });
    await wait(1.0);
    f.mark('a big change of look, with its blink');
    await f.step({ cam: view, acts: [{ look: at(sx, 0) }], label: 'eyes  ·  big glance, the lids shut as the eyes cross' });
    await wait(1.0);
    await f.step({ cam: view, acts: [{ look: at(0, 0) }] });
    await wait(0.7);
    f.mark('a slow look up, then down: the lids follow the eyes');
    await f.step({ cam: view, acts: [{ look: at(0, sy), dart: 0.4, lookBlink: false }], label: 'eyes  ·  up and down, the lids follow' });
    await wait(1.0);
    await f.step({ cam: view, acts: [{ look: at(0, -sy), dart: 0.5, lookBlink: false }] });
    await wait(1.1);
    f.mark('ahead again and a last blink');
    await f.step({ cam: view, acts: [{ look: at(0, 0), dart: 0.4, lookBlink: false }], label: 'eyes  ·  blink' });
    await wait(0.7);
    await f.step({ cam: view, acts: [{ blink: true }] });
    await wait(0.9);
    return f.finish();
}

async function clasp(s, o, info, P) {
    const f = new Film(s, 'clasp', o);
    const C = P.clasp;
    const claspClip = P.clips.clasp ? 'clasp' : null, unclasp = P.clips.unclasp ? 'unclasp' : null;
    if (!claspClip || !unclasp) throw new Error('clasp film: the rig map has no clasp or unclasp clip');
    await runPart(s.page, 'stage', { count: 2, positions: [[-C.pitch_m / 2, 0, 0], [C.pitch_m / 2, 0, 0]] });
    await runPart(s.page, 'act', { who: 'all', fold: 1, autoBlinks: true, autoGlances: true });
    const edge = P.boxes.block ? P.boxes.block.size[0] : C.block_edge_m;
    const width = C.pitch_m + edge;
    const target = [0, (P.boxes.block?.centre[1] ?? edge / 2), 0];
    const view = { target, yaw: 0, pitch: 20, distance: (0.62 * width) / Math.tan((25 * Math.PI) / 180) + edge, label: 'film' };
    // The fold is drawn on the next frame, so the gap is measured after the first step, not before it.
    await f.step({ cam: view, label: `two blocks  ·  ${C.pitch_m} m apart (centres)`, note: C.fieldsRead.length ? `from the rig map: ${C.fieldsRead.join(', ')}` : 'no clasp block in the rig map: spacing from the block edge (fallback)' });
    const gap0 = await runPart(s.page, 'claspGap', {});
    f.mark('two blocks: ' + JSON.stringify({ pitch_m: C.pitch_m, gap_m: C.gap_m, fieldsRead: C.fieldsRead, measuredGap_mm: gap0.gap_mm }));
    await f.shot(1.0, () => ({ cam: view }));
    const Dc = P.clips[claspClip].engineLength, Du = P.clips[unclasp].engineLength;
    f.mark(`${claspClip} (${Dc} s) on both`);
    await f.step({ cam: view, acts: [{ who: 'all', play: { clip: claspClip } }], label: `${claspClip}  ·  ${Dc} s`, note: '' });
    await f.shot(Dc + 0.2, () => ({ cam: view }));
    const gap1 = await runPart(s.page, 'claspGap', {});
    f.mark('clasped: ' + JSON.stringify(gap1));
    await f.shot(0.8, () => ({ cam: view }));
    f.mark(`${unclasp} (${Du} s) on both`);
    await f.step({ cam: view, acts: [{ who: 'all', play: { clip: unclasp } }], label: `${unclasp}  ·  ${Du} s`, note: '' });
    await f.shot(Du + 0.2, () => ({ cam: view }));
    const gap2 = await runPart(s.page, 'claspGap', {});
    f.mark('unclasped: ' + JSON.stringify(gap2));
    await f.shot(0.8, () => ({ cam: view }));
    const r = await f.finish();
    return { ...r, clasp: C, before: gap0, clasped: gap1, after: gap2 };
}

/** Pictures, not a film: game distance and close up, front three-quarter, side, back and the block. */
async function stills(s, o, info, P) {
    const dir = path.join(o.out, 'stills');
    fs.mkdirSync(dir, { recursive: true });
    const shots = [];
    const views = [['front34', { yaw: 30 }], ['side', { yaw: 90 }], ['back', { yaw: 180 }], ['block', { yaw: 30, fold: 1 }]];
    for (const camera of ['game', 'close']) {
        for (const [name, v] of views) {
            const r = await runPart(s.page, 'pose', { camera, ...v, still: true });
            await runPart(s.page, 'panel', { on: true, src: P.ref ?? undefined, caption: P.ref ? `${info.slug} reference (${path.basename(info.reference)})` : `${info.slug}: no reference picture` });
            await runPart(s.page, 'text', { label: `${info.slug}  ·  ${name === 'front34' ? 'front three-quarter' : name}  ·  ${camera === 'game' ? `game camera (${P.game.distance} m, ${P.game.pitch}° down)` : 'close'}`, note: `${info.copy} copy` });
            for (let i = 0; i < 3; i++) await runPart(s.page, 'step', {});
            const file = path.join(dir, `${camera}-${name}.png`);
            fs.writeFileSync(file, await s.page.screenshot({ type: 'png' }));
            shots.push({ picture: rel(file), camera, view: name, at: r.view });
        }
    }
    await runPart(s.page, 'text', { label: '', note: '' });
    return { pictures: shots };
}

const FILMS = { turntable, moves, fold, face, blink, idle, clasp, stills };

/** What the films need from the page, from the rig map: clip order and lengths, fold and unfold, boxes, eyes. */
async function plan(s, info) {
    const I = await runPart(s.page, 'info', {});
    const clips = I.clips;
    const names = Object.keys(clips);
    const working = names.filter((n) => n !== I.fold && n !== I.unfold && clips[n].starts_in !== 'block');
    const block = names.filter((n) => n !== I.fold && n !== I.unfold && clips[n].starts_in === 'block');
    const order = [...working, I.fold, ...block, I.unfold].filter(Boolean);
    const loops = working.filter((n) => clips[n].loop);
    const eyeLimits = Object.entries(I.eyes).map(([side, e]) => ({ side, yaw: e.max_yaw_deg ?? 30, pitch: e.max_pitch_deg ?? 20 }));
    return { ...I, order, loops, eyeLimits };
}

export async function makeFilm(s, name, o, info) {
    const f = FILMS[name];
    if (!f) throw new Error(`no film "${name}" (have ${Object.keys(FILMS).join(', ')})`);
    const P = await setup(s, info, await plan(s, info), o.studio ? 'Look C' : undefined);
    if (o.view) P.review = JSON.parse(o.view);
    const t0 = Date.now();
    const r = await f(s, o, info, P);
    return { film: name, model: info.slug, copy: info.copy, makeSeconds: Math.round((Date.now() - t0) / 1000), order: name === 'moves' ? P.order : undefined, game: P.game, ...r };
}
