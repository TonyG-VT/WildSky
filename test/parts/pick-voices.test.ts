import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLineLibrary } from '../../library/rh-captions/library.ts';
import { createTestClock, flushMicrotasks } from '../../library/rh-game-clock/index.ts';
import { validateLinesFile } from '../../library/rh-reading-lines/validate.ts';
import { createSound } from '../../src/audio/sound.ts';
import { checkVoiceIndex, numberClip, pickClip, type VoiceIndex } from '../../src/audio/voice-index.ts';
import { createReadingSpeaker, type SaidLine } from '../../src/captions/speaker.ts';
import { createEvents } from '../../src/core/events.ts';
import { memoryStore } from '../../src/core/save.ts';
import { openPlayerSave } from '../../src/game/save.ts';
import { createSettings } from '../../src/core/settings.ts';
import type { Shell } from '../../src/game/shell.ts';
import { bindStoryNames, nameCards, nameChoices, replyChoices, sayStory, tasselButton } from '../../src/ui/story-controls.ts';
import { bindStoryCaptions, combineVoices, screenClipUrls, storyVoices, storyVoiceSource, voiceLookup } from '../../src/ui/story-voices.ts';
import opening from '../../content/voice/index.json';
import screen from '../../content/voice/screen/index.json';
import story from '../../content/voice/story/index.json';

describe('one voice index', () => {
    it('resolves every approved clip and keeps the nine recorded names alongside the cast', () => {
        const { index, fileUrl } = storyVoices;
        expect(checkVoiceIndex(index)).toEqual([]);
        const approved = opening.standIn === false ? Object.keys(opening.lines) : [];
        expect(Object.keys(index.lines).sort()).toEqual([...new Set([...Object.keys(screen.lines), ...approved, ...Object.keys(story.lines)])].sort());
        expect(screenClipUrls).toHaveLength(Object.keys(screen.clips).length);
        for (const file of Object.keys(index.clips)) expect(fileUrl(file), file).toBeTruthy();
        expect(nameCards(null)).toHaveLength(9);
        for (const card of nameCards(null)) {
            const clip = pickClip(index, card.voice, 'early', {});
            expect('file' in clip && index.clips[clip.file].w[0][0]).toBe(card.text + '.');
            expect(nameCards(card.id)).toEqual([card]);
            expect(nameCards(card.text)).toEqual([card]);
        }
        expect(nameCards('name-9')[0].text).toBe('Ivy');
        expect(nameCards('bogus')).toEqual(nameCards(null));
    });

    it('leaves out the stand-in cast and resolves the 28 dock and bank recordings when delivered', () => {
        const { index, fileUrl } = storyVoices;
        if (opening.standIn !== false) {
            expect(Object.keys(index.clips).some(file => file.startsWith('clips/'))).toBe(false);
            expect(fileUrl(Object.keys(opening.clips)[0])).toBeUndefined();
            return;
        }
        const ids = (name: string, start: number, count: number) =>
            Array.from({ length: count }, (_, i) => name + '-' + String(start + i).padStart(4, '0'));
        const dock = [...ids('gale', 27, 6), ...ids('tassel', 15, 10), ...ids('rafi', 1, 8),
            ...ids('you', 8, 3), 'mara-0003'];
        for (const id of dock) {
            const take = pickClip(index, id, 'early', {}, 0, 'look-1');
            expect('file' in take && fileUrl(take.file), id).toBeTruthy();
        }
        expect(index.lines['you-0008'].speaker).toBe('child');
    });

    it('accepts aliases of one recording and keeps counted numbers apart from questions', () => {
        const take = (f: string) => ({ speaker: 'child', levels: { early: { clips: [{ f }] } } });
        const sample: VoiceIndex = {
            schema: storyVoices.index.schema, numbers: {},
            clips: {
                count: { d: 1, w: [['Three.', 'three', 0, 1, 0, 1, 0, 5]] },
                question: { d: 1, w: [['Three?', 'three', 0, 1, 0, 1, 0, 5]] },
            },
            lines: { '4.06.n3': take('count'), '4.26.n3': take('count'), '4.08.n3': take('question') },
        };
        const bank = combineVoices({ '': sample });
        expect(pickClip(bank, '4.26.n3', 'early', {})).toEqual({ file: 'count' });
        const find = voiceLookup(bank), local = { id: 'roost.4.06.0.3', speaker: 'boy' };
        expect(find({ ...local, text: 'Three.' })).toBe('4.06.n3');
        expect(find({ ...local, text: 'Three?' })).toBe('4.08.n3');
        expect(find({ ...local, text: 'Three!' })).toBeNull();
    });

    it('requires the right catalog ID when identical words have different performances', () => {
        const take = (f: string) => ({ speaker: 'tassel', levels: { early: { clips: [{ f }] } } });
        const clip = { d: 1, w: [["You count. I'll point.", "you", 0, 1, 0, 1, 0, 3]] } as const;
        const find = voiceLookup({
            schema: storyVoices.index.schema, numbers: {}, clips: { a: clip, b: clip },
            lines: { '4.T12': take('a'), '6.T46': take('b') },
        });
        const hint = { speaker: 'tassel', text: "You count. I'll point." };
        expect(find({ ...hint, id: 'tassel-0039' })).toBe('4.T12');
        expect(find({ ...hint, id: 'tassel-0094' })).toBe('6.T46');
        expect(find({ ...hint, id: 'unrelated' })).toBeNull();
    });

    it('separates equal relative paths, look variants, borrowed levels and number banks', () => {
        const sample: VoiceIndex = {
            schema: storyVoices.index.schema,
            clips: { a: { d: 1, w: [] }, b: { d: 2, w: [] } },
            numbers: { child: { count: { 1: 'b' } } },
            lines: { sky: { speaker: 'child', levels: { early: { clips: [{ f: 'a' }] } },
                alt: { 'look-1': { levels: { early: 'reader', reader: { clips: [{ f: 'b' }] } } } } } }
        };
        const joined = combineVoices({ screen: { ...sample, lines: {}, numbers: {} }, story: sample });
        expect(checkVoiceIndex(joined)).toEqual([]);
        expect(pickClip(joined, 'sky', 'early', {}, 0, 'look-1')).toEqual({ file: 'story/b' });
        expect(numberClip(joined, 'child', 1)).toBe('story/b');
        expect(Object.keys(joined.clips).sort()).toEqual(['screen/a', 'screen/b', 'story/a', 'story/b']);
        expect(voiceLookup(joined)({ id: 'sky', speaker: 'gale', text: 'One.' })).toBeNull();
    });
});

