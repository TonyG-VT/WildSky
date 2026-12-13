// The settings kept on this computer, apart from the player's save: the menu's Sound switch, the three
// volume sliders, the captions (on or off, and bigger) and reading aloud (on or off). They stay through "start over as a new
// player" and the next visit, as Riverheart's music volume did (src/audio/music.ts, build/b9-10).
// Engine-free and page-free: it is handed a store shaped like the page's localStorage.
//
// Versioned like the save: SETTINGS_VERSION with a migration from each version to the next.
import { isRecord } from './json.ts';
import { VOLUME_START, volumePlace } from './volume.ts';

export const SETTINGS_VERSION = 2;
/** Where the settings are kept on this computer (localStorage). */
export const SETTINGS_KEY = 'aetherwild.settings';

export interface Settings {
    readonly v: number;
    /** The menu's Sound switch: false silences everything. */
    readonly sound: boolean;
    /** Slider places from 0 to 1 (src/core/volume.ts). */
    readonly music: number;
    readonly voices: number;
    readonly sounds: number;
    /** The caption card shows. */
    readonly captions: boolean;
    /** The caption card's words are bigger. */
    readonly bigCaptions: boolean;
    /**
     * Reading aloud: the plain voice (voice A) says each word the game shows a child, a button's word on its first
     * tap. Off until a parent turns it on: the owner, 13 December 2026, 3:31 AM, "Voice 1, but it shouldn't be set
     * as the default to play. If the parents want to turn it on, they can."
     */
    readonly readAloud: boolean;
}

export const DEFAULT_SETTINGS: Settings = Object.freeze({
    v: SETTINGS_VERSION, sound: true, music: VOLUME_START, voices: VOLUME_START, sounds: VOLUME_START, captions: true, bigCaptions: false,
    readAloud: false
});

/** The part of the page's localStorage the settings need. */
export interface SettingStore {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

type Raw = Record<string, unknown>;
/** SETTINGS_MIGRATIONS[n] turns version n settings into version n + 1. Version 1 is the first. */
export const SETTINGS_MIGRATIONS: Readonly<Record<number, (old: Raw) => Raw>> = {
    // version 2 adds reading aloud, off
    1: (old) => ({ ...old, readAloud: false })
};

const place = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? volumePlace(v) : fallback);
const flag = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

/** Settings from whatever was stored: each malformed or missing field falls back to its default. */
export function settingsOf(raw: unknown): Settings {
    if (!isRecord(raw)) return DEFAULT_SETTINGS;
    let data: Raw = raw;
    const v = raw['v'];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > SETTINGS_VERSION) return DEFAULT_SETTINGS;
    for (let at = v; at < SETTINGS_VERSION; at++) {
        const step = SETTINGS_MIGRATIONS[at];
        if (!step) return DEFAULT_SETTINGS;
        data = { ...step(data), v: at + 1 };
    }
    const d = DEFAULT_SETTINGS;
    return {
        v: SETTINGS_VERSION,
        sound: flag(data['sound'], d.sound),
        music: place(data['music'], d.music),
        voices: place(data['voices'], d.voices),
        sounds: place(data['sounds'], d.sounds),
        captions: flag(data['captions'], d.captions),
        bigCaptions: flag(data['bigCaptions'], d.bigCaptions),
        readAloud: flag(data['readAloud'], d.readAloud)
    };
}

/** The settings as last left on this computer, or the defaults. */
export function readSettings(store: SettingStore | null): Settings {
    try {
        const text = store?.getItem(SETTINGS_KEY);
        if (text === null || text === undefined || text.trim() === '') return DEFAULT_SETTINGS;
        return settingsOf(JSON.parse(text));
    } catch {
        return DEFAULT_SETTINGS;
    }
}

/** Keeps the settings on this computer. Where they can't be kept (storage full or locked), they last this visit. */
export function writeSettings(settings: Settings, store: SettingStore | null): boolean {
    try {
        if (!store) return false;
        store.setItem(SETTINGS_KEY, JSON.stringify(settingsOf(settings)));
        return true;
    } catch {
        return false;
    }
}

/**
 * "Sound off" for play: the game then plays its sound-off version (Tassel mimes, the perches glow, the
 * picture asks for the sound). The direction (section 6): "sound off" means the game's own sound is off
 * or at zero in the menu, or the sound couldn't start. With three volumes, this reads "at zero" as the
 * voices at zero, since the voices carry every instruction (a choice listed for the lead).
 */
export function soundIsOff(settings: Settings, running: boolean): boolean {
    return !running || !settings.sound || settings.voices <= 0;
}

/** The settings while the game runs: what they are, changing them (kept at once), and who hears of a change. */
export interface SettingsHandle {
    current(): Settings;
    /** Changes some settings; `keep` false shows the change without keeping it yet (a knob still being dragged). */
    set(change: Partial<Omit<Settings, 'v'>>, keep?: boolean): Settings;
    onChange(listener: (settings: Settings) => void): () => void;
}

export function createSettings(store: SettingStore | null): SettingsHandle {
    let now = readSettings(store);
    const listeners = new Set<(settings: Settings) => void>();
    return {
        current: () => now,
        set(change, keep = true) {
            now = settingsOf({ ...now, ...change, v: SETTINGS_VERSION });
            if (keep) writeSettings(now, store);
            for (const l of [...listeners]) l(now);
            return now;
        },
        onChange(listener) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        }
    };
}
