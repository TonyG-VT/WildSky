// A voice builder writes the timings for a recording in a companion <clip>.words.json file.
// A caption uses the game clock to light each word as it is spoken.
// These helpers can run without a game engine.

/** The words file's format name. A clip made by another format is rebuilt, not guessed at. */
export const WORDS_SCHEMA = 'voice-builder/words/2';

/** One word of a clip. Times are seconds from the start of the clip. */
export interface WordTiming {
    /** The token as written, punctuation included ("aboard!"). */
    readonly text: string;
    /** The token without its punctuation ("aboard"); empty for punctuation alone. */
    readonly word: string;
    /** The whole token, with any pause that falls on its punctuation. */
    readonly start: number;
    readonly end: number;
    /** The letters only: light the word between these. */
    readonly wordStart: number;
    readonly wordEnd: number;
    readonly charStart: number;
    readonly charEnd: number;
}

/** The parts of a words file the game reads. */
export interface WordsFile {
    readonly schema: string;
    readonly text: string;
    readonly durationSeconds: number;
    readonly words: readonly WordTiming[];
}

export function isWordsFile(value: unknown): value is WordsFile {
    const v = value as Partial<WordsFile> | null;
    return typeof v === 'object' && v !== null && v.schema === WORDS_SCHEMA && typeof v.durationSeconds === 'number' && Array.isArray(v.words);
}

/**
 * Which word is being spoken at a moment in the clip: its index, or -1 in a pause, before the
 * first word or after the last. `leadSeconds` lights each word a little early.
 */
export function wordAt(words: readonly WordTiming[], seconds: number, leadSeconds = 0): number {
    const t = seconds + leadSeconds;
    for (let i = 0; i < words.length; i++) {
        const w = words[i]!;
        if (w.word !== '' && t >= w.wordStart && t < w.wordEnd) return i;
    }
    return -1;
}

/** How many words have started by a moment in the clip: the words a caption has lit so far. */
export function wordsStarted(words: readonly WordTiming[], seconds: number, leadSeconds = 0): number {
    const t = seconds + leadSeconds;
    let n = 0;
    for (const w of words) if (w.word !== '' && t >= w.wordStart) n++;
    return n;
}
