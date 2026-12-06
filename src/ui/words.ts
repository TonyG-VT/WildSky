// The screen's words as the page shows them: the stand-ins in src/core/words.ts, with any the story room
// has written in content/lines/screen.json (Riverheart's format: { "texts": [{ "id", "text" }] }) in their
// place. The content file is read at build time; until it exists, the stand-ins show.
import { wordsFor, type WordId } from '../core/words.ts';

interface TextsFile { readonly texts?: ReadonlyArray<{ readonly id: string; readonly text: string }> }

const FOUND = import.meta.glob<TextsFile>('../../content/lines/screen.json', { eager: true, import: 'default' });
const WRITTEN: Record<string, string> = {};
for (const file of Object.values(FOUND)) for (const t of file.texts ?? []) WRITTEN[t.id] = t.text;

/** The words for an id, with {braces} filled from `values`. */
export function words(id: WordId, values: Readonly<Record<string, string | number>> = {}): string {
    return wordsFor(id, WRITTEN, values);
}

/** True when the story room's screen words are in this build. */
export const WORDS_FROM_CONTENT = Object.keys(FOUND).length > 0;
