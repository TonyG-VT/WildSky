// Run in the film slot. Standalone: node review.mjs OUT
// Inspect a completed capture. Never change, trim or re-time the film.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ffmpeg = '/opt/homebrew/bin/ffmpeg';

// Find the indices to inspect when shake.py reports stutter. This is the
// same 320 px luminance difference, with no attempt to classify camera cuts.
// The studio's unmodified shake.py always supplies the actual verdict.
async function motion(movie) {
    const decoder = spawn(ffmpeg, ['-nostdin', '-v', 'error', '-i', movie, '-an',
        '-vf', 'scale=320:180,format=gray', '-f', 'rawvideo', '-'], { stdio: ['ignore', 'pipe', 'inherit'] });
    const finished = once(decoder, 'close');
    const size = 320 * 180;
    let previous = null, rest = Buffer.alloc(0);
    const change = [0];
    for await (const chunk of decoder.stdout) {
        rest = Buffer.concat([rest, chunk]);
        while (rest.length >= size) {
            const current = rest.subarray(0, size);
            if (previous) {
                let total = 0;
                for (let i = 0; i < size; ++i) total += Math.abs(current[i] - previous[i]);
                change.push(total / size);
            }
            previous = current;
            rest = rest.subarray(size);
        }
    }
    assert.equal((await finished)[0], 0);
    assert.equal(rest.length, 0);
    const inspect = [], jumps = [];
    for (let i = 1; i < change.length; i++) {
        if (change[i] > 20) jumps.push(i);
        if (change[i] < .3 && (change[i-2] > 1 || change[i-1] > 1) && (change[i+1] > 1 || change[i+2] > 1)) {
            inspect.push({ frame: i, difference: change.slice(Math.max(0, i-3), i+4) });
        }
    }
    return { frames: change.length, inspect, jumps };
}

// FFmpeg's expression parser has a nesting limit. Use short groups rather
// than one long chain of hundreds of frame comparisons.
function matches(list) {
    if (list.length <= 12) return '(' + list.map(i => 'eq(n,' + i + ')').join('+') + ')';
    const half = Math.floor(list.length / 2);
    return '(' + matches(list.slice(0, half)) + '+' + matches(list.slice(half)) + ')';
}

// A local caption key can now play a shared recording under another ID.
// Check the actor and complete delivery, including number punctuation, in order.
export function checkVoices(log, audio) {
    const index = JSON.parse(readFileSync(new URL('../../../../content/voice/index.json', import.meta.url), 'utf8'));
    assert.equal(index.standIn, false);
    assert.equal(audio.length, log.length, 'Every line on this route has a recording');
    for (const [i, {what}] of audio.entries()) {
        const line = index.lines[what];
        assert.ok(line, 'Missing recorded voice ' + what);
        const {speaker, words} = log[i];
        assert.equal(line.speaker === 'child' ? 'boy' : line.speaker, speaker, what);
        const clips = line.levels.early.clips;
        assert.equal(clips.length, 1, 'Expected one literal take for ' + what);
        const delivery = index.clips[clips[0].f].w.map(w => w[0]).join(' ');
        assert.equal(delivery, words, what);
    }
}

export async function review(dir) {
    const movie = join(dir, 'roost.mp4');
    const out = join(dir, 'review');
    mkdirSync(out, { recursive: true });
    const read = file => JSON.parse(readFileSync(join(dir, file), 'utf8'));
    const save = (file, obj) => writeFileSync(join(out, file), JSON.stringify(obj, null, 2) + '\n');
    const { fps, frame, views, log, origin } = read('film.json');
    const { timeline } = read('audio.json');
    const { streams } = read('probe.json');
    assert.equal(Number(streams[0].nb_frames), frame);
    for (const s of streams) assert.ok(Math.abs(Number(s.duration) - frame / fps) < 1 / fps);
    const audio = timeline.filter(c => c.bus === 'voice');
    checkVoices(log, audio);
    const starts = log.map((line, i) => ({
        id: line.id, key: line.key, recording: audio[i].what, words: line.words, frame: Math.round((line.at - origin) * fps / 1000),
        soundFrame: Math.round((audio[i].at - origin / 1000) * fps),
        msAfterRequest: Math.round(audio[i].at * 1000 - line.at)
    }));
    save('voices.json', starts);
    console.log(starts.length, 'voice cues in order. Largest onset difference from line request',
        Math.max(...starts.map(s => Math.abs(s.msAfterRequest))), 'ms');
    const data = await motion(movie);
    assert.equal(data.frames, frame);
    save('motion.json', data);
    console.log('Inspect', data.inspect.map(i => i.frame), 'near-stationary frames and', data.jumps.length, 'large changes');
    const samples = new Set([0, frame - 1]);
    for (let i = 0; i < frame; i += 5 * fps) samples.add(i);
    for (const c of starts) samples.add(c.soundFrame + Math.round(fps * .28));
    for (const v of views) for (const offset of [-2, 0, 2, fps]) samples.add(v.frame + offset);
    for (const i of data.jumps) for (const offset of [-1, 0, 1]) samples.add(i + offset);
    for (const { frame: i } of data.inspect) for (let n = i-3; n <= i+3; n++) samples.add(n);
    const indices = [...samples].filter(i => i >= 0 && i < frame).sort((a,b) => a-b);
    save('frames.json', indices);
    execFileSync(ffmpeg, ['-nostdin', '-v', 'error', '-n', '-i', movie, '-an', '-vf',
        "select='" + matches(indices) + "',scale=320:180,tile=4x5", '-fps_mode', 'vfr',
        '-q:v', '2', join(out, 'sheet-%02d.jpg')], { stdio: 'inherit' });
    console.log(indices.length, 'movie frames for review at', out);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    await review(resolve(process.argv[2]));
}
