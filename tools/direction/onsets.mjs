// Measure the files Vite will ship, after encoding. The sheets remain exact
// copies of Direction's lines, including the clip-relative word boundaries.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const voice = 'content/voice';
const read = file => JSON.parse(readFileSync(file, 'utf8'));

export function firstAudible(samples, channels = 1) {
    const first = samples.findIndex(value => Math.abs(value) > 10 ** (-40 / 20));
    if (first < 0) throw Error('No sample above -40 dB');
    return Math.floor(first / channels);
}

function decode(file) {
    // All the shipped lines are Opus (48 kHz decoder clock). Preserve both
    // channels if one is stereo, since a downmix can hide the first sample.
    const bytes = readFileSync(file);
    const head = bytes.indexOf('OpusHead');
    if (head < 0) throw Error('Expected an Opus recording for ' + file);
    const channels = bytes[head + 9];
    const pcm = execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', file, '-f', 'f32le', '-'],
        { maxBuffer: 16 * 1024 * 1024 });
    const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4);
    return { sample: firstAudible(samples, channels), rate: 48000, frames: samples.length / channels };
}

function recording(line, temporary) {
    if (line.file.startsWith('no recording: read on screen only')) return null;
    if (line.file.startsWith('not recorded yet:')) {
        const marks = temporary[line.caption];
        if (!marks || marks.text !== line.text || marks.starts.length !== line.words.length)
            throw Error('Missing or stale temporary take ' + line.caption);
        return 'temporary/' + line.caption + '.ogg';
    }
    return existsSync(join(voice, line.file)) ? line.file : 'screen/' + line.file;
}

export function measureLines(scenes) {
    const temporary = read(join(voice, 'temporary/markers.json'));
    const clips = new Map();
    /** @type {Record<string, { file: string, sample: number, rate: number }>} */
    const entries = {};
    for (const scene of scenes) {
        for (const line of Object.values(scene.lines)) {
            const file = recording(line, temporary);
            if (!file) continue;
            if (!clips.has(file)) clips.set(file, decode(join(voice, file)));
            const { sample, rate, frames } = clips.get(file);
            if (sample / rate >= line.end || Math.abs(frames / rate - line.duration) > .02)
                throw Error('Wrong duration or onset for ' + line.caption + ' in ' + file);
            if (entries[line.caption] && entries[line.caption].file !== file)
                throw Error('Conflicting takes for ' + line.caption);
            entries[line.caption] = { file, sample, rate };
        }
    }
    return entries;
}

export function writeOnsets() {
    const path = 'content/story/voice-onsets.json';
    const scenes = ['pick', 'ferry', 'way-in', 'town', 'roost'].flatMap(
        part => read('content/story/beats/' + part + '.json').visits);
    let lines;
    try {
        lines = measureLines(scenes);
    } catch (error) {
        // The saved timings travel with the recordings, so a computer without ffmpeg can still build the game.
        if (error.code !== 'ENOENT' || error.path !== 'ffmpeg' || !existsSync(path)) throw error;
        console.warn('ffmpeg is not installed, so this build uses the saved voice timings.');
        return;
    }
    const output = JSON.stringify(lines, null, 2) + '\n';
    if (!existsSync(path) || readFileSync(path, 'utf8') !== output) writeFileSync(path, output);
}
