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
    const audible = new Set<string>();
    const source: VoiceSource = {
        line: (lineId) => new Promise<LineVoice>((resolve) => { waiting.set(lineId, resolve); })
    };
    const arrive = (lineId: string): void => {
        waiting.get(lineId)!({
            duration: 0.6, words: [],
            play() { played.push(lineId); audible.add(lineId); },
            stop() { audible.delete(lineId); }
        });
    };
    return { source, arrive, played, audible };
}

async function startFour() {
    const clock = createTestClock();
    const voices = lateVoices();
    const speaker = createReadingSpeaker({ clock, library: createLineLibrary([LINES]), voice: voices.source });
    const four = speaker.say('count.four', { level: 'early' });
    voices.arrive('count.four');
    await flushMicrotasks();
    clock.advance(1);
    expect([...voices.audible]).toEqual(['count.four']);
    return { clock, voices, speaker, four };
}

describe('the reading speaker', () => {
    it('stops the active recording as soon as the next line is requested', async () => {
        const { clock, voices, speaker, four } = await startFour();
        const five = speaker.say('count.five', { level: 'early' });
        expect([...voices.audible]).toEqual([]);
        expect(speaker.state().playing).toBe(false);
        voices.arrive('count.five');
        await flushMicrotasks();
        clock.advance(1);
        expect([...voices.audible]).toEqual(['count.five']);
        expect(speaker.state().plan?.line).toBe('count.five');
        clock.advance(5000);
        await Promise.all([four, five]);
    });

    it('clearing the card stops the active recording and settles its caller', async () => {
        const { clock, voices, speaker, four } = await startFour();
        speaker.clear();
        expect([...voices.audible]).toEqual([]);
        expect(speaker.state()).toMatchObject({ plan: null, playing: false });
        await four;
        clock.advance(100);
        clock.rewind(101);
        clock.advance(1);
        expect([...voices.audible]).toEqual([]);
    });

    it('settles the card while a missing line holds its turn', async () => {
        const { clock, voices, speaker, four } = await startFour();
        const missing = speaker.say('count.unknown', { level: 'early' });
        expect(speaker.state()).toMatchObject({ plan: null, token: -1, playing: false });
        expect(speaker.current()).toBeNull();
        expect([...voices.audible]).toEqual([]);
        const five = speaker.say('count.five', { level: 'early' });
        voices.arrive('count.five');
        await flushMicrotasks();
        clock.advance(600);
        await missing;
        expect(speaker.state().plan?.line).toBe('count.five');
        expect([...voices.audible]).toEqual(['count.five']);
        clock.advance(5000);
        await Promise.all([four, five]);
        expect(voices.played).toEqual(['count.four', 'count.five']);
    });

    it('honors a clear from a line-start listener before playing the recording', async () => {
        const clock = createTestClock();
        const voices = lateVoices();
        const speaker = createReadingSpeaker({ clock, library: createLineLibrary([LINES]), voice: voices.source });
        speaker.onLine(() => speaker.clear());
        const four = speaker.say('count.four', { level: 'early' });
        voices.arrive('count.four');
        await flushMicrotasks();
        clock.advance(1);
        expect(voices.played).toEqual([]);
        expect(speaker.state().playing).toBe(false);
        await four;
    });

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
