import { createHash } from 'node:crypto';
import { loadPlay } from '../../src/direction/play.ts';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { captionTokens } from '../../library/rh-captions/plan.ts';
import { captionWords, onset, proposedTakes, recording, temporary, voiceOffset } from '../../src/direction/timing.ts';
import { readParams } from '../../src/core/params.ts';
import type { Scene } from '../../src/direction/sheet.ts';
import { firstAudible, measureLines } from '../../tools/direction/onsets.mjs';

const cast = JSON.parse(readFileSync('content/voice/index.json','utf8')).voices;
const scenes: Scene[] = ['pick', 'ferry', 'way-in', 'town', 'roost'].flatMap(part =>
    JSON.parse(readFileSync('content/story/beats/' + part + '.json', 'utf8')).visits);

it('offers the recorded alternatives in place without changing the normal takes, branches or saved keys', () => {
    expect(readParams('').proposedLines).toBeUndefined();
    expect(readParams('?lines=proposed').proposedLines).toBe(true);
    const heard = [];
    for (const scene of scenes) {
        const preview = proposedTakes(scene);
        expect(preview.beats).toBe(scene.beats);
        expect(preview.pairs).toBe(scene.pairs);
        for (const [key, take] of Object.entries(preview.lines)) {
            expect(scene.lines[key].caption).toBe(key);
            if (take === scene.lines[key]) continue;
            expect(take).toBe(scene.lines[key + '-b']);
            expect(recording(take)).toBeDefined();
            heard.push(take.caption);
        }
    }
    expect(heard).toEqual(['1.15-b','1.19-b','1.20-b','1.21-b','1.23-b','1.25-b','1.26-b','1.33-b','1.34-b',
        '1.41-b','2.09-b','2.11-b','3.01-b','3.03-b','3.06-b','4.02-b','4.07-b']);
});

it('catches a word lit at clip start through 150 ms of sub-threshold audio', () => {
    const samples = new Float32Array(48000).fill(.0099);
    samples[7200] = -.0101;
    const speech = firstAudible(samples) / 48000;
    expect(speech).toBe(.15);
    const greeting = scenes.find(s => s.visit === 'greeting')!.lines['1.01'];
    const early = { ...greeting, captionStarts: { 0: 0, 1: .1 } };
    const lit = (times: number[]) => times.some(t => t < speech);
    expect(lit(early.words.map(([, t]) => t))).toBe(true);
    const times = captionWords(early, speech).map(t => t.start);
    expect(lit(times)).toBe(false);
    expect(times[0]).toBe(.15);
    expect(() => firstAudible(new Float32Array(7200))).toThrow('-40 dB');
});

it('decodes every distinct shipped take and checks every visit and caption against the cursor', () => {
    expect(scenes).toHaveLength(26);
    const decoded = measureLines(scenes);
    const silent = [];
    for (const scene of scenes) for (const line of Object.values(scene.lines)) {
        const take = decoded[line.caption];
        if (!take) { silent.push(line.caption); continue; }
        expect(recording(line), line.caption).toEqual(take);
        expect(temporary(line)).toBe(line.file.startsWith('not recorded yet:'));
        const speech = take.sample / take.rate;
        expect(onset(line)).toBe(speech);
        expect(voiceOffset(line)).toBeLessThanOrEqual(speech);
        const times = captionWords(line);
        expect(times, line.caption).toHaveLength(captionTokens(line.text).length);
        expect(times[0].start).toBe(speech);
        expect(times[0].end, line.caption).toBeGreaterThan(speech);
        expect(times.every(t => t.start >= speech), line.caption).toBe(true);
    }
    expect(silent).toEqual(['screen.title.name', 'screen.loading']);
    expect(Object.keys(decoded)).toHaveLength(164);
});

it('plays the writer’s farm and lookout count in both modes and cannot ship the old tower voice', () => {
    const approved = 'One, with a big tree. Two, with a windmill. And three, with a farm.';
    const count = loadPlay().get('ferry/islands')!;
    for (const scene of [count, proposedTakes(count)]) {
        for (const take of Object.values(scene.lines)) {
            expect(take.text).not.toMatch(/with a tower/i);
            expect(take.words.map(w => w[0]).join(' ')).not.toMatch(/with a tower/i);
        }
        expect(scene.lines['1.33']).toMatchObject({ text: approved, caption:'1.33-b', sourceKind:'new, for the owner to judge' });
        expect(scene.lines['1.34']).toMatchObject({ text:"Ooh, there's one more. Four!", caption:'1.34-b' });
        const take = scene.lines['1.33'];
        expect(recording(take).file).toBe('temporary/1.33-b.ogg');
        const markers = JSON.parse(readFileSync('content/voice/temporary/markers.json','utf8'))[take.caption];
        expect(markers).toMatchObject({ text:approved, voice:cast.tassel.voiceId });
        expect(captionWords(take).at(-1)?.start).toBe(markers.starts.at(-1));
        const clip = readFileSync('content/voice/' + recording(take).file);
        // Pin the listened-to replacement, so reverting only the audio fails too.
        expect(createHash('sha256').update(clip).digest('hex')).toBe(
            'c50de451bc69738af271526d5a3b5402e8ba78f93f53cbc5b989e7a270afe2da');
    }
});

it('uses the cast speaker for every line, including alternatives and the restart prompt', () => {
    const markers = JSON.parse(readFileSync('content/voice/temporary/markers.json', 'utf8'));
    const heard = new Set<string>();
    for (const scene of scenes) for (const line of Object.values(scene.lines)) {
        const take = recording(line);
        if (!take) continue;
        const id = line.caption;
        if (!temporary(line)) {
            expect(take.file, id).toContain('/' + line.speaker + '/');
            continue;
        }
        heard.add(id);
        const marks = markers[id];
        expect(marks, id).toMatchObject({ standIn: true, text: line.text, voice: cast[line.speaker].voiceId });
        const digest = createHash('sha256').update(readFileSync('content/voice/' + take.file)).digest('hex');
        expect(digest, id).toBe(marks.sha256);
        const words = captionWords(line);
        for (const [i, { start, end }] of words.entries()) {
            expect(start, id).toBeLessThan(end);
            expect(marks.ends[i], id).toBeGreaterThan(start);
            expect(marks.ends[i], id).toBeLessThanOrEqual(line.duration);
        }
    }
    expect([...heard].sort()).toEqual(Object.keys(markers).sort());
});