// Native EventTarget with only the layout-independent DOM that the controls use.
class NodeStub extends EventTarget {
    dataset: Record<string, string> = {};
    children: NodeStub[] = [];
    disabled = false;
    removed = false;
    classList = { add: vi.fn() };
    style = { setProperty: vi.fn(), removeProperty: vi.fn() };
    append(...nodes: NodeStub[]) { this.children.push(...nodes); }
    replaceChildren(...nodes: NodeStub[]) { this.children = nodes; }
    querySelectorAll() { return this.children; }
    setAttribute() {}
    remove() { this.removed = true; }
    click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
}

function harness(name: string | null = null) {
    const clock = createTestClock(), element = new NodeStub();
    const settings = createSettings(null);
    const sound = createSound({ clock, audible: false, speak: null });
    settings.onChange(next => sound.apply(next));
    expect(sound.useVoices(storyVoices)).toEqual([]);
    const lines = new Map();
    const library = { ...createLineLibrary([]), get: (id: string) => lines.get(id) };
    const speaker = createReadingSpeaker({ clock, library, voice: storyVoiceSource(sound.voice) });
    const heard: SaidLine[] = [];
    speaker.onLine(line => heard.push(line));
    const frames = new Set<() => void>();
    const shell = {
        clock, sound, settings, save: { current: () => ({ name }) }, events: createEvents(),
        captions: {
            card: { element }, speaker, setNames() {},
            add(file: unknown) {
                const { lines: next, fileIssues, lineIssues } = validateLinesFile(file);
                for (const line of next) lines.set(line.id, line);
                return [...fileIssues, ...lineIssues.values()];
            },
            say: (id: string, values?: Readonly<Record<string, number>>, signal?: AbortSignal) =>
                speaker.say(id, { level: 'early', values, signal })
        },
        stage: { camera: { getPosition: () => ({ clone() { return this; } }) },
            frames: { onFrame(fn: () => void) { frames.add(fn); return () => frames.delete(fn); } } },
        onError: (error: string) => { throw Error(error); }
    } as unknown as Shell;
    bindStoryCaptions(shell.captions, sound.voice);
    return { shell, heard, clock, frames, element };
}

