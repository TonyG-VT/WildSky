import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { captionTokens } from '../../library/rh-captions/plan.ts';
import { captionWords, onset, recording, temporary, voiceOffset } from '../../src/direction/timing.ts';
import type { Scene } from '../../src/direction/sheet.ts';
import { firstAudible, measureLines } from '../../tools/direction/onsets.mjs';

const scenes: Scene[] = ['pick', 'ferry', 'way-in', 'town', 'roost'].flatMap(part =>
    JSON.parse(readFileSync('content/story/beats/' + part + '.json', 'utf8')).visits);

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
    expect(silent).toEqual(['screen.title.name', 'screen.loading', '1.33-b']);
    expect(Object.keys(decoded)).toHaveLength(163);
});
