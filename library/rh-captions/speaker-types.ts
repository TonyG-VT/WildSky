import type { ReadingLevel } from '../rh-reading-lines/reading-levels.ts';

/** Says a line with its voice and caption at the child's reading level. */
export interface Speaker {
    say(line: string, options: SayOptions): Promise<void>;
}

export interface SayOptions {
    readonly level: ReadingLevel;
    /** The numbers that fill the line's slots, from the MathCore item. */
    readonly values?: Readonly<Record<string, number>>;
    readonly signal?: AbortSignal;
}

/** The unstamped reading event from Riverheart's event.ts, the only kind the speaker logs.
 * A game can supply its chapter id type. The speaker itself supplies no chapter. */
export interface NewEvent<ChapterId extends string = never> {
  readonly chapter?: ChapterId;
  readonly lesson?: string;
  readonly step?: string;
  readonly kind: "reading";
  readonly what: "level-set" | "word-tap" | "replay";
  readonly level?: ReadingLevel;
  readonly word?: string;
  readonly line?: string;
}
