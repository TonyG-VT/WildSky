// The voice index with Aetherwild's own format name, and its check: it finds every malformed index the
// library's isVoiceIndex let through (no numbers bank, a words list holding null, a clip missing from
// the list, a slotted recording missing a number), so the page never plays from one.
import { describe, expect, it } from 'vitest';
import { EMPTY_VOICE_INDEX, VOICE_INDEX_SCHEMA, checkVoiceIndex, isVoiceIndex, numberClip, pickClip, wordsOf, type VoiceIndex } from '../../src/audio/voice-index.ts';

const w = (text: string, start: number, end: number) => [text, text.replace(/[^A-Za-z0-9]/g, ''), start, end, start, end, 0, text.length] as const;
const good: VoiceIndex = {
    schema: VOICE_INDEX_SCHEMA,
    lines: {
        'roost.hello': { speaker: 'rafi', levels: { early: { clips: [{ f: 'rafi/hello.1.ogg' }, { f: 'rafi/hello.2.ogg' }] }, picture: 'early' } },
        'roost.count': { speaker: 'rafi', levels: { early: { slots: ['n'], clips: [{ v: { n: 3 }, f: 'rafi/count.3.ogg' }, { v: { n: 4 }, f: 'rafi/count.4.ogg' }] } } }
    },
    numbers: { rafi: { count: { '1': 'rafi/n1.ogg' } } },
    clips: {
        'rafi/hello.1.ogg': { d: 1.2, w: [w('Hello!', 0.1, 0.6)] },
        'rafi/hello.2.ogg': { d: 1.1, w: [w('Hi!', 0.1, 0.4)] },
        'rafi/count.3.ogg': { d: 1, w: [w('Three.', 0.1, 0.5)] },
        'rafi/count.4.ogg': { d: 1, w: [w('Four.', 0.1, 0.5)] },
        'rafi/n1.ogg': { d: 0.5, w: [w('One', 0, 0.4)] }
    }
};

describe('the voice index', () => {
    it('has Aetherwild\'s own format name', () => {
        expect(VOICE_INDEX_SCHEMA).toBe('aetherwild/voice-index/1');
        expect(checkVoiceIndex({ ...good, schema: 'riverheart/voice-index/1' }).join()).toMatch(/not aetherwild\/voice-index\/1/);
    });

    it('passes a whole index and an empty one', () => {
        expect(checkVoiceIndex(good)).toEqual([]);
        expect(isVoiceIndex(good)).toBe(true);
        expect(checkVoiceIndex(EMPTY_VOICE_INDEX)).toEqual([]);
    });

    it('finds each malformed index the library let through', () => {
        const { numbers: _n, ...noBank } = good;
        expect(checkVoiceIndex(noBank).join()).toMatch(/no numbers bank/);
        const nullWord = { ...good, clips: { ...good.clips, 'rafi/hello.1.ogg': { d: 1.2, w: [null] } } };
        expect(checkVoiceIndex(nullWord).join()).toMatch(/word 1 isn't/);
        const missingClip = { ...good, lines: { ...good.lines, 'roost.bye': { speaker: 'rafi', levels: { early: { clips: [{ f: 'rafi/bye.ogg' }] } } } } };
        expect(checkVoiceIndex(missingClip).join()).toMatch(/rafi\/bye.ogg isn't in the clips list/);
        const missingSlot = { ...good, lines: { ...good.lines, 'roost.count': { speaker: 'rafi', levels: { early: { slots: ['n'], clips: [{ f: 'rafi/count.3.ogg' }] } } } } };
        expect(checkVoiceIndex(missingSlot).join()).toMatch(/doesn't give every slot a number/);
        const noLength = { ...good, clips: { ...good.clips, 'rafi/n1.ogg': { d: 0, w: [] } } };
        expect(checkVoiceIndex(noLength).join()).toMatch(/no length/);
        const badBorrow = { ...good, lines: { ...good.lines, 'roost.hello': { speaker: 'rafi', levels: { picture: 'reader' } } } };
        expect(checkVoiceIndex(badBorrow).join()).toMatch(/borrows from "reader"/);
        expect(checkVoiceIndex(null)).toEqual(['the voice index is not an object']);
    });

    it('picks a line\'s recording by level, take and numbers, as the library did', () => {
        expect(pickClip(good, 'roost.hello', 'early', {}, 0)).toEqual({ file: 'rafi/hello.1.ogg' });
        expect(pickClip(good, 'roost.hello', 'early', {}, 3)).toEqual({ file: 'rafi/hello.2.ogg' });
        expect(pickClip(good, 'roost.hello', 'picture', {})).toEqual({ file: 'rafi/hello.1.ogg' });
        expect(pickClip(good, 'roost.count', 'early', { n: 4 })).toEqual({ file: 'rafi/count.4.ogg' });
        expect(pickClip(good, 'roost.count', 'early', { n: 9 })).toEqual({ missing: 'roost.count at early: no recording for n 9' });
        expect(pickClip(good, 'roost.nope', 'early', {})).toEqual({ missing: 'roost.nope: no voice recorded' });
        expect(numberClip(good, 'rafi', 1)).toBe('rafi/n1.ogg');
        expect(numberClip(good, 'rafi', 2)).toBeNull();
        expect(wordsOf(good.clips['rafi/hello.1.ogg']!)[0]).toMatchObject({ text: 'Hello!', word: 'Hello', wordStart: 0.1, wordEnd: 0.6 });
    });
});
