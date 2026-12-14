import { existsSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createTestClock, flushMicrotasks } from '../../library/rh-game-clock/index.ts';
import { createLineLibrary } from '../../library/rh-captions/library.ts';
import { validateLinesFile } from '../../library/rh-reading-lines/validate.ts';
import { DEFAULT_SETTINGS } from '../../src/core/settings.ts';
import { createSound } from '../../src/audio/sound.ts';
import { checkVoiceIndex, type VoiceIndex } from '../../src/audio/voice-index.ts';
import { createReadingSpeaker } from '../../src/captions/speaker.ts';
import type { Shell } from '../../src/game/shell.ts';
import { captionPosition, matchesMillLine, millLines, millSpeech, registerMillLines } from '../../src/parts/mill-1/lines.ts';
import index from '../../src/parts/mill-1/voice/index.json';
import screen from '../../content/voice/screen/index.json';

const local = index as unknown as VoiceIndex;
const number = (n: number) => String(n).padStart(2, '0');

function player() {
    const clock = createTestClock();
    const sound = createSound({ clock, audible: false });
    sound.useVoices({ index: screen, fileUrl: f => f });
    const hooks: Record<string, () => unknown> = {};
    const errors: string[] = [];
    let speaker!: ReturnType<typeof createReadingSpeaker>;
    const captions = {
        setNames() {},
        add(file: unknown) {
            const checked = validateLinesFile(file);
            expect(checked.lineIssues.size).toBe(0);
            speaker = createReadingSpeaker({
                clock, voice: sound.voice, library: createLineLibrary([file]), onError: e => errors.push(e)
            });
            return checked.fileIssues;
        },
        get speaker() { return speaker; },
        onLine: (fn: () => void) => speaker.onLine(fn),
        say: (id: string, _values: unknown, signal: AbortSignal) => speaker.say(id, { level: 'early', signal }),
        card: { element: {
            dataset: { shown: 'false' },
            classList: { add: vi.fn(), remove: vi.fn() }, style: { removeProperty: vi.fn() }
        } }
    };
    const shell = { clock, sound, captions, hook: (k: string, fn: () => unknown) => hooks[k] = fn,
        onError: (e: string) => errors.push(e) } as unknown as Shell;
    registerMillLines(shell);
    return { clock, speaker, errors, sound, speech: millSpeech(shell, () => null), hooks };
}

describe('Windmill visit dialogue', () => {
    it('keeps the welcome lines clear of the menu at both capture sizes', () => {
        for (const [width,height] of [[960,540], [1920,1080]]) {
            const anchor={x:width-22, y:91};
            const {left,top}=captionPosition(anchor,width,height,608,72);
            expect(left+304).toBeLessThanOrEqual(width-104);
            expect(left-304).toBeGreaterThanOrEqual(12);
            expect(top).toBe(12);
        }
        const below=captionPosition(null,640,420,540,80);
        expect(below).toEqual({left:320,top:104});
        expect(captionPosition({x:475,y:370},960,540,338,80)).toEqual({left:475,top:274});
    });

    it('covers the numbered rows, revised choices and all 46 answer-free hints', () => {
        expect(Object.keys(millLines)).toHaveLength(145);
        for (let n = 1; n <= 90; n++) expect(millLines['6.' + number(n)]?.text).toBeTruthy();
        for (let n = 1; n <= 46; n++) {
            const hint = millLines['6.T' + number(n)];
            expect(hint.speaker).toBe('tassel');
            expect(hint.text.split(/\s+/).length).toBeLessThanOrEqual(6);
            expect(hint.text).not.toMatch(/\d|\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/i);
        }
        expect(millLines['6.01'].text).toContain('I could use your help!');
        expect(millLines['6.03'].text).toContain('big gust of wind');
        expect(millLines['6.04'].text).toContain('Not to worry!');
        expect(millLines['6.T35'].text).toBe('Is that your old mark?');
        expect(millLines['6.67a'].text).toContain('Measure the gap.');
        expect(millLines['6.89a'].speaker).toBe('mara');
        for (const cue of ['rope', 'tie', 'peg', 'spare', 'rail', 'offer', 'once']) {
            expect(millLines['6.' + cue].speaker).toBe('mara');
        }
    });

    it('keeps the selected takes with their own timings and refuses stale or wrong-speaker audio', () => {
        expect(checkVoiceIndex(local)).toEqual([]);
        expect(Object.keys(local.lines)).toHaveLength(130);
        for (const id of Object.keys(local.lines)) expect(matchesMillLine(id, local), id).toBe(true);
        for (const [file, clip] of Object.entries(local.clips)) {
            expect(existsSync('src/parts/mill-1/voice/' + file), file).toBe(true);
            expect(clip.w.every(w => w[4] < w[5] && w[5] <= clip.d), file).toBe(true);
        }
        expect(matchesMillLine('6.01', { ...local, lines: { '6.01': local.lines['6.05'] } })).toBe(false);
        expect(matchesMillLine('6.02', { ...local, lines: {
            '6.02': { ...local.lines['6.02'], speaker: 'mara' }
        } })).toBe(false);
    });

    it('plays the matching voice on the shell clock, leaves edits captioned and keeps screen words', async () => {
        const { clock, speech, speaker, sound, errors, hooks } = player();
        expect(await sound.voice.line('ui.start.01', 'early', {})).toBeNull();
        sound.apply({ ...DEFAULT_SETTINGS, readAloud: true });
        expect(await sound.voice.line('ui.start.01', 'early', {})).toBeTruthy();
        const first = speech.say('6.02');
        await flushMicrotasks();
        expect(speaker.state().plan?.timing).toBe('voice');
        clock.advance(1); // the first game frame starts the clip
        expect(hooks.millVoice()).toMatchObject([{ id: '6.02', at: 0, file: 'src/parts/mill-1/voice/tassel-0045.ogg' }]);
        clock.advance(10000);
        await first;
        const edited = speech.say('6.rope');
        await flushMicrotasks();
        expect(speaker.state().plan?.timing).toBe('estimated');
        clock.advance(10000);
        await edited;
        expect(errors).toEqual([]);
    });

    it('holds a line when leaving, restarts it on return and can stop or reopen mid-load', async () => {
        const { clock, speech, speaker, errors, hooks } = player();
        const complete = vi.fn();
        const running = speech.say('6.02').then(complete);
        await flushMicrotasks();
        clock.advance(300);
        speech.pause(true);
        expect(hooks.millVoice()).toMatchObject([{ id: '6.02', at: 0, end: 300 }]);
        clock.advance(10000);
        await flushMicrotasks();
        expect(speaker.state().plan).toBeNull();
        expect(complete).not.toHaveBeenCalled();
        speech.pause(false);
        await flushMicrotasks();
        expect(speaker.state().playing).toBe(true);
        clock.advance(1);
        expect(hooks.millVoice()).toMatchObject([{ end: 300 }, { id: '6.02', at: 10300 }]);
        clock.advance(10000);
        await running;
        expect(complete).toHaveBeenCalledTimes(1);
        const old = speech.say('6.04');
        speech.stop();
        const current = speech.say('6.05');
        await old;
        await flushMicrotasks();
        expect(speaker.state().plan?.line).toBe('6.05');
        speech.stop();
        await current;
        expect(errors).toEqual([]);
    });
});
