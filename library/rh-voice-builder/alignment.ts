/**
 * Word timings from ElevenLabs' character alignment.
 *
 * The /with-timestamps endpoint returns, for every character of the text, when it starts
 * and ends in the audio. A word is a run of characters between whitespace. Audio tags in
 * square brackets, such as [excited], are performance directions, not spoken words, so
 * they are left out. Every other token is kept in order, punctuation included, so a
 * caption that splits the same text on whitespace lines up one-to-one.
 *
 * Each word has two spans. start and end cover the whole token, punctuation included.
 * wordStart and wordEnd cover only its letters: ElevenLabs gives a pause to the punctuation
 * before it (in a real clip, the "!" of "aboard! Send" lasted 0.32 s, most of it silence), so
 * end takes the pause in and wordEnd stops where the word does.
 */
import { isPlainObject } from './manifest.ts';

export const WORDS_SCHEMA = 'voice-builder/words/2';

export interface CharAlignment {
  readonly characters: readonly string[];
  readonly character_start_times_seconds: readonly number[];
  readonly character_end_times_seconds: readonly number[];
}

export interface WordTiming {
  /** The token as written, punctuation included ("aboard!"). */
  readonly text: string;
  /** The token without leading or trailing punctuation ("aboard"); empty for a token of punctuation only, such as "—". */
  readonly word: string;
  /** When the token starts and ends, punctuation included, in seconds from the start of the clip. */
  readonly start: number;
  readonly end: number;
  /**
   * When the letters of `word` start and end: the token without its leading and trailing
   * punctuation, and so without a pause that falls on that punctuation. Always
   * start <= wordStart <= wordEnd <= end; for a punctuation-only token they equal start and end.
   */
  readonly wordStart: number;
  readonly wordEnd: number;
  /** Index of the token's first character in the alignment, and one past its last. */
  readonly charStart: number;
  readonly charEnd: number;
}

/** Checks the shape of an alignment from the API and returns it typed. */
export function validateAlignment(value: unknown, name = 'alignment'): CharAlignment {
  if (!isPlainObject(value)) throw new Error(`${name} must be an object`);
  const chars = value.characters;
  const starts = value.character_start_times_seconds;
  const ends = value.character_end_times_seconds;
  if (!Array.isArray(chars) || !chars.every((c) => typeof c === 'string')) {
    throw new Error(`${name}.characters must be an array of strings`);
  }
  for (const [key, list] of [
    ['character_start_times_seconds', starts],
    ['character_end_times_seconds', ends],
  ] as const) {
    if (!Array.isArray(list) || !list.every((t) => typeof t === 'number' && Number.isFinite(t))) {
      throw new Error(`${name}.${key} must be an array of numbers`);
    }
    if (list.length !== chars.length) {
      throw new Error(`${name}.${key} has ${list.length} entries for ${chars.length} characters`);
    }
  }
  return {
    characters: chars as string[],
    character_start_times_seconds: starts as number[],
    character_end_times_seconds: ends as number[],
  };
}

const LEADING_PUNCTUATION = /^\p{P}+/u;
const TRAILING_PUNCTUATION = /\p{P}+$/u;

/** Strips leading and trailing punctuation. Symbols such as + = $ and ☐ are kept: they are spoken. */
export function coreWord(token: string): string {
  return token.replace(LEADING_PUNCTUATION, '').replace(TRAILING_PUNCTUATION, '');
}

function isSpace(char: string): boolean {
  return char.length > 0 && char.trim() === '';
}

export function roundMs(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

function isPunctuation(char: string): boolean {
  return /^\p{P}+$/u.test(char);
}

function clampTime(seconds: number, duration: number | undefined): number {
  let t = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  if (duration !== undefined) t = Math.min(t, duration);
  return t;
}

export interface WordOptions {
  /** The clip's length in seconds; times are clamped to it. */
  readonly duration?: number;
}

export function alignmentToWords(alignment: CharAlignment, options: WordOptions = {}): WordTiming[] {
  const chars = alignment.characters;
  const starts = alignment.character_start_times_seconds;
  const ends = alignment.character_end_times_seconds;
  if (starts.length !== chars.length || ends.length !== chars.length) {
    throw new Error(`alignment arrays differ in length (${chars.length} characters, ${starts.length} starts, ${ends.length} ends)`);
  }

  // A "[" opens a tag only when a "]" follows somewhere later; a lone "[" is an ordinary character.
  const closeAfter: number[] = new Array<number>(chars.length).fill(-1);
  let nextClose = -1;
  for (let i = chars.length - 1; i >= 0; i--) {
    if ((chars[i] ?? '').includes(']')) nextClose = i;
    closeAfter[i] = nextClose;
  }

  const words: WordTiming[] = [];
  let tokenStart = -1;
  const flush = (endExclusive: number): void => {
    if (tokenStart < 0) return;
    const text = chars.slice(tokenStart, endExclusive).join('');
    const start = roundMs(clampTime(starts[tokenStart] ?? 0, options.duration));
    const end = roundMs(Math.max(start, clampTime(ends[endExclusive - 1] ?? 0, options.duration)));
    // The letters: the token less its leading and trailing punctuation.
    let first = tokenStart;
    let last = endExclusive;
    while (first < last && isPunctuation(chars[first] ?? '')) first++;
    while (last > first && isPunctuation(chars[last - 1] ?? '')) last--;
    let wordStart = start;
    let wordEnd = end;
    if (first < last) {
      // Kept inside the token's span even if the API's times ever run backwards.
      wordStart = Math.min(end, Math.max(start, roundMs(clampTime(starts[first] ?? 0, options.duration))));
      wordEnd = Math.min(end, Math.max(wordStart, roundMs(clampTime(ends[last - 1] ?? 0, options.duration))));
    }
    words.push({ text, word: coreWord(text), start, end, wordStart, wordEnd, charStart: tokenStart, charEnd: endExclusive });
    tokenStart = -1;
  };

  for (let i = 0; i < chars.length; i++) {
    const char = chars[i] ?? '';
    if (char === '') continue;
    if (char === '[' && (closeAfter[i] ?? -1) > i) {
      flush(i);
      i = closeAfter[i] ?? i;
      continue;
    }
    if (isSpace(char)) {
      flush(i);
      continue;
    }
    if (tokenStart < 0) tokenStart = i;
  }
  flush(chars.length);
  return words;
}

/** The text the voice actually read, from the normalized alignment ("7" becomes "seven"). */
export function spokenText(alignment: CharAlignment | null): string | null {
  return alignment === null ? null : alignment.characters.join('');
}
