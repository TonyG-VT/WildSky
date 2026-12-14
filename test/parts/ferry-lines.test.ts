import { expect, it } from 'vitest';
import screen from '../../content/voice/screen/index.json';
import world from '../../content/story/world.json';
import { createLineLibrary } from '../../library/rh-captions/library.ts';
import { createTestClock, flushMicrotasks } from '../../library/rh-game-clock/index.ts';
import { validateLinesFile } from '../../library/rh-reading-lines/validate.ts';
import { createSound, LINE_LEVEL } from '../../src/audio/sound.ts';
import { createReadingSpeaker } from '../../src/captions/speaker.ts';
import { DEFAULT_SETTINGS } from '../../src/core/settings.ts';
import { useFerryVoices } from '../../src/parts/ferry/lines-audio.ts';
import script from '../../src/parts/ferry/lines-data.json';
import takes from '../../src/parts/ferry/lines-voices/index.json';

it('plays the ferry takes in step with the shared captions, including after a menu pause', async () => {
    const clock = createTestClock();
    const sound = createSound({ clock, audible: false });
    sound.useVoices({ index: screen, fileUrl: file => file });
    const restore = useFerryVoices(sound);
    sound.apply({ ...DEFAULT_SETTINGS, readAloud: true });
    const checked = validateLinesFile(script);
    expect(checked.lines).toHaveLength(script.lines.length);
    expect(Object.keys(takes.lines).sort()).toEqual(script.lines.map(l => l.id).sort());
    const library = createLineLibrary([checked]);
    const speaker = createReadingSpeaker({ library, clock, voice: sound.voice });
    for (const [id, take] of Object.entries(takes.lines)) {
        const file = take.levels.early.clips[0].f as keyof typeof takes.clips;
        const clip = takes.clips[file];
        const speech = speaker.say(id, { level: LINE_LEVEL });
        await flushMicrotasks();
        const plan = speaker.state().plan!;
        expect(plan, id).toMatchObject({ line: id, speaker: take.speaker, timing: 'voice', duration: clip.d });
        const words = plan.screens.flatMap(s => s.tokens);
        expect(words.map(w => w.text), id).toEqual(clip.w.map(w => w[0]));
        expect(words.every(w => w.start !== null && w.end !== null && w.start < w.end), id).toBe(true);
        await clock.stepAsync(clip.d * 500);
        clock.pause('menu');
        await clock.stepAsync(10000);
        expect(speaker.state().playing, id).toBe(true);
        clock.resume('menu');
        await clock.stepAsync(clip.d * 500 + 1);
        await speech;
        expect(speaker.state().playing, id).toBe(false);
    }
    expect(sound.report().misses).toEqual([]);
    restore();
    expect(sound.report().voiceIndex.lines).toBe(Object.keys(screen.lines).length);
});

it('reads the three device prompts only when the parent enables reading', async () => {
    const sound = createSound({ clock: createTestClock(), audible: false });
    sound.useVoices({ index: screen, fileUrl: file => file });
    const restore = useFerryVoices(sound);
    for (const id of ['0.09', '0.10', '0.11']) {
        sound.apply({ ...DEFAULT_SETTINGS, readAloud: false });
        expect(await sound.voice.line(id, LINE_LEVEL, {}), id).toBeNull();
        sound.apply({ ...DEFAULT_SETTINGS, readAloud: true });
        const spoken = await sound.voice.line(id, LINE_LEVEL, {});
        expect(spoken?.words.map(w => w.text).join(' '), id).toBe(script.lines.find(l => l.id === id)?.everyLevel.text);
    }
    expect(sound.report().misses).toEqual([]);
    restore();
});

it('keeps all nine plain name previews optional alongside the story takes', async () => {
    const sound = createSound({ clock: createTestClock(), audible: false });
    sound.useVoices({ index: screen, fileUrl: file => file });
    const restore = useFerryVoices(sound);
    expect(world.player.names).toHaveLength(9);
    for (const name of world.player.names) {
        const preview = () => sound.voice.line('ui.name.' + name.toLowerCase(), LINE_LEVEL, {});
        sound.apply(DEFAULT_SETTINGS);
        expect(await preview()).toBeNull();
        sound.apply({ ...DEFAULT_SETTINGS, readAloud: true });
        expect((await preview())?.words.map(w => w.word)).toEqual([name]);
    }
    restore();
});
