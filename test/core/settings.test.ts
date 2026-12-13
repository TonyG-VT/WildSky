// The settings kept on this computer: defaults, malformed values, versions, and what counts as sound off.
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SETTINGS_KEY, SETTINGS_VERSION, createSettings, readSettings, settingsOf, soundIsOff, writeSettings, type SettingStore } from '../../src/core/settings.ts';
import { VOLUME_START } from '../../src/core/volume.ts';

function store(start: Record<string, string> = {}): SettingStore & { data: Record<string, string> } {
    const data = { ...start };
    return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
}

describe('the settings', () => {
    it('start with the sound on, every slider at its own level and the captions on at their usual size', () => {
        expect(DEFAULT_SETTINGS).toEqual({ v: SETTINGS_VERSION, sound: true, music: VOLUME_START, voices: VOLUME_START, sounds: VOLUME_START, captions: true, bigCaptions: false, readAloud: false });
        expect(readSettings(null)).toEqual(DEFAULT_SETTINGS);
        expect(readSettings(store())).toEqual(DEFAULT_SETTINGS);
    });

    it('are kept on this computer under Aetherwild\'s own key and read back', () => {
        const s = store();
        expect(writeSettings({ ...DEFAULT_SETTINGS, music: 0.3, voices: 1, captions: false, bigCaptions: true }, s)).toBe(true);
        expect(Object.keys(s.data)).toEqual([SETTINGS_KEY]);
        expect(SETTINGS_KEY).toBe('aetherwild.settings');
        expect(readSettings(s)).toEqual({ ...DEFAULT_SETTINGS, music: 0.3, voices: 1, captions: false, bigCaptions: true });
    });

    it('put each malformed or missing value back to its default', () => {
        expect(settingsOf({ v: 1, sound: 'no', music: 7, voices: -1, sounds: 0.456, captions: null })).toEqual({ ...DEFAULT_SETTINGS, sounds: 0.46 });
        expect(readSettings(store({ [SETTINGS_KEY]: '{not json' }))).toEqual(DEFAULT_SETTINGS);
        expect(settingsOf({ v: SETTINGS_VERSION + 1, music: 0 })).toEqual(DEFAULT_SETTINGS);
    });

    it('last this visit when the storage refuses them', () => {
        const broken: SettingStore = { getItem: () => { throw new Error('locked'); }, setItem: () => { throw new Error('full'); } };
        expect(readSettings(broken)).toEqual(DEFAULT_SETTINGS);
        expect(writeSettings(DEFAULT_SETTINGS, broken)).toBe(false);
        const handle = createSettings(broken);
        expect(handle.set({ music: 0.2 }).music).toBe(0.2);
        expect(handle.current().music).toBe(0.2);
    });

    it('change at once, tell their listeners, and are kept only when the move is done', () => {
        const s = store();
        const handle = createSettings(s);
        const heard: number[] = [];
        handle.onChange((now) => heard.push(now.voices));
        handle.set({ voices: 0.5 }, false);
        expect(s.data[SETTINGS_KEY]).toBeUndefined();
        handle.set({ voices: 0.6 });
        expect(JSON.parse(s.data[SETTINGS_KEY]!).voices).toBe(0.6);
        expect(heard).toEqual([0.5, 0.6]);
    });

    it('call it sound off when the Sound switch is off, the voices are at zero, or the sound could not start', () => {
        expect(soundIsOff(DEFAULT_SETTINGS, true)).toBe(false);
        expect(soundIsOff(DEFAULT_SETTINGS, false)).toBe(true);
        expect(soundIsOff({ ...DEFAULT_SETTINGS, sound: false }, true)).toBe(true);
        expect(soundIsOff({ ...DEFAULT_SETTINGS, voices: 0 }, true)).toBe(true);
        expect(soundIsOff({ ...DEFAULT_SETTINGS, music: 0, sounds: 0 }, true)).toBe(false);
    });

    describe('reading aloud (the sound plan, BUILD-LIST 1.5)', () => {
        it('is off by default: the owner, "it shouldn\'t be set as the default to play"', () => {
            expect(DEFAULT_SETTINGS.readAloud).toBe(false);
            expect(SETTINGS_VERSION).toBe(2);
        });

        it('reads a stored version 1 as version 2 with reading aloud off, keeping everything else', () => {
            const old = { v: 1, sound: false, music: 0.3, voices: 0.5, sounds: 0.2, captions: false, bigCaptions: true };
            expect(settingsOf(old)).toEqual({ ...old, v: 2, readAloud: false });
            expect(readSettings(store({ [SETTINGS_KEY]: JSON.stringify(old) })).readAloud).toBe(false);
        });

        it('keeps the switch through a reload, and through starting over (settings are not the save)', () => {
            const kept = store();
            createSettings(kept).set({ readAloud: true });
            expect(createSettings(kept).current().readAloud).toBe(true);
            expect(readSettings(kept).readAloud).toBe(true);
            createSettings(kept).set({ readAloud: false });
            expect(readSettings(kept).readAloud).toBe(false);
        });
    });
});