beforeEach(() => {
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('innerWidth', 1920);
    vi.stubGlobal('innerHeight', 1080);
    vi.stubGlobal('document', { body: new NodeStub(), createElement: () => new NodeStub(), createElementNS: () => new NodeStub() });
});
afterEach(() => vi.unstubAllGlobals());

describe('script words and button rules', () => {
    it('keeps names across scenes and labels only the current approved child name', async () => {
        const { shell, element } = harness();
        const save = await openPlayerSave(memoryStore(), shell.onError);
        const install = vi.fn();
        shell.captions.setNames = install;
        const off = bindStoryNames(shell.captions, save);
        shell.captions.setNames({ gale: 'Captain Gale' });
        shell.captions.setNames({ rafi: 'Rafi' });
        expect(install).toHaveBeenCalledOnce();
        expect(install.mock.calls[0][0]).toEqual({ gale: 'Captain Gale', rafi: 'Rafi' });
        await save.write(s => ({ ...s, name: 'sam' }));
        expect(element.style.setProperty).toHaveBeenLastCalledWith('--aw-child-label', '"Sam: "');
        await save.write(s => ({ ...s, name: 'unknown-name' }));
        expect(element.style.removeProperty).toHaveBeenLastCalledWith('--aw-child-label');
        await save.write(s => ({ ...s, name: 'name-9' }));
        expect(element.style.setProperty).toHaveBeenLastCalledWith('--aw-child-label', '"Ivy: "');
        await save.startOver();
        expect(element.style.removeProperty).toHaveBeenCalledTimes(3);
        off();
    });

    it('finds literal captions registered by a part and forgets superseded or non-story bindings', async () => {
        const { shell, clock, heard } = harness();
        const id = 'visit.bea.0', text = 'Oh! Now the sack side’s too heavy.';
        for (const [intent, words] of [['story', text], ['story', text + ' ' + text], ['name', text]]) {
            expect(shell.captions.add({ lines: [{ id, speaker: 'bea', intent, everyLevel: { text: words } }] })).toEqual([]);
            const done = shell.captions.say(id);
            await flushMicrotasks();
            await clock.stepAsync(15000);
            await done;
        }
        expect(heard.map(line => line.timing)).toEqual(['voice', 'estimated', 'estimated']);
    });

    it('passes the lesson numbers through the shared caption reader to the take selector', async () => {
        const { shell, clock } = harness();
        const select = vi.spyOn(shell.sound.voice, 'line');
        const values = { gap: 7, piece: 5 };
        const done = sayStory(shell, { id: 'mara-0178', speaker: 'Mara', values,
            text: 'This gap is seven blocks long. This piece is five.' });
        await flushMicrotasks();
        expect(select).toHaveBeenCalledWith('mara-0178', 'early', values);
        await clock.stepAsync(10000);
        await done;
    });

    it('uses a cast take with reading off, and declines a stale take even on the same ID', async () => {
        const { shell, heard, clock } = harness();
        const original = { id: 'bea-0039', speaker: 'Bea', text: 'Oh! Now the sack side’s too heavy.' };
        for (const line of [original, { ...original, text: 'Oh! Now the sack side’s too light.' },
            { ...original, id: 'other.id' }, { ...original, speaker: 'Mara' }]) {
            const done = sayStory(shell, line);
            await flushMicrotasks();
            await clock.stepAsync(8000);
            await done;
        }
        expect(heard.map(line => line.timing)).toEqual(['voice', 'estimated', 'voice', 'estimated']);
        expect(heard[1].text).toContain('too light');
        expect(heard[2].line).toBe('other.id');
        expect(await shell.sound.voice.line('ui.name.max', 'early', {})).toBeNull();
        shell.settings.set({ readAloud: true });
        expect(await shell.sound.voice.line('ui.name.max', 'early', {})).toBeTruthy();
    });

    it('moves with the speaker through a held question and releases on abort', async () => {
        const { shell, element, clock, frames } = harness();
        const ac = new AbortController();
        let x = 400;
        const done = sayStory(shell, { id: '+0', speaker: 'Tassel', text: 'Did I bonk you?', anchor: () => ({ x, y: 300 }) }, ac.signal);
        await flushMicrotasks();
        expect(shell.captions.speaker.state().plan?.line).toBe('plus-0');
        x = 430;
        frames.forEach(fn => fn());
        expect(element.style.setProperty).toHaveBeenCalledWith('--story-x', '430px');
        await clock.stepAsync(shell.captions.speaker.state().plan!.duration * 1000 + 1);
        await done;
        expect(frames.size).toBe(1);
        ac.abort();
        expect(frames.size).toBe(0);
        expect(shell.captions.speaker.state().plan).toBeNull();
        expect(element.dataset.story).toBe('false');
    });

    it('a reply aborted while its preview is playing cannot answer in the next part', async () => {
        const { shell, clock, frames } = harness();
        const signal = new AbortController(), choose = vi.fn();
        const row = replyChoices(shell, [{ id: '1.02', text: 'Are we there yet?' }], choose, { signal: signal.signal });
        const card = row.element.children[0] as HTMLButtonElement;
        card.click();
        card.click();
        await flushMicrotasks();
        expect(shell.captions.speaker.state().playing).toBe(true);
        signal.abort();
        await clock.stepAsync(6000);
        expect(choose).not.toHaveBeenCalled();
        expect(frames.size).toBe(0);
        expect(shell.captions.speaker.state().plan).toBeNull();
    });

    it('previews optional answers in the boy’s voice path, taps through once and never cuts the selected line', async () => {
        const { shell, heard, clock } = harness();
        const choose = vi.fn();
        const row = replyChoices(shell, [{ id: '1.02', text: 'Are we there yet?' }, { id: '1.04', text: 'I’m hungry.' }], choose);
        const [first, second] = row.element.children as unknown as NodeStub[];
        first.click();
        await flushMicrotasks();
        expect(first.dataset.armed).toBe('true');
        second.click();
        second.click();
        second.click();
        await flushMicrotasks();
        expect(second.dataset.chosen).toBe('true');
        expect(heard.map(line => [line.speaker, line.line])).toEqual([['child', '1.02'], ['child', '1.04']]);
        expect(choose).not.toHaveBeenCalled();
        await clock.stepAsync(6000);
        expect(choose).toHaveBeenCalledExactlyOnceWith('1.04');
    });

    it('walking on skips an optional answer, while Bea still waits for one tap', async () => {
        const { shell, clock, heard } = harness();
        const choose = vi.fn(), lines = [{ id: '3.10.child', text: 'Who, me?' }];
        replyChoices(shell, lines, choose, { walkedOn: () => true });
        await clock.stepAsync(30);
        expect(choose).toHaveBeenCalledExactlyOnceWith(null);
        choose.mockClear();
        const row = replyChoices(shell, lines, choose, { singleTap: true });
        await clock.stepAsync(3000);
        expect(choose).not.toHaveBeenCalled();
        (row.element.children[0] as HTMLButtonElement).click();
        await flushMicrotasks();
        await clock.stepAsync(3000);
        expect(heard.map(line => line.text)).toEqual(['Who, me?']);
        expect(choose).toHaveBeenCalledExactlyOnceWith('3.10.child');
    });

    it('shows only a saved name on return and shares reading, disarm and disposal with help', async () => {
        const { shell } = harness('name-juno');
        const choose = vi.fn(), ask = vi.fn();
        const row = nameChoices(shell, choose);
        expect(row.element.children).toHaveLength(1);
        (row.element.children[0] as HTMLButtonElement).click();
        expect(choose).toHaveBeenCalledExactlyOnceWith('name-juno');
        const button = tasselButton(shell, ask);
        button.button.click();
        expect(ask).toHaveBeenCalledTimes(1);
        expect(shell.sound.report().said).toEqual([]);
        shell.settings.set({ readAloud: true, sound: false });
        choose.mockClear();
        const again = nameChoices(shell, choose);
        const card = again.element.children[0] as HTMLButtonElement;
        card.click();
        expect(choose).not.toHaveBeenCalled();
        card.click();
        expect(choose).toHaveBeenCalledExactlyOnceWith('name-juno');
        button.button.click();
        await shell.events.emit('menu-open');
        button.button.click();
        expect(ask).toHaveBeenCalledTimes(1);
        button.button.click();
        button.destroy();
        button.button.click();
        expect(ask).toHaveBeenCalledTimes(2);
        expect(shell.sound.report().said.map(item => item.id)).toEqual(['ui.name.juno', 'ui.ask-tassel.01', 'ui.ask-tassel.01']);
    });
});
