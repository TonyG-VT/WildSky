// Stepped talking check. The driver owns the clock and every input. Screenshots
// can take much longer than a frame, so replay the game's logged takes and cues
// against the captured frame times. This can't measure live speaker latency.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { once } from 'node:events';
import { volumeGain } from '../../src/core/volume.ts';

const hz = 48000;
const ffmpeg = ['-hide_banner', '-loglevel', 'error', '-y', '-threads', '2'];
const themes = {
    'haven.theme-4': ['library/aw-sound-music-haven-day/theme-4.ogg', 720 / 96 - 5.56],
    'haven.theme-9': ['library/aw-sound-music-haven-night/theme-9.ogg', 480 / 84 - 4.46],
};

function encode(args) {
    const child = spawn('ffmpeg', [...ffmpeg, ...args], { stdio: ['pipe', 'ignore', 'inherit'] });
    const done = once(child, 'close').then(([code]) => {
        if (code !== 0) throw Error('Film encoder stopped with code ' + code);
    });
    // The browser may close first on a failed run. Keep the original driver
    // error in that case, and surface encoder errors on the next write/finish.
    void done.catch(() => {});
    let failure;
    child.stdin.on('error', error => { failure = error; });
    return {
        async write(buffer) {
            if (failure) throw failure;
            if (!child.stdin.write(buffer)) await Promise.race([once(child.stdin, 'drain'), done]);
        },
        finish() { child.stdin.end(); return done; },
        abort() { child.stdin.destroy(); child.kill(); }
    };
}

// The browser reports the gain of each outdoor bed, the score's actual starts
// and rests, and every effect's random pick, rate, balance and place in time.
async function sample(page) {
    return page.evaluate(() => {
        const g = window.__game;
        return {
            at: g.now(),
            cues: g.cues.report().played,
            beds: g.morning.read()?.ambience?.beds ?? [],
            theme: g.morning.music()?.playing ?? null
        };
    });
}

export async function createFilm(page, pathStem, fps = 30) {
    mkdirSync(dirname(pathStem), { recursive: true });
    const settings = await page.evaluate(() => window.__game.settings.read());
    const picture = pathStem + '.picture.mp4';
    const video = encode(['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0',
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2:in_range=full:out_range=limited,format=yuv420p',
        '-c:v', 'libx264', '-threads', '3', '-preset', 'veryfast', '-crf', '17', picture]);
    page.once('close', video.abort);
    const times = [], beds = [], cues = [];
    // Drain the game's bounded list before it rolls over. Keep simultaneous
    // duplicates (e.g. both feet landing) while dropping previously seen rows.
    const seen = new Set();
    async function collect(frame) {
        const { at, cues: played, ...ambient } = await sample(page);
        const counts = new Map();
        for (const cue of played) {
            const key = JSON.stringify(cue);
            const occurrence = (counts.get(key) ?? 0) + 1;
            counts.set(key, occurrence);
            const unique = key + occurrence;
            if (!seen.has(unique)) cues.push(cue);
            seen.add(unique);
        }
        beds.push({ frame, at, ...ambient });
        return at;
    }
    return {
        async frame() {
            const at = times.length % Math.max(1, Math.round(fps / 2)) === 0
                ? await collect(times.length) : await page.evaluate(() => window.__game.now());
            if (times.at(-1) > at) throw Error('Game clock ran backwards during film');
            times.push(at);
            await video.write(await page.screenshot({ type: 'jpeg', quality: 94, scale: 'css' }));
        },
        async finish() {
            if (!times.length) throw Error('Film has no frames');
            await collect(times.length);
            const voices = await page.evaluate(() => window.__game.millVoice());
            page.off('close', video.abort);
            await video.finish();
            const log = { fps, times, settings, voices, cues, beds };
            writeFileSync(pathStem + '.mix.json', JSON.stringify(log, null, 2) + '\n');
            await mix(pathStem, log);
            return { frames: times.length, seconds: times.length / fps,
                chimes:cues.filter(c=>c.file && c.command==='orin-clock-chime').map(c=>c.at),
                voices: voices.filter(v => v.file).length, cues: cues.filter(c => c.file).length };
        }
    };
}

// Decode each take once. Keep the score and environmental loops in stereo.
// ffmpeg converts mono sources to stereo at -3 dB per channel.
function decode(file, step = false) {
    const raw = execFileSync('ffmpeg', [...ffmpeg, '-nostdin', '-i', file,
        ...(step ? ['-af', 'highpass=f=160'] : []),
        '-ac', '2', '-ar', String(hz), '-f', 'f32le', 'pipe:1'], { maxBuffer: 128 * 1024 ** 2 });
    return new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
}

