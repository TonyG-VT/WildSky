import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createTestClock, flushMicrotasks } from '../../library/rh-game-clock/index.ts';
import { validateLinesFile } from '../../library/rh-reading-lines/validate.ts';
import { createLineLibrary, LEVEL_TABLE } from '../../library/rh-captions/library.ts';
import { planCaption } from '../../library/rh-captions/plan.ts';
import { createReadingSpeaker } from '../../src/captions/speaker.ts';
import { createSound } from '../../src/audio/sound.ts';
import { checkVoiceIndex, type VoiceIndex } from '../../src/audio/voice-index.ts';
import { line, registerDialogue, script } from '../../src/parts/roost/lines.ts';
import picked from '../../src/parts/roost/voices/index.json';
import screen from '../../content/voice/screen/index.json';
import type { Shell } from '../../src/game/shell.ts';

const takes = picked as unknown as VoiceIndex;
const panel = Object.entries(script).flatMap(([id, [, ...variants]]) =>
    variants.flatMap((words, k) => {
        if (!words) return [];
        const numbers = id === '4.23' ? [4, 5] : /\{N\}/.test(words) && id !== '4.10'
            ? Array.from({ length: 10 }, (_, i) => i + 1) : [undefined];
        return numbers.map(n => line(id, n, k));
    })
);

describe('the roost script, takes and captions', () => {
    it('keeps the reviewed words, supports every slot and omits directions and retired wording', () => {
        for (const [prefix, count] of [['4.', 64], ['4.T', 12]] as const) {
            for (let i = 1; i <= count; i++) expect(script[prefix + String(i).padStart(2, '0')]).toBeDefined();
        }
        expect(line('4.03').words).toMatch(/I'm Rafi by the way!$/);
        expect(line('4.22').words).toBe('Watch. My board says how many.');
        expect(line('4.30').words).toBe('Not again. That windmill! Stay put, you lot.');
        expect(line('+707').words).toBe('Remember we have five under here.');
        expect(line('4.34').words).toContain('Five under the cover, one on pad six.');
        expect(line('4.57').words).toContain("I'm a good artist!");
        expect(line('4.60').words).toContain('At the bridge');
        expect(line('4.T08')).toMatchObject({ words: '', seconds: 0 });
        for (const { id, words } of panel) {
            expect(words, id).not.toMatch(/[{}()[\]]|\b(?:dog|perch(?:es)?|chirp|wind-up|key|Nugget|Boing|Yawn)\b/i);
            if (id === '4.42') expect(words).not.toMatch(/under here|cover up|all this time|all now/);
            if (id.startsWith('4.T')) {
                expect(words.split(/\s+/).length, words).toBeLessThanOrEqual(6);
                expect(words, id).not.toMatch(/\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten)\b/i);
            }
        }
        const validated = validateLinesFile({ lines: panel.map(row => row.caption) });
        expect(validated.fileIssues).toEqual([]);
        expect([...validated.lineIssues]).toEqual([]);
    });

    it('matches every local voice to exactly that speaker and wording, including the boy’s intonation', () => {
        expect(picked.standIn).toBe(false);
        expect(checkVoiceIndex(takes)).toEqual([]);
        const keys = new Set(panel.filter(c => c.recorded).map(c => c.caption.id));
        for (const [id, entry] of Object.entries(takes.lines)) {
            expect(keys.has(id), id).toBe(true);
            const level = entry.levels.early;
            if (typeof level === 'string') throw Error(id);
            for (const { f } of level.clips) {
                const clip = takes.clips[f];
                const words = clip.w.map(w => w[0]).join(' ');
                expect(panel.some(row => row.speaker === entry.speaker && row.words === words), id).toBe(true);
                const bytes = readFileSync(new URL('../../src/parts/roost/voices/' + f, import.meta.url));
                expect(bytes.subarray(0, 4).toString(), id).toBe('OggS');
                expect(bytes.includes(Buffer.from('OpusHead')), id).toBe(true);
                let last = 0;
                for (const [, , , , start, end] of clip.w) {
                    expect(start, id).toBeGreaterThanOrEqual(last);
                    expect(end - start, id).toBeGreaterThanOrEqual(.0199);
                    expect(end, id).toBeLessThanOrEqual(clip.d);
                    last = end;
                }
            }
        }
        const sounds = ['4.06', '4.08', '4.09'].map(id => line(id, 3));
        expect(sounds.every(s => s.recorded)).toBe(true);
        expect(new Set(sounds.map(s => s.caption.id)).size).toBe(3);
        for (let n = 1; n <= 10; n++) {
            expect(line('4.08', n).words).toBe(line('4.35', n).words);
            expect(line('4.09', n).words).toBe(line('4.36', n).words);
        }
    });

    it('uses story speech with button reading off and resumes exactly on the shared clock', async () => {
        const clock = createTestClock();
        const sound = createSound({ clock, audible: false, speak: null });
        sound.useVoices({ index: screen, fileUrl: f => f });
        const shell = { sound } as Shell;
        registerDialogue(shell);
        registerDialogue(shell);
        for (const row of panel.filter(cue => cue.recorded)) {
            const { caption, values = {}, seconds } = row;
            const voice = await sound.voice.line(caption.id, 'early', values);
            const plan = planCaption(caption, 'early', LEVEL_TABLE, values, voice);
            expect(plan.timing, caption.id).toBe('voice');
            expect(plan.duration, caption.id).toBe(seconds);
            const timed = plan.screens.flatMap(screen => screen.tokens).filter(token => token.word);
            expect(timed.every(token => token.start !== null && token.end !== null), caption.id).toBe(true);
        }
        const sample = line('4.23', 4);
        const library = createLineLibrary([{ lines: [sample.caption] }]);
        const speaker = createReadingSpeaker({ clock, library, voice: sound.voice });
        const finished = speaker.say(sample.caption.id, { level: 'early' });
        await flushMicrotasks();
        clock.advance(200);
        expect(speaker.state().plan?.timing).toBe('voice');
        expect(speaker.state().token).toBe(0);
        clock.pause('menu');
        clock.advance(2000);
        expect(speaker.state().playing).toBe(true);
        clock.resume('menu');
        clock.advance(2000);
        await finished;
        expect(speaker.state().playing).toBe(false);
        expect(sound.report().misses).toEqual([]);
    });
});
