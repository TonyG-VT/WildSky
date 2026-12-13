// The screen's words as the page shows them: the stand-ins in src/core/words.ts, with any the story room
// has written in content/lines/screen.json (Riverheart's format: { "texts": [{ "id", "text" }] }) in their
// place. The content file is read at build time; until it exists, the stand-ins show.
import { lineForWord, screenLines, screenOverrides, wordsFor, type ScreenTexts, type WordId } from '../core/words.ts';

const FOUND = import.meta.glob<ScreenTexts>('../../content/lines/screen.json', { eager: true, import: 'default' });
const WRITTEN = screenOverrides(Object.values(FOUND)[0]);
const LINES = screenLines(Object.values(FOUND)[0]);

/** The words for an id, with {braces} filled from `values`. */
export function words(id: WordId, values: Readonly<Record<string, string | number>> = {}): string {
    return wordsFor(id, WRITTEN, values);
}

/** True when the story room's screen words are in this build. */
export const WORDS_FROM_CONTENT = Object.keys(FOUND).length > 0;

/** The voice line (content/lines/screens.lines.json) that says a word on screen, or null when it has none yet. */
export function lineFor(id: WordId): string | null {
    return lineForWord(id, LINES);
}