async function mix(stem, { times, fps, settings, voices, cues, beds }) {
    const frame = i => Math.round(i * hz / fps);
    const length = frame(times.length);
    const out = new Float32Array(length * 2);
    const cache = new Map();
    function read(file, step) {
        if (!cache.has(file)) cache.set(file, decode(file, step));
        return cache.get(file);
    }
    // Events that started just before the first frame retain their offset.
    function sampleAt(at) {
        if (at < times[0]) return Math.round((at - times[0]) * hz / 1000);
        const i = times.findIndex(t => t >= at);
        if (i < 0) return length;
        if (i === 0) return 0;
        return frame(i - (times[i] - at) / (times[i] - times[i - 1]));
    }
    const level = key => settings.sound ? volumeGain(settings[key]) : 0;
    const speaking = new Uint8Array(length);
    for (const v of voices) {
        if (!v.file) continue;
        const s = sampleAt(v.at), audio = read(v.file);
        const end = Math.min(length, s + audio.length / 2, sampleAt(v.end ?? v.at + v.seconds * 1000));
        if (end <= Math.max(0, s)) continue;
        speaking.fill(1, Math.max(0, s), end);
        const gain = Math.SQRT2 * 1.6 * level('voices');
        for (let i = Math.max(0, s); i < end; i++) {
            const k = gain * Math.min(1, (end - i) / (hz * .008));
            out[2*i] += k * audio[2*(i-s)];
            out[2*i+1] += k * audio[2*(i-s)+1];
        }
    }
    cache.clear();
    function duck(minimum, down, up) {
        const envelope = new Float32Array(length);
        let value = 1;
        for (let i = 0; i < length; i++) {
            value = speaking[i] ? Math.max(minimum, value - (1 - minimum) / (hz * down))
                : Math.min(1, value + (1 - minimum) / (hz * up));
            envelope[i] = value;
        }
        return envelope;
    }
    const effects = duck(.6, .08, .5);
    for (const cue of cues) {
        if (!cue.file) continue;
        const audio = read('audio/game/sfx/' + cue.file, cue.command.startsWith('steps.'));
        const s = sampleAt(cue.at), angle = (cue.pan + 1) * Math.PI / 4;
        const k = level('sounds') * .9 * cue.gain * Math.SQRT2;
        const left = k * Math.cos(angle), right = k * Math.sin(angle);
        for (let i = Math.max(0, s); i < length; i++) {
            const pos = (i - s) * cue.rate, j = Math.floor(pos), f = pos - j;
            if (2*j+3 >= audio.length) break;
            out[2*i] += effects[i] * left * (audio[2*j] * (1-f) + audio[2*j+2] * f);
            out[2*i+1] += effects[i] * right * (audio[2*j+1] * (1-f) + audio[2*j+3] * f);
        }
    }
    cache.clear();
    const ambient = duck(.4, .18, .7);
    const loops = new Map();
    for (let n = 0; n < beds.length - 1; n++) {
        const { beds: playing, theme, frame: from } = beds[n];
        const gains = new Map(playing.map(b => ['audio/game/sfx/' + b.file, b.gain * level('sounds')]));
        if (themes[theme]) gains.set(themes[theme][0], .08 * level('music'));
        const start = frame(from), end = frame(beds[n+1].frame);
        for (const file of gains.keys()) {
            if (!loops.has(file)) {
                const music = themes[theme]?.[0] === file;
                loops.set(file, { gain: 0, first: start, offset: music ? Math.round(themes[theme][1] * hz) : 0, music });
            }
        }
        for (const [file, loop] of loops) {
            const audio = read(file);
            const target = gains.get(file) ?? 0;
            const fade = Math.max(1, Math.min(end - start, hz * (loop.music ? 4 : .5)));
            for (let i = start; i < end; i++) {
                const p = 2 * ((loop.offset + i - loop.first) % (audio.length / 2));
                const gain = loop.gain + (target - loop.gain) * Math.min(1, (i - start) / fade);
                const k = ambient[i] * gain * (loop.music ? Math.min(1, (i - loop.first) / (hz * 4)) : 1);
                out[2*i] += k * audio[p];
                out[2*i+1] += k * audio[p+1];
            }
            loop.gain = target;
            if (!target) loops.delete(file);
        }
    }
    const movie = encode(['-i', stem + '.picture.mp4', '-f', 'f32le', '-ar', String(hz), '-ac', '2',
        '-i', 'pipe:0', '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy',
        '-af', 'alimiter=limit=0.85:level=0:latency=1', '-c:a', 'aac', '-b:a', '192k',
        '-movflags', '+faststart', stem + '.mp4']);
    await movie.write(Buffer.from(out.buffer));
    await movie.finish();
}
