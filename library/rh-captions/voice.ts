// The game supplies each line's recording and word timings for playback on the game clock.
// Until a recording is available, the caption plays silently with estimated word times.
import type { WordTiming } from '../rh-voice-lookup/words.ts';
import type { ReadingLevel } from '../rh-reading-lines/reading-levels.ts';

/** One line's voice at one level, with its numbers in. */
export interface LineVoice {
    /** The clip's length, in seconds. */
    readonly duration: number;
    /** The voice builder's word timings for the clip, in seconds from its start. */
    readonly words: readonly WordTiming[];
    /**
     * Plays from `offsetMs` into the clip at `rate` (the game clock's speed). It is called again
     * while playing when the clock jumps or changes speed. The game clock calls it (a clock clip),
     * so pause, speed, skip and rewind reach the voice.
     */
    play(offsetMs: number, rate: number): void;
    /** Goes silent. */
    stop(): void;
}

export interface VoiceSource {
    /** The voice for a line at a level (the recording that level plays), or null while it has none. */
    line(lineId: string, level: ReadingLevel, values: Readonly<Record<string, number>>): Promise<LineVoice | null> | LineVoice | null;
    /** Says one word on its own, for a tapped word the line's clip can't say (no clip yet). Optional. */
    word?(word: string): void;
}

/** No voice yet: every line is silent and timed at an estimated pace. */
export const SILENT_VOICE: VoiceSource = { line: () => null };
