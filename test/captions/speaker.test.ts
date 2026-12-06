// The reading speaker (the game's copy, src/captions/speaker.ts): a newer line wins the card and the voice,
// even when its recording is read sooner than an older line's (the outside review, 2026-12-06: "four" then
// "five", with "five" loading first, went from five back to four when "four" finished loading).
import { describe, expect, it } from 'vitest';
import { createTestClock, flushMicrotasks } from '../../library/rh-game-clock/index.ts';
import { createLineLibrary } from '../../library/rh-captions/library.ts';
import type { LineVoice, VoiceSource } from '../../library/rh-captions/voice.ts';
import { createReadingSpeaker } from '../../src/captions/speaker.ts';

const LINES = {
    lines: [
        { id: 'count.four', speaker: 'rafi', intent: 'talk', everyLevel: { text: 'Four!' } },
        { id: 'count.five', speaker: 'rafi', intent: 'talk', everyLevel: { text: 'Five!' } }
    ]
};

/** A voice source whose recordings arrive when the test says, and that records what played. */
function lateVoices() {
    const waiting = new Map<string, (voice: LineVoice) => void>();
    const played: string[] = [];
    const source: VoiceSource = {
        line: (lineId) => new Promise<LineVoice>((resolve) => { waiting.set(lineId, resolve); })
    };
    const arrive = (lineId: string): void => {
        waiting.get(lineId)!({ duration: 0.6, words: [], play: () => { played.push(lineId); }, stop: () => undefined });
    };
    return { source, arrive, played };
}

describe('the reading speaker', () => {
    it('never goes back to an older line whose recording arrives after a newer one', async () => {
        const clock = createTestClock();
        const voices = lateVoices();
        const speaker = createReadingSpeaker({ clock, library: createLineLibrary([LINES]), voice: voices.source });
        const four = speaker.say('count.four', { level: 'early' });
        const five = speaker.say('count.five', { level: 'early' });
        voices.arrive('count.five');
        await flushMicrotasks();
        clock.advance(1);
        expect(speaker.state().plan?.line).toBe('count.five');
        voices.arrive('count.four');
        await flushMicrotasks();
        clock.advance(1);
        expect(speaker.state().plan?.line).toBe('count.five');
        expect(voices.played).toEqual(['count.five']);
        clock.advance(5000);
        await Promise.all([four, five]);
        expect(voices.played).toEqual(['count.five']);
    });

    it('still says lines in turn when each recording arrives in order', async () => {
        const clock = createTestClock();
        const voices = lateVoices();
        const speaker = createReadingSpeaker({ clock, library: createLineLibrary([LINES]), voice: voices.source });
        const four = speaker.say('count.four', { level: 'early' });
        voices.arrive('count.four');
        await flushMicrotasks();
        clock.advance(1);
        expect(speaker.state().plan?.line).toBe('count.four');
        const five = speaker.say('count.five', { level: 'early' });
        voices.arrive('count.five');
        await flushMicrotasks();
        clock.advance(1);
        expect(speaker.state().plan?.line).toBe('count.five');
        expect(voices.played).toEqual(['count.four', 'count.five']);
        clock.advance(5000);
        await Promise.all([four, five]);
    });
});
