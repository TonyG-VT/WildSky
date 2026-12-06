// A long screen with the speaker's name can cover too much of the scene. The card shows at most
// two rows at a time and repeats the name for each part. It advances when the voice reaches the
// first word of the next part. card.ts measures the rows. This file chooses where a part ends
// without using an engine or the DOM.

/** The most rows of words the card shows at once. */
export const CAPTION_MAX_ROWS = 2;

/** A word that ends a sentence, with any closing quote or bracket after it. */
const SENTENCE_END = /[.!?…]["'”’)\]]*$/;
/** A word that ends a clause. */
const CLAUSE_END = /[,;:—–]["'”’)\]]*$/;
/** A part that ends at a comma has at least this many words, so "Well," never stands alone. */
const CLAUSE_MIN_WORDS = 4;
/** Where the rows end a part, the screen's last part keeps at least this many words, so "through." never stands alone. */
const LAST_MIN_WORDS = 4;

/**
 * Where the next part starts, when the words from `from` run past the rows and `over` is the first word that
 * doesn't fit. The part ends after the last sentence that ends in it; with none, after its last comma; with
 * none, where the rows end (a word or two earlier when that would leave the screen's last words alone).
 */
export function partEnd(words: readonly string[], from: number, over: number): number {
    for (let i = over - 1; i >= from; i--) if (SENTENCE_END.test(words[i] ?? '')) return i + 1;
    for (let i = over - 1; i >= from + CLAUSE_MIN_WORDS - 1; i--) if (CLAUSE_END.test(words[i] ?? '')) return i + 1;
    if (words.length - over < LAST_MIN_WORDS) return Math.max(from + 1, Math.min(over, words.length - LAST_MIN_WORDS));
    return over;
}

/** The part that holds word `i`, when the parts start at `starts` (the first at 0). */
export function partOf(starts: readonly number[], i: number): number {
    let part = 0;
    for (let k = 1; k < starts.length; k++) if (i >= starts[k]!) part = k;
    return part;
}
