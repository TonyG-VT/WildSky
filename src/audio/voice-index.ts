// The voice index: the file a line plays, each recording's length and its word timings. A game's
// import step writes it from the voice builder's files; the page reads it. Engine-free and page-free.
//
// Made from rh-voice-lookup@1.0.0 (library/rh-voice-lookup/voice-index.ts, Riverheart's
// src/audio/voice-index.ts at b9-10). Changed here:
// - the format's name is Aetherwild's own, "aetherwild/voice-index/1" (pieces.md, code.voice-captions);
// - checkVoiceIndex() lists every problem in an index, because the library's isVoiceIndex accepts an index
//   with no numbers bank (numberClip then throws) and a words list holding null (wordAt then throws). The
//   import step and the page both run it, and the page plays no voice from an index that fails it.
// The lookup itself (pickClip, wordsOf, numberClip) is the library's, unchanged.
import type { WordTiming } from '../../library/rh-voice-lookup/words.ts';

export const VOICE_INDEX_SCHEMA = 'aetherwild/voice-index/1';

/** One word of a recording, packed: text, word, start, end, wordStart, wordEnd, charStart, charEnd. */
export type WordTuple = readonly [string, string, number, number, number, number, number, number];

/** One recording: its length in seconds and its words. */
export interface IndexedClip {
    readonly d: number;
    readonly w: readonly WordTuple[];
}

/** The recordings a line has at one level: one, one per set of slot numbers, or several takes of the same words. */
export interface LevelClips {
    readonly slots?: readonly string[];
    readonly clips: ReadonlyArray<{ readonly v?: Readonly<Record<string, number>>; readonly f: string }>;
}

/** A line's recordings by level: its recordings, or the name of the level whose recordings it plays. */
export type LineLevels = Readonly<Record<string, LevelClips | string>>;

export interface IndexedLine {
    readonly speaker: string;
    readonly levels: LineLevels;
    /** A variant voice for the same line, keyed by `body` (the look the child picked, for the child's own lines). */
    readonly alt?: Readonly<Record<string, { readonly levels: LineLevels }>>;
}

export interface VoiceIndex {
    readonly schema: string;
    readonly lines: Readonly<Record<string, IndexedLine>>;
    /** The number bank: speaker, then the read ("count", "last"), then the number. */
    readonly numbers: Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, string>>>>>>;
    /** Every recording, keyed by its file path relative to the game's voice folder. */
    readonly clips: Readonly<Record<string, IndexedClip>>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function checkLevels(where: string, levels: unknown, clips: Readonly<Record<string, unknown>>, problems: string[]): void {
    if (!isRecord(levels) || Object.keys(levels).length === 0) { problems.push(`${where}: no levels`); return; }
    for (const [level, entry] of Object.entries(levels)) {
        if (typeof entry === 'string') {
            if (!(entry in levels)) problems.push(`${where} at ${level}: borrows from "${entry}", which it doesn't have`);
            continue;
        }
        if (!isRecord(entry) || !Array.isArray(entry['clips'])) { problems.push(`${where} at ${level}: no clips list`); continue; }
        const slots = entry['slots'];
        if (slots !== undefined && (!Array.isArray(slots) || !slots.every((s) => typeof s === 'string'))) problems.push(`${where} at ${level}: slots aren't names`);
        if (entry['clips'].length === 0) problems.push(`${where} at ${level}: no recordings`);
        for (const clip of entry['clips']) {
            if (!isRecord(clip) || typeof clip['f'] !== 'string') { problems.push(`${where} at ${level}: a recording with no file`); continue; }
            if (!(clip['f'] in clips)) problems.push(`${where} at ${level}: ${clip['f']} isn't in the clips list`);
            const v = clip['v'];
            if (v !== undefined && (!isRecord(v) || !Object.values(v).every((n) => typeof n === 'number' && Number.isFinite(n)))) problems.push(`${where} at ${level}: ${clip['f']}'s numbers aren't numbers`);
            if (Array.isArray(slots) && slots.length > 0 && !(isRecord(v) && slots.every((s) => typeof s === 'string' && typeof v[s] === 'number'))) {
                problems.push(`${where} at ${level}: ${clip['f']} doesn't give every slot a number`);
            }
        }
    }
}

/** Every problem in a voice index, in plain words; an empty list means the page can play from it. */
export function checkVoiceIndex(value: unknown): string[] {
    const problems: string[] = [];
    if (!isRecord(value)) return ['the voice index is not an object'];
    if (value['schema'] !== VOICE_INDEX_SCHEMA) problems.push(`its format is ${JSON.stringify(value['schema'])}, not ${VOICE_INDEX_SCHEMA}`);
    const lines = value['lines'], numbers = value['numbers'], clips = value['clips'];
    if (!isRecord(lines)) problems.push('it has no lines');
    if (!isRecord(numbers)) problems.push('it has no numbers bank (an empty one is {})');
    if (!isRecord(clips)) problems.push('it has no clips');
    if (problems.length > 0) return problems;
    const clipList = clips as Record<string, unknown>;
    for (const [file, clip] of Object.entries(clipList)) {
        if (!isRecord(clip) || !isTime(clip['d']) || (clip['d'] as number) <= 0) { problems.push(`${file}: no length`); continue; }
        const w = clip['w'];
        if (!Array.isArray(w)) { problems.push(`${file}: no words list`); continue; }
        w.forEach((t, i) => {
            const ok = Array.isArray(t) && t.length === 8 && typeof t[0] === 'string' && typeof t[1] === 'string' && t.slice(2).every(isTime);
            if (!ok) problems.push(`${file}: word ${i + 1} isn't [text, word, start, end, wordStart, wordEnd, charStart, charEnd]`);
        });
    }
    for (const [id, line] of Object.entries(lines as Record<string, unknown>)) {
        if (!isRecord(line) || typeof line['speaker'] !== 'string' || line['speaker'] === '') { problems.push(`${id}: no speaker`); continue; }
        checkLevels(id, line['levels'], clipList, problems);
        const alt = line['alt'];
        if (alt !== undefined) {
            if (!isRecord(alt)) problems.push(`${id}: its other voices aren't a list by name`);
            else for (const [body, v] of Object.entries(alt)) checkLevels(`${id} (${body})`, isRecord(v) ? v['levels'] : undefined, clipList, problems);
        }
    }
    for (const [speaker, reads] of Object.entries(numbers as Record<string, unknown>)) {
        if (!isRecord(reads)) { problems.push(`numbers for ${speaker}: not a list by read`); continue; }
        for (const [read, bank] of Object.entries(reads)) {
            if (!isRecord(bank)) { problems.push(`numbers for ${speaker} (${read}): not a list by number`); continue; }
            for (const [n, file] of Object.entries(bank)) {
                if (typeof file !== 'string' || !(file in clipList)) problems.push(`numbers for ${speaker} (${read}) ${n}: ${String(file)} isn't in the clips list`);
            }
        }
    }
    return problems;
}

export function isVoiceIndex(value: unknown): value is VoiceIndex {
    return checkVoiceIndex(value).length === 0;
}

/** An empty index: no line has a recording yet, so every line runs silent at an estimated pace. */
export const EMPTY_VOICE_INDEX: VoiceIndex = { schema: VOICE_INDEX_SCHEMA, lines: {}, numbers: {}, clips: {} };

export type Picked = { readonly file: string } | { readonly missing: string };

/** The recording a line plays at a level with these numbers (the library's pickClip, unchanged). */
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
