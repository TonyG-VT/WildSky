// After npm run build, through heavy-slot.zsh, use:
// node --disable-warning=ExperimentalWarning engine-tests/staging/parts/roost/film.mjs OUT [--walk] [--720]
// One frame for every 1/24 s on the game clock. The soundtrack replays the page's
// decoded Web Audio sources and mixer graph at their game times. This measures
// staged movement and timing, not performance in a live browser.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, statfsSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtPage } from '../../../../test/browser/built-page.ts';
import { play } from './play.mjs';

const fps = 24;
const rate = 48000;
const ffmpeg = '/opt/homebrew/bin/ffmpeg';
const flags = process.argv.slice(3);
const walk = flags.includes('--walk');
const viewport = flags.includes('--720') ? { width: 1280, height: 720 } : { width: 960, height: 540 };
const output = resolve(process.argv[2] ?? 'engine-tests/staging/parts/roost/film');
const picture = join(output, 'picture.mp4');
const movie = join(output, 'roost.mp4');
const save = (file, obj) => writeFileSync(join(output, file), JSON.stringify(obj, null, 2) + '\n');
const disk = () => {
    const { bavail, bsize } = statfsSync(output);
    assert.ok(bavail * bsize > 46e9, 'Stopping before the 45 GB disk reserve');
};

// A browser can take longer than a game frame to deliver a JPEG. Observe the
// actual sources, filters, pans, gain envelopes and ramps without redirecting the
// live game. Their start/stop times belong to the game frame that requested them.
function listen() {
    const edges = new Map(), starts = new Map(), changes = new Map();
    let live = true;
    const ms = () => window.__game?.now?.() ?? 0;
    const at = (t, audioNow) => ms() / 1000 + Math.max(0, t - audioNow);

    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...args) {
        const result = connect.call(this, to, ...args);
        if (live && this.context instanceof AudioContext) edges.set(this, to);
        return result;
    };
    for (const method of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'cancelScheduledValues']) {
        const apply = AudioParam.prototype[method];
        AudioParam.prototype[method] = function (...args) {
            if (live && window.__game?.audioTime) {
                if (!changes.has(this)) changes.set(this, { initial: this.value, events: [] });
                const time = at(args.at(-1), window.__game.audioTime());
                changes.get(this).events.push([method, time, args[0]]);
            }
            return apply.apply(this, args);
        };
    }
    const start = AudioBufferSourceNode.prototype.start;
    const stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration) {
        if (live && this.buffer && this.context instanceof AudioContext) {
            starts.set(this, { buffer: this.buffer, at: at(when, this.context.currentTime), offset, duration });
        }
        return start.apply(this, arguments);
    };
    AudioBufferSourceNode.prototype.stop = function (when = 0) {
        if (live && starts.has(this)) starts.get(this).end = at(when, this.context.currentTime);
        return stop.apply(this, arguments);
    };

    let rendered;
    window.roostFilm = {
        async mix(originMs, samples, rate) {
            live = false;
            if (!starts.size) throw Error('No Web Audio sources started');
            const ctx = new OfflineAudioContext(2, samples, rate);
            const copies = new Map();
            const relative = t => Math.max(0, t - originMs / 1000);
            function param(dst, src) {
                const log = changes.get(src);
                dst.value = log?.initial ?? src.value;
                for (const [method, t, v] of log?.events ?? []) {
                    if (method === 'cancelScheduledValues') dst.cancelScheduledValues(relative(t));
                    else dst[method](v, relative(t));
                }
            }
            function copy(node) {
                if (copies.has(node)) return copies.get(node);
                let dst;
                if (node instanceof AudioDestinationNode) dst = ctx.destination;
                else if (node instanceof AudioBufferSourceNode) {
                    dst = ctx.createBufferSource();
                    dst.buffer = starts.get(node).buffer;
                    dst.loop = node.loop;
                    dst.loopStart = node.loopStart;
                    dst.loopEnd = node.loopEnd;
                    param(dst.playbackRate, node.playbackRate);
                } else if (node instanceof GainNode) {
                    dst = ctx.createGain();
                    param(dst.gain, node.gain);
                } else if (node instanceof StereoPannerNode) {
                    dst = ctx.createStereoPanner();
                    param(dst.pan, node.pan);
                } else if (node instanceof BiquadFilterNode) {
                    dst = ctx.createBiquadFilter();
                    dst.type = node.type;
                    for (const key of ['frequency', 'Q', 'gain', 'detune']) param(dst[key], node[key]);
                } else if (node instanceof DynamicsCompressorNode) {
                    dst = ctx.createDynamicsCompressor();
                    for (const key of ['threshold', 'knee', 'ratio', 'attack', 'release']) param(dst[key], node[key]);
                } else if (node instanceof WaveShaperNode) {
                    dst = ctx.createWaveShaper();
                    dst.curve = node.curve;
                    dst.oversample = node.oversample;
                } else if (node instanceof AnalyserNode) dst = ctx.createAnalyser();
                else throw Error('Unknown node in the game mixer ' + node.constructor.name);
                copies.set(node, dst);
                if (edges.has(node)) dst.connect(copy(edges.get(node)));
                return dst;
            }
            for (const [src, cue] of starts) {
                const dst = copy(src);
                if (cue.duration == null) dst.start(relative(cue.at), cue.offset);
                else dst.start(relative(cue.at), cue.offset, cue.duration);
                if (cue.end != null) dst.stop(relative(cue.end));
            }
            rendered = await ctx.startRendering();
            const timeline = Array.from(starts.values(), ({ buffer, ...cue }) => ({ ...cue, seconds: buffer.duration }));
            return { nodes: copies.size, sources: timeline.length, timeline };
        },
        samples(from, count) {
            // Bounded chunks avoid a huge CDP message or a second film-sized array.
            const n = Math.min(count, rendered.length - from);
            const pcm = new Int16Array(n * 2);
            for (let ch = 0; ch < 2; ch++) {
                const values = rendered.getChannelData(ch);
                for (let i = 0; i < n; i++) pcm[i * 2 + ch] = Math.round(Math.max(-1, Math.min(1, values[from + i])) * 32767);
            }
            const bytes = new Uint8Array(pcm.buffer);
            if (bytes.toBase64) return bytes.toBase64();
            let text = '';
            for (let i = 0; i < bytes.length; i += 16384) text += String.fromCharCode(...bytes.subarray(i, i + 16384));
            return btoa(text);
        }
    };
}

