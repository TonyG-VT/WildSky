// The voice index lists the file a line plays at each reading level, each recording's length and
// its word timings. A game can write the index from its recording manifest.
// The reader runs without a page or a game engine.
//
// A line whose words carry numbers has one whole recording for each set of numbers (the voice never
// stitches a sentence from single numbers). The recording is found by matching the level's slots
// against the numbers supplied for the line.
import type { WordTiming } from './words.ts';

export const VOICE_INDEX_SCHEMA = 'riverheart/voice-index/1';

/** One word of a recording, packed: text, word, start, end, wordStart, wordEnd, charStart, charEnd. */
export type WordTuple = readonly [string, string, number, number, number, number, number, number];

/** One recording: its length in seconds and its words. */
export interface IndexedClip {
    readonly d: number;
    readonly w: readonly WordTuple[];
}

/**
 * The recordings a line has at one level: one, or one for each set of slot numbers. A line with no slots
 * and several recordings has takes of the same words. The caller supplies a take number to play
 * a different recording each time the line repeats.
 */
export interface LevelClips {
    readonly slots?: readonly string[];
    readonly clips: ReadonlyArray<{ readonly v?: Readonly<Record<string, number>>; readonly f: string }>;
}

/** A line's recordings by reading level: its recordings, or the name of the level whose recordings it plays. */
export type LineLevels = Readonly<Record<string, LevelClips | string>>;

/** One line in the index. */
export interface IndexedLine {
    readonly speaker: string;
    readonly levels: LineLevels;
    /**
     * A variant voice for the same line, keyed by `body` (for example, the player's chosen character).
     * Pass that key to pickClip to use the variant's levels.
     */
    readonly alt?: Readonly<Record<string, { readonly levels: LineLevels }>>;
}

export interface VoiceIndex {
    readonly schema: string;
    /** By line id. */
    readonly lines: Readonly<Record<string, IndexedLine>>;
    /** The number bank: speaker, then the read ("count" in the middle of a count, "last" for its last number), then the number. */
    readonly numbers: Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, string>>>>>>;
    /** Every recording, keyed by its file path relative to the game's voice assets. */
    readonly clips: Readonly<Record<string, IndexedClip>>;
}

export function isVoiceIndex(value: unknown): value is VoiceIndex {
    const v = value as Partial<VoiceIndex> | null;
    return typeof v === 'object' && v !== null && v.schema === VOICE_INDEX_SCHEMA
        && typeof v.lines === 'object' && v.lines !== null && typeof v.clips === 'object' && v.clips !== null;
}

export type Picked = { readonly file: string } | { readonly missing: string };

/**
 * The recording a line plays at a level with these numbers: its file, or why there is none. `take` picks
 * among a line's takes of the same words (0 is the first; it wraps around), and means nothing for a line
 * with numbers. `body` selects the variant voice in the line's `alt` map.
 * A line without that variant uses its usual recordings.
 */
export function pickClip(index: VoiceIndex, lineId: string, level: string, values: Readonly<Record<string, number>>, take = 0, body?: string | null): Picked {
    const line = index.lines[lineId];
    if (!line) return { missing: `${lineId}: no voice recorded` };
    const levels: LineLevels = (body ? line.alt?.[body]?.levels : undefined) ?? line.levels;
    let entry: LevelClips | string | undefined = levels[level];
    for (let hop = 0; typeof entry === 'string' && hop < 4; hop++) entry = levels[entry];
    if (entry === undefined || typeof entry === 'string') return { missing: `${lineId}: no voice at ${level}` };
    const slots = entry.slots ?? [];
    if (slots.length === 0) {
        const n = entry.clips.length;
        const only = n > 0 ? entry.clips[((Math.floor(take) % n) + n) % n] : undefined;
        return only ? { file: only.f } : { missing: `${lineId}: no voice at ${level}` };
    }
    const found = entry.clips.find((clip) => slots.every((slot) => clip.v?.[slot] === values[slot]));
    if (found) return { file: found.f };
    const asked = slots.map((slot) => `${slot} ${values[slot] ?? 'not given'}`).join(', ');
    return { missing: `${lineId} at ${level}: no recording for ${asked}` };
}

/** A recording's words, as the caption planner reads them. */
export function wordsOf(clip: IndexedClip): WordTiming[] {
    return clip.w.map(([text, word, start, end, wordStart, wordEnd, charStart, charEnd]) => ({ text, word, start, end, wordStart, wordEnd, charStart, charEnd }));
}

/** A speaker's recording of one number from the number bank, or null when the bank has none. */
export function numberClip(index: VoiceIndex, speaker: string, n: number, read: 'count' | 'last' = 'count'): string | null {
    const bank = index.numbers[speaker];
    return bank?.[read]?.[String(n)] ?? bank?.['count']?.[String(n)] ?? null;
}
