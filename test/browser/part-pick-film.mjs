// Run after building. Pass the movie path and a scratch directory for the real mixer tracks.
// CDP and Web Audio both use the browser's wall clock. No clock stepping or dubbed lines.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { builtPage } from './built-page.ts';

const [, , movie, scratch] = process.argv;
assert.ok(movie && scratch, 'pass a movie path and audio work directory');
mkdirSync(dirname(movie), { recursive: true });
mkdirSync(scratch, { recursive: true });

function recordMixer() {
    const connect = AudioNode.prototype.connect;
    const tracks = new Map();
    AudioNode.prototype.connect = function (...args) {
        const result = connect.apply(this, args);
        const context = this.context;
        if (args[0] === context.destination && context instanceof AudioContext) {
            if (!tracks.has(context)) {
                const destination = context.createMediaStreamDestination();
                const recorder = new MediaRecorder(destination.stream, {
                    mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 160000
                });
                const track = { destination, recorder, pieces: [] };
                tracks.set(context, track);
                recorder.ondataavailable = e => track.pieces.push(e.data);
                function start() {
                    if (context.state === 'running' && !track.start) {
                        track.start = performance.timeOrigin + performance.now();
                        recorder.start();
                    }
                }
                context.addEventListener('statechange', start);
                start();
            }
            connect.call(this, tracks.get(context).destination);
        }
        return result;
    };
    window.finishAudio = () => Promise.all([...tracks.values()].filter(t => t.start).map(track => new Promise(resolve => {
        track.recorder.onstop = () => {
            const reader = new FileReader();
            reader.onload = () => resolve({ start: track.start, data: reader.result.split(',')[1] });
            reader.readAsDataURL(new Blob(track.pieces));
        };
        track.recorder.stop();
    })));
}

const viewport = { width: 1920, height: 1080 };
const site = await builtPage({ viewport });
const frames = [];
const marks = {};
let tracks;
try {
    const query = '?fresh=1&part=pick&tier=high&graphics=webgpu';
    const warm = await site.open(query);
    const url = warm.url();
    await warm.click('.aw-start-settings');
    await warm.click('.aw-menu-resume');
    await warm.click('.aw-start-go');
    await warm.waitForFunction(() => window.__game.run.state().current === 'ferry');
    await warm.close();

    const page = await site.context.newPage();
    page.on('pageerror', err => site.pageErrors.push(err.message));
    await page.addInitScript(recordMixer);
    const cdp = await site.context.newCDPSession(page);
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
        void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
        frames.push({ at: metadata.timestamp * 1000, jpeg: Buffer.from(data, 'base64') });
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
    const mark = async name => { marks[name] = await page.evaluate(() => performance.timeOrigin + performance.now()); };
    await page.goto(url);
    await page.waitForSelector('#aw-loading .aw-dawn', { state: 'attached' });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await mark('loading');
    await page.waitForFunction(() => window.__game?.ready, undefined, { timeout: 120000 });
    await mark('ready');
    assert.ok(await page.evaluate(() => window.__game.device().isWebGPU));
    async function press(name, selector, delay = 1600) {
        await page.waitForTimeout(delay);
        await mark(name);
        await page.click(selector);
    }
    await press('settings', '.aw-start-settings', 2200);
    await press('reader', '.aw-menu-read-aloud', 2350);
    await press('hearBack', '.aw-menu-resume', 1750);
    await press('return', '.aw-menu-resume', 2150);
    await press('hearSettings', '.aw-start-settings');
    await press('hearStart', '.aw-start-go');
    await press('start', '.aw-start-go');
    await page.waitForFunction(() => {
        const run = window.__game.run.state();
        return run.current === 'ferry' && !run.busy;
    });
    await mark('ferry');
    await page.waitForTimeout(1400);
    await mark('end');
    await cdp.send('Page.stopScreencast');
    tracks = await page.evaluate(() => window.finishAudio());
    assert.ok(tracks.length, 'missing mixer recording');
    assert.deepEqual([...site.outside, ...site.pageErrors, ...site.missing, ...await page.evaluate(() => window.__game.errors)], []);
} finally {
    await site.close();
}

const start = marks.loading;
const length = (marks.end - start) / 1000;
const times = Object.fromEntries(Object.entries(marks).map(([name, ms]) => [name, +((ms - start) / 1000).toFixed(3)]));
console.log('Seconds since loading', times, 'frames delivered', frames.length);
const args = ['-hide_banner', '-v', 'error', '-y', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-'];
const filters = tracks.map(({ data, start: at }, i) => {
    const path = join(scratch, 'title-' + i + '.webm');
    writeFileSync(path, Buffer.from(data, 'base64'));
    args.push('-i', path);
    const offset = Math.round(at - start);
    console.log('Mixer', i, 'offset ms', offset);
    return '[' + (i + 1) + ':a]' + (offset >= 0 ? 'adelay=delays=' + offset + ':all=1' : 'atrim=start=' + -offset / 1000 + ',asetpts=PTS-STARTPTS') + '[t' + i + ']';
});
filters.push(tracks.map((_, i) => '[t' + i + ']').join('') + 'amix=inputs=' + tracks.length + ':normalize=0,apad[mix]');
args.push('-filter_complex', filters.join(';'), '-map', '0:v', '-map', '[mix]',
    '-vf', 'scale=1920:1080:flags=lanczos:in_range=full:out_range=limited,format=yuv420p', '-color_range', 'tv',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-r', '30', '-movflags', '+faststart',
    '-c:a', 'aac', '-b:a', '192k', '-t', String(length), movie);
const encoder = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'inherit'] });
const done = once(encoder, 'close');
assert.ok(frames.length && frames[0].at < marks.ready && frames.at(-1).at > marks.start);
let index = 0;
for (let i = 0; i < 30 * length; i++) {
    const at = start + i * 1000 / 30;
    while (index + 1 < frames.length && frames[index + 1].at <= at) index++;
    if (!encoder.stdin.write(frames[index].jpeg)) await once(encoder.stdin, 'drain');
}
encoder.stdin.end();
assert.equal((await done)[0], 0);
writeFileSync(join(scratch, 'pick-times.json'), JSON.stringify(times, null, 2) + '\n');

// Review the actual encoded film around each interaction, including the crossfades.
const points = new Set([0, Math.floor(length * 30) - 1]);
for (const at of Object.values(times)) {
    for (const frames of [-2, 3, 13]) {
        const frame = Math.round(at * 30) + frames;
        if (frame >= 0 && frame < length * 30) points.add(frame);
    }
}
const selected = [...points].sort((a, b) => a - b).map(frame => 'eq(n,' + frame + ')').join('+');
const sheet = "select='" + selected + "',scale=432:244,tile=4x" + Math.ceil(points.size / 4);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', movie, '-vf', sheet, '-frames:v', '1', '-q:v', '2', join(scratch, 'frames.jpg')]);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', movie, '-vn', '-ac', '1', '-ar', '24000', '-b:a', '80k', join(scratch, 'listen.mp3')]);