async function encode(args, write) {
    const child = spawn(ffmpeg, ['-v', 'error', '-n', ...args], { stdio: ['pipe', 'ignore', 'inherit'] });
    const finished = once(child, 'close');
    let failed;
    child.stdin.on('error', e => { failed = e; });
    try {
        await write(async bytes => {
            if (failed) throw failed;
            if (!child.stdin.write(bytes)) await once(child.stdin, 'drain');
        });
    } finally {
        child.stdin.end();
        const [exit] = await finished;
        if (exit !== 0) throw Error('Film encoder exited ' + exit);
    }
}

async function record(page) {
    await page.keyboard.press('Shift'); // first user gesture wakes the mixer
    await page.waitForFunction(() => window.__game.sound().running, undefined, { timeout: 10000 });
    await page.waitForFunction(() => window.__game.run.state().current === 'roost' && !window.__game.run.state().busy);
    assert.ok(await page.evaluate(() => window.__game.device().isWebGPU && window.__game.params.tier === 'high'),
              'Expected WebGPU high for this film');
    const devtools = await page.context().newCDPSession(page);
    const origin = await page.evaluate(() => window.__game.now());
    const views = [];
    let frame = 0, elapsed = 0, request = 0, report, view = 'wide';
    await encode([
        '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
        '-vf', 'scale=iw:ih:in_range=full:out_range=limited,format=yuv420p', '-color_range', 'tv',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-threads', '3', picture
    ], async write => {
        async function grab() {
            if (views.at(-1)?.view !== view) views.push({ frame, view });
            const { data } = await devtools.send('Page.captureScreenshot', {
                format: 'jpeg', quality: 94, fromSurface: true, optimizeForSpeed: true
            });
            await write(Buffer.from(data, 'base64'));
            frame++;
            if (frame % (15 * fps) === 0) {
                disk();
                console.log('Filmed', frame / fps, 's');
            }
        }
        async function advance(to) {
            const [now, shot] = await page.evaluate(async delta => {
                const g = window.__game;
                g.advance(delta);
                await g.waitFrames(1);
                return [g.now(), g.roost?.read()?.shot ?? 'bakery'];
            }, to - elapsed);
            view = shot || 'follow';
            assert.ok(Math.abs(now - origin - to) < .1, 'Game time stalled at ' + now);
            elapsed = to;
        }
        async function step(ms) {
            request += ms;
            // Stop exactly at an input between frames (the jump is sensitive
            // to the key time). Never round whole actions to frame intervals.
            while (frame * 1000 / fps <= request + 1e-6) {
                await advance(frame * 1000 / fps);
                await grab();
            }
            if (request - elapsed > 1e-6) await advance(request);
        }
        await grab();
        report = await play(page, step, async beat => console.log('Beat', beat, (elapsed / 1000).toFixed(2)), { walk });
    });
    const game = await page.evaluate(() => ({
        device: window.__game.device(), sound: window.__game.sound(), errors: window.__game.errors
    }));
    assert.deepEqual(game.errors, []);
    const data = { fps, viewport, frame, origin, walk, views, ...report, ...game };
    save('film.json', data);
    const moments = [...report.timings, ...report.cuts.map(({ atMs }) => ({ atMs, name: 'Travel cut' }))];
    const chapters = moments.sort((a, b) => a.atMs - b.atMs).map(({ name, atMs }) => {
        const s = Math.floor(atMs / 1000);
        return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' ' + name;
    });
    writeFileSync(join(output, 'chapters.txt'), chapters.join('\n') + '\n');
    const length = frame * rate / fps;
    const mix = await page.evaluate(args => window.roostFilm.mix(...args), [origin, length, rate]);
    if (mix.sources === game.sound.started.length) {
        for (const [i, cue] of mix.timeline.entries()) {
            const { what, bus } = game.sound.started[i];
            Object.assign(cue, { what, bus });
        }
    }
    save('audio.json', mix);
    console.log('Mixer', mix.sources, 'sources,', mix.nodes, 'nodes');
    await encode([
        '-i', picture, '-f', 's16le', '-ar', String(rate), '-ac', '2', '-i', '-',
        '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
        '-movflags', '+faststart', movie
    ], async write => {
        for (let i = 0; i < length; i += rate) {
            const chunk = await page.evaluate(args => window.roostFilm.samples(...args), [i, rate]);
            await write(Buffer.from(chunk, 'base64'));
        }
    });
    assert.ok(game.sound.started.some(cue => cue.bus === 'voice'), 'No recorded dialogue played');
    assert.ok(game.sound.started.some(cue => cue.bus === 'effects'), 'No sound effects played');
    const local = JSON.parse(readFileSync(new URL('../../../../src/parts/roost/voices/index.json', import.meta.url), 'utf8'));
    const heard = game.sound.started.filter(cue => cue.bus === 'voice').map(cue => cue.what);
    const skipped = [];
    for (const { key } of report.log) {
        if (!local.lines[key]) continue;
        const pos = heard.indexOf(key);
        if (pos === -1) skipped.push(key);
        else heard.splice(pos, 1);
    }
    assert.deepEqual(skipped, [], 'The mixer missed these expected recorded lines');
}

