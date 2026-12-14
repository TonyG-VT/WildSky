// The screen's words as the page shows them: the stand-ins in src/core/words.ts, with any the story room
// has written in content/lines/screen.json (Riverheart's format: { "texts": [{ "id", "text" }] }) in their
// place. The content file is read at build time; until it exists, the stand-ins show.
import { lineForWord, screenLines, screenOverrides, wordsFor, type ScreenTexts, type WordId as CoreWordId } from '../core/words.ts';

// Additional authored title words live in the UI so the engine stays independent.
export type WordId = CoreWordId | 'title.settings' | 'end.title';

const FOUND = import.meta.glob<ScreenTexts>('../../content/lines/screen.json', { eager: true, import: 'default' });
const WRITTEN = screenOverrides(Object.values(FOUND)[0]);
const LINES = screenLines(Object.values(FOUND)[0]);

/** The words for an id, with {braces} filled from `values`. */
export function words(id: WordId, values: Readonly<Record<string, string | number>> = {}): string {
    if (id === 'title.settings') return WRITTEN['screen.title.settings'] ?? 'Settings';
    if (id === 'end.title') return WRITTEN['screen.end.title'] ?? 'Back to the start';
    return wordsFor(id, WRITTEN, values);
}

/** True when the story room's screen words are in this build. */
export const WORDS_FROM_CONTENT = Object.keys(FOUND).length > 0;

/** The voice line (content/lines/screens.lines.json) that says a word on screen, or null when it has none yet. */
export function lineFor(id: WordId): string | null {
    if (id === 'title.settings') return LINES['screen.title.settings'] ?? 'ui.settings.01';
    if (id === 'end.title') return LINES['screen.end.title'] ?? 'ui.end.title';
    return lineForWord(id, LINES);
}
