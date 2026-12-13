// The sound director over the library's mixer, with a stand-in mixer that records what it is asked: the
// three volumes by kind (and a change reaching what already plays), the Sound switch, what counts as sound
// off, the voice for the captions, a sound on the game clock, a button saying its own word, and a bot's
// silent run.
import { describe, expect, it } from 'vitest';
import { createTestClock, flushMicrotasks } from '../../library/rh-game-clock/index.ts';
import { createLineLibrary } from '../../library/rh-captions/library.ts';
import { createReadingSpeaker } from '../../src/captions/speaker.ts';
import type { Mixer, MixerReport, PlayOptions, Playing } from '../../src/audio/mixer.ts';
import { createSound } from '../../src/audio/sound.ts';
import { VOICE_INDEX_SCHEMA, type VoiceIndex } from '../../src/audio/voice-index.ts';
import { DEFAULT_SETTINGS } from '../../src/core/settings.ts';
import { volumeGain } from '../../src/core/volume.ts';

interface Played { options: PlayOptions; gains: number[]; stopped: boolean; url: string; end(): void }

function fakeMixer(): Mixer & { played: Played[]; muted: boolean; music: number; speakingNow: number; woke: number } {
    const played: Played[] = [];
    let running = false;
    const m = {
        played, muted: false, music: 1, speakingNow: 0, woke: 0,
        running: () => running,
        audioTime: () => 0,
        wake() { m.woke++; running = true; },
        onRunning() { /* not needed */ },
        suspend() { running = false; },
        taps: () => null,
        load: async (url: string) => (url.includes('missing') ? null : ({ duration: 2, url } as unknown as AudioBuffer)),
        prefetch: async () => true,
        has: () => true,
        play(buffer: AudioBuffer, options: PlayOptions): Playing | null {
            if (!running) return null;
            let ended = false;
            const p: Played = {
                options, gains: [options.gain ?? 1], stopped: false, url: (buffer as unknown as { url: string }).url,
                // the recording reaches its end by itself (the browser's "ended")
                end() { if (ended) return; ended = true; options.onEnded?.(); }
            };
            played.push(p);
            return {
                stop() { p.stopped = true; },
                setGain(g: number) { if (!ended) p.gains.push(g); else p.gains.push(Number.NaN); },
                setPan() { /* not needed */ }
            };
        },
        speaking(on: boolean) { m.speakingNow += on ? 1 : -1; },
        setIndoors() { /* not needed */ },
        setMuted(v: boolean) { m.muted = v; },
        setMusicVolume(g: number) { m.music = g; },
        report: (): MixerReport => ({ running, inMemory: { files: 0, bytes: 0 }, started: [], level: 0, muted: m.muted, indoors: false, music: m.music })
    };
    return m;
}

const index: VoiceIndex = {
    schema: VOICE_INDEX_SCHEMA,
    lines: {
        'roost.hello': { speaker: 'rafi', levels: { early: { clips: [{ f: 'hello.ogg' }] } } },
        'ui.quit.01': { speaker: 'voice', levels: { early: { clips: [{ f: 'quit.ogg' }] } } },
        'card.next-day': { speaker: 'voice', levels: { early: { clips: [{ f: 'next-day.ogg' }] } } }
    },
    numbers: {},
    clips: { 'hello.ogg': { d: 1.5, w: [['Hello!', 'Hello', 0.1, 0.7, 0.1, 0.7, 0, 6]] }, 'quit.ogg': { d: 0.6, w: [] }, 'next-day.ogg': { d: 1, w: [] } }
};

const looks: VoiceIndex = {
    schema: VOICE_INDEX_SCHEMA,
    lines: {
        'roost.count': {
            speaker: 'skywright',
            levels: { early: { clips: [{ f: 'count-default.ogg' }] } },
            alt: { 'look-2': { levels: { early: { clips: [{ f: 'count-look-2.ogg' }] } } }, 'look-3': { levels: { early: { clips: [{ f: 'count-look-3.ogg' }] } } } }
        }
    },
    numbers: {},
    clips: { 'count-default.ogg': { d: 1, w: [] }, 'count-look-2.ogg': { d: 1, w: [] }, 'count-look-3.ogg': { d: 1, w: [] } }
};