function check() {
    const probe = JSON.parse(execFileSync('/opt/homebrew/bin/ffprobe',
        ['-v', 'error', '-show_entries', 'stream=codec_name,nb_frames,duration', '-of', 'json', movie], { encoding: 'utf8' }));
    const levels = spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-i', movie, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
    const peak = Number(/max_volume: (-?[\d.]+) dB/.exec(levels.stderr)?.[1]);
    save('probe.json', { ...probe, peak });
    assert.ok(peak > -70, 'Missing or inaudible soundtrack');
    const result = spawnSync(join(homedir(), '.local/opt/coacd-1.0.14/bin/python'), [
        '-I', join(homedir(), '.claude/skills/build-checks/scripts/shake.py'), movie, '--json'
    ], { encoding: 'utf8' });
    if (result.error) throw result.error;
    writeFileSync(join(output, 'shake.json'), result.stdout);
    console.log(result.stdout);
    // Review the movie itself, including frames before and after camera changes.
    // These contact sheets have no effect on the measured or delivered movie.
    const { views, frame } = JSON.parse(readFileSync(join(output, 'film.json'), 'utf8'));
    const samples = new Set([0, frame - 1]);
    for (let i = 0; i < frame; i += 5 * fps) samples.add(i);
    for (const v of views) for (const offset of [-2, 0, 2, fps]) {
        const i = v.frame + offset;
        if (i >= 0 && i < frame) samples.add(i);
    }
    const indices = [...samples].sort((a, b) => a - b);
    save('review-frames.json', indices);
    const select = indices.map(i => 'eq(n,' + i + ')').join('+');
    execFileSync(ffmpeg, ['-v', 'error', '-n', '-i', movie, '-an', '-vf',
        "select='" + select + "',scale=320:180,tile=4x5", '-fps_mode', 'vfr',
        '-q:v', '2', join(output, 'review-%02d.jpg')]);
    if (result.status !== 0) throw Error(result.stderr || 'The film needs a steadier camera.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.env.AW_TEST_PORTS = '5620-5623';
    mkdirSync(output, { recursive: true });
    disk();
    assert.ok(!existsSync(picture) && !existsSync(movie), 'Use a new film directory for each take');
    const site = await builtPage({ touch: true, viewport });
    try {
        const page = await site.open('?fresh=1&part=roost&still=1&seed=41&tier=high', { init: '(' + listen.toString() + ')()' });
        await record(page);
        assert.deepEqual([...site.pageErrors, ...site.outside, ...site.missing], []);
    } finally {
        await site.close();
    }
    check();
}
