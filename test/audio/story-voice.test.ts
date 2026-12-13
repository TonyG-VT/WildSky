// The story takes put in by the sound build (BUILD-LIST 3.7 and 3.8): Bea's sack and level lines and Mara's gap line,
// imported by tools/voice/import_voice.mjs into their own index (content/voice/story). Each recording's timed words are
// its line's words now, and the index is one the game can use once the story parts load it.
import { describe, expect, it } from 'vitest';
import index from '../../content/voice/story/index.json';
import { checkVoiceIndex, type VoiceIndex } from '../../src/audio/voice-index.ts';

const norm = (t: string): string => t.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
const voiceIndex = index as unknown as VoiceIndex;
/** The lines as the demo script writes them (reset-2026-12-09/full-script-final.md), by recording id. */
const LINES: Readonly<Record<string, { speaker: string; text: string }>> = {
    'bea-0039': { speaker: 'bea', text: "Oh! Now the sack side's too heavy." },
    'bea-0048': { speaker: 'bea', text: 'Level! Seven is the same as eight take away one.' },
    'mara-0178': { speaker: 'mara', text: 'This gap is seven blocks long. This piece is five.' }
};

describe('the story takes the sound build put in', () => {
    it('has a usable index of picked takes, not stand-ins', () => {
        expect(checkVoiceIndex(index)).toEqual([]);
        expect((index as { standIn: boolean }).standIn).toBe(false);
        expect(Object.keys(voiceIndex.lines).sort()).toEqual(Object.keys(LINES).sort());
    });

    it('has each line\'s recording saying its words, by its own speaker', () => {
        for (const [id, line] of Object.entries(LINES)) {
            const entry = voiceIndex.lines[id]!;
            expect(entry.speaker, id).toBe(line.speaker);
            const level = entry.levels['early'];
            if (!level || typeof level === 'string') throw new Error(`${id}: no recording`);
            const clip = voiceIndex.clips[level.clips[0]!.f]!;
            expect(norm(clip.w.map((w) => w[0]).join(' ')), id).toBe(norm(line.text));
            expect(clip.d, id).toBeGreaterThan(2);
        }
    });
});
