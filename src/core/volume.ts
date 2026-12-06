// The menu's volume sliders: music, voices and sounds, each from 0 (all the way left: off) to 1 (all
// the way right). Engine-free and page-free.
//
// Made from Riverheart's music slider curve (src/audio/music.ts, build/b9-10), after the user's words
// about Riverheart on 2026-11-30: "Add volume control for the music in game, its too loud at the moment
// and should be able to be adjusted". Each slider starts at VOLUME_START, where the sound plays at its
// own level (a gain of 1); each tenth of the way is 3 dB, a step anyone hears; all the way right is 6 dB
// over; below a tenth it fades straight down to nothing at the left end.

/** Where every slider starts: the sound at its own level. */
export const VOLUME_START = 0.8;
/** dB for each tenth of a slider. */
export const VOLUME_DB_PER_TENTH = 3;
/** One press of an arrow key moves a slider a tenth. */
export const VOLUME_STEP = 0.1;
/** Under this place the sound fades straight down to nothing at the left end (0). */
const FADE_OUT_BELOW = 0.1;

/** A place on a slider, kept between 0 and 1 and to a hundredth (an arrow's tenths add up exactly). */
export function volumePlace(position: number): number {
    if (!Number.isFinite(position)) return VOLUME_START;
    return Math.round(Math.min(1, Math.max(0, position)) * 100) / 100;
}

/** The gain for a place on a slider: 1 at VOLUME_START, 3 dB more or less each tenth, 0 at the left end. */
export function volumeGain(position: number): number {
    const p = volumePlace(position);
    if (p <= 0) return 0;
    const fromDb = (at: number): number => 10 ** (((at - VOLUME_START) * 10 * VOLUME_DB_PER_TENTH) / 20);
    if (p < FADE_OUT_BELOW) return (p / FADE_OUT_BELOW) * fromDb(FADE_OUT_BELOW);
    return fromDb(p);
}

/** How far over (or under) a sound's own level a place is, in dB. All the way left: -Infinity, off. */
export function volumeDb(position: number): number {
    const gain = volumeGain(position);
    return gain > 0 ? 20 * Math.log10(gain) : -Infinity;
}