describe('the sound director', () => {
    it('stops the mixer when a voice-start listener clears the caption', async () => {
        const mixer = fakeMixer();
        const clock = createTestClock();
        const sound = createSound({ clock, mixer });
        sound.useVoices({ index, fileUrl: (f) => f });
        sound.wake();
        const library = createLineLibrary([{ lines: [
            { id: 'roost.hello', speaker: 'rafi', intent: 'talk', everyLevel: { text: 'Hello!' } }
        ] }]);
        const speaker = createReadingSpeaker({ clock, library, voice: sound.voice });
        sound.onVoice((event) => { if (event.at !== null) speaker.clear(); });
        const line = speaker.say('roost.hello', { level: 'early' });
        await flushMicrotasks();
        clock.advance(1);
        await line;
        expect(speaker.state().playing).toBe(false);
        expect(mixer.played.filter((play) => !play.stopped)).toEqual([]);
        expect(mixer.speakingNow).toBe(0);
    });

    it('puts each kind of sound under its own volume, and a change reaches what already plays', async () => {
        const mixer = fakeMixer();
        const sound = createSound({ clock: createTestClock(), mixer, speak: null });
        sound.wake();
        sound.apply({ ...DEFAULT_SETTINGS, voices: 0.5, sounds: 1 });
        const v = await sound.play('v.ogg', 'voice', { gain: 0.5 });
        const s = await sound.play('s.ogg', 'sound');
        await sound.play('m.ogg', 'music', { loop: true });
        expect(mixer.played.map((p) => p.options.bus)).toEqual(['voice', 'effects', 'beds']);
        expect(mixer.played[0]!.gains[0]).toBeCloseTo(0.5 * volumeGain(0.5), 9);
        expect(mixer.played[1]!.gains[0]).toBeCloseTo(volumeGain(1), 9);
        expect(mixer.played[2]!.options.music).toBe(true);
        expect(mixer.played[2]!.gains[0]).toBe(1);
        sound.apply({ ...DEFAULT_SETTINGS, voices: 0, sounds: 0.2, music: 0.3 });
        expect(mixer.played[0]!.gains.at(-1)).toBe(0);
        expect(mixer.played[1]!.gains.at(-1)).toBeCloseTo(volumeGain(0.2), 9);
        expect(mixer.music).toBeCloseTo(volumeGain(0.3), 9);
        v?.stop();
        s?.setGain(0.5);
        expect(mixer.played[1]!.gains.at(-1)).toBeCloseTo(0.5 * volumeGain(0.2), 9);
    });

    it('mutes the whole mix with the Sound switch, and says when play should use its sound-off version', () => {
        const mixer = fakeMixer();
        const sound = createSound({ clock: createTestClock(), mixer, speak: null });
        expect(sound.off()).toBe(true);           // not started yet
        sound.wake();
        expect(sound.off()).toBe(false);
        sound.apply({ ...DEFAULT_SETTINGS, sound: false });
        expect(mixer.muted).toBe(true);
        expect(sound.off()).toBe(true);
        sound.apply({ ...DEFAULT_SETTINGS, voices: 0 });
        expect(mixer.muted).toBe(false);
        expect(sound.off()).toBe(true);
        expect(sound.report().off).toBe(true);
    });

    it('gives the captions a line\'s recording and word timings, plays it on the voice bus, and lowers the rest while it speaks', async () => {
        const mixer = fakeMixer();
        const sound = createSound({ clock: createTestClock(), mixer, speak: null });
        expect(sound.useVoices({ index, fileUrl: (f) => `/voice/${f}` })).toEqual([]);
        sound.wake();
        const heard: Array<number | null> = [];
        sound.onVoice((e) => heard.push(e.at));
        const voice = await sound.voice.line('roost.hello', 'early', {});
        expect(voice?.duration).toBe(1.5);
        expect(voice?.words[0]?.word).toBe('Hello');
        voice!.play(250, 1);
        expect(mixer.played[0]!.options).toMatchObject({ bus: 'voice', offset: 0.25, rate: 1, what: 'roost.hello' });
        expect(mixer.speakingNow).toBe(1);
        voice!.stop();
        expect(mixer.speakingNow).toBe(0);
        expect(heard).toEqual([250, null]);
        // a clock speed a voice can't be heard at is silent, but still timed
        voice!.play(0, 8);
        expect(mixer.played).toHaveLength(1);
        expect(await sound.voice.line('roost.nope', 'early', {})).toBeNull();
        expect(sound.report().misses).toEqual(['roost.nope: no voice recorded']);
    });

    it('refuses a voice index with problems and keeps playing silent', () => {
        const problems: string[] = [];
        const sound = createSound({ clock: createTestClock(), mixer: fakeMixer(), speak: null, onError: (m) => problems.push(m) });
        expect(sound.useVoices({ index: { schema: VOICE_INDEX_SCHEMA, lines: {}, clips: {} }, fileUrl: () => undefined })).toEqual(['it has no numbers bank (an empty one is {})']);
        expect(problems.join()).toMatch(/can't be used/);
        expect(sound.report().voiceIndex).toEqual({ lines: 0, problems: ['it has no numbers bank (an empty one is {})'] });
    });

    it('plays a sound on the game clock: a pause silences it and a resume plays it on from where it was', async () => {
        const clock = createTestClock();
        const mixer = fakeMixer();
        const sound = createSound({ clock, mixer, speak: null });
        sound.wake();
        const clip = await sound.clip('bed.ogg', 'music', { loop: true });
        expect(clip).not.toBeNull();
        clock.advance(500);
        expect(mixer.played).toHaveLength(1);
        clock.pause('menu');
        clock.advance(100);
        expect(mixer.played[0]!.stopped).toBe(true);
        clock.resume('menu');
        clock.advance(100);
        expect(mixer.played).toHaveLength(2);
        expect(mixer.played[1]!.options.offset).toBeCloseTo(0.5, 2);
    });

    it('says a button\'s word only while reading aloud is on: its recording, else the device\'s own speech (logged), and nothing when the sound is off', () => {
        const mixer = fakeMixer();
        const spoken: Array<[string, number]> = [];
        const sound = createSound({ clock: createTestClock(), mixer, speak: (t, v) => { spoken.push([t, v]); return true; } });
        sound.useVoices({ index, fileUrl: (f) => `/voice/${f}` });
        sound.wake();
        // the default: reading aloud off says nothing, records nothing and never uses the device's voice
        sound.sayWord('ui.quit.01', 'Stop for now');
        sound.sayWord(null, 'Music');
        expect(sound.report().said).toEqual([]);
        expect(sound.report().readAloud).toBe(false);
        sound.apply({ ...DEFAULT_SETTINGS, readAloud: true });
        sound.sayWord('ui.quit.01', 'Stop for now');
        sound.sayWord('ui.music.01', 'Music');
        sound.apply({ ...DEFAULT_SETTINGS, readAloud: true, sound: false });
        sound.sayWord('ui.voices.01', 'Voices');
        expect(sound.report().said).toEqual([{ id: 'ui.quit.01', how: 'recording' }, { id: 'ui.music.01', how: 'device' }, { id: 'ui.voices.01', how: 'silent' }]);
        expect(spoken).toEqual([['Music', 1]]);
        expect(sound.report().misses.join()).toMatch(/read aloud: ui\.music\.01/);
    });

    it('keeps the plain voice\'s lines (a time card) silent until reading aloud is on', async () => {
        const mixer = fakeMixer();
        const sound = createSound({ clock: createTestClock(), mixer, speak: null });
        sound.useVoices({ index, fileUrl: (f) => `/voice/${f}` });
        sound.wake();
        expect(await sound.voice.line('card.next-day', 'early', {})).toBeNull();
        expect(sound.report().misses).toEqual([]);
        expect(await sound.voice.line('roost.hello', 'early', {})).not.toBeNull();
        sound.apply({ ...DEFAULT_SETTINGS, readAloud: true });
        expect(await sound.voice.line('card.next-day', 'early', {})).not.toBeNull();
    });

    it('makes the screen tap through the cue table', () => {
        const sound = createSound({ clock: createTestClock(), mixer: fakeMixer(), speak: null });
        const asked: string[] = [];
        sound.tap();
        sound.useCues((command) => asked.push(command));
        sound.tap();
        expect(asked).toEqual(['screen-tap']);
    });

    it('plays the recording made for the look the child picked (the outside review, 2026-12-06)', async () => {
        for (const [look, file] of [['look-2', 'count-look-2.ogg'], ['look-3', 'count-look-3.ogg'], ['look-1', 'count-default.ogg'], [null, 'count-default.ogg']] as const) {
            const mixer = fakeMixer();
            const sound = createSound({ clock: createTestClock(), mixer, speak: null, look: () => look });
            expect(sound.useVoices({ index: looks, fileUrl: (f) => `/voice/${f}` })).toEqual([]);
            sound.wake();
            const heard: string[] = [];
            sound.onVoice((e) => { if (e.at !== null) heard.push(e.file); });
            const voice = await sound.voice.line('roost.count', 'early', {});
            voice!.play(0, 1);
            expect(heard, String(look)).toEqual([file]);
            expect(mixer.played.map((p) => p.url), String(look)).toEqual([`/voice/${file}`]);
        }
    });

    it('keeps a looping sound going until it is stopped, and picks it up at the right place in the recording', async () => {
        const clock = createTestClock();
        const mixer = fakeMixer();
        const sound = createSound({ clock, mixer, speak: null });
        sound.wake();
        const clip = await sound.clip('bed.ogg', 'music', { loop: true });   // a two-second recording
        clock.advance(2500);
        expect(mixer.played).toHaveLength(1);
        expect(mixer.played[0]!.stopped).toBe(false);
        clock.advance(10_000);
        expect(mixer.played[0]!.stopped).toBe(false);
        clock.pause('menu');
        clock.advance(100);
        expect(mixer.played[0]!.stopped).toBe(true);
        clock.resume('menu');
        clock.advance(1);
        expect(mixer.played).toHaveLength(2);
        expect(mixer.played[1]!.options.offset).toBeCloseTo((12_500 % 2000) / 1000, 2);   // 12.5 s into a 2 s loop: 0.5 s in
        expect(mixer.played[1]!.options.loop).toBe(true);
        clip!.cancel();
        expect(mixer.played[1]!.stopped).toBe(true);
    });

    it('lets go of a sound once it ends by itself: a later volume change reaches only what still plays', async () => {
        const mixer = fakeMixer();
        const sound = createSound({ clock: createTestClock(), mixer, speak: null });
        sound.wake();
        await sound.play('chime.ogg', 'sound');
        await sound.play('word.ogg', 'voice');
        const still = await sound.play('wind.ogg', 'sound');
        mixer.played[0]!.end();
        mixer.played[1]!.end();
        sound.apply({ ...DEFAULT_SETTINGS, sounds: 0.4, voices: 0.4 });
        expect(mixer.played[0]!.gains).toHaveLength(1);
        expect(mixer.played[1]!.gains).toHaveLength(1);
        expect(mixer.played[2]!.gains.at(-1)).toBeCloseTo(volumeGain(0.4), 9);
        expect(sound.report().live).toBe(1);
        still?.stop();
        expect(sound.report().live).toBe(0);
    });

    it('plays nothing in a bot\'s run, but still gives the captions their timings', async () => {
        const mixer = fakeMixer();
        const sound = createSound({ clock: createTestClock(), mixer, speak: null, audible: false });
        sound.useVoices({ index, fileUrl: (f) => `/voice/${f}` });
        sound.wake();
        expect(mixer.woke).toBe(0);
        const voice = await sound.voice.line('roost.hello', 'early', {});
        expect(voice?.duration).toBe(1.5);
        voice!.play(0, 1);
        expect(await sound.play('s.ogg', 'sound')).toBeNull();
        expect(mixer.played).toHaveLength(0);
    });
});
