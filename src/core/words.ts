// Every word the shell shows on screen, by id: the title, the menu, the grown-up step and page, and
// the plain messages. These are stand-ins in plain words until the story room writes the screen's
// words (the direction, section 9 step 8: every word passes the natural-lines and slop checks); a
// content file content/lines/screen.json, in Riverheart's format ({ "texts": [{ "id", "text" }] }),
// replaces any of them by id (src/ui/words.ts). {braces} are filled by the game. Engine-free and
// page-free.

export const STAND_IN_WORDS = {
    'title.name': 'WildSky',
    'title.start': 'Start',
    'title.new': 'New game',
    'title.continue': 'Keep playing',
    'loading': 'Loading…',
    'loading.save-blocked': 'Reload or close the other game window to keep playing here.',

    'sound-on': 'Turn the sound on',

    'menu.open': 'Menu',
    'menu.title': 'Paused',
    'menu.resume': 'Keep playing',
    'menu.sound': 'Sound',
    'menu.music': 'Music',
    'menu.voices': 'Voices',
    'menu.sounds': 'Sounds',
    'menu.read-aloud': 'Read aloud',
    'menu.captions': 'Captions',
    'menu.big-captions': 'Bigger captions',
    'menu.full-screen': 'Full screen',
    'menu.safe-spot': 'Back to safe ground',
    'menu.quit': 'Quit',
    'menu.grownups': 'For grown-ups',

    'grownups.title': 'For grown-ups',
    'grownups.ask': 'Tap the number {number}.',
    'grownups.again': 'Not that one. Here is another.',
    'grownups.close': 'Close',
    'grownups.new-player': 'Start over as a new player',
    'grownups.new-player.sure': 'Tap again to start over. This clears everything this player did.',
    'grownups.roost': 'Skip ahead to the roost',
    'grownups.page': 'Grown-up page',
    'grownups.page.title': 'For grown-ups',
    'grownups.page.copy': 'This copy: {copy}',
    'grownups.page.nothing': 'Nothing played yet.',
    'grownups.page.back': 'Back',
    'grownups.keys': 'Keys for whoever shows the game',

    'problem.browser': 'This browser can’t draw the game. Open it in Google Chrome or Safari, updated to the newest version.',
    'problem.load': 'The game didn’t finish loading. Check the internet connection, then try again.',
    'problem.graphics': 'The game’s picture stopped working. Try again to pick up where you left off.',
    'problem.elsewhere': 'The game is open in another window too, and that window saved last. Try again to carry on here.',
    'problem.upgraded': 'A newer copy of the game opened your save. Reload to keep playing.',
    'problem.again': 'Try again',

    'save.recovered': 'The game couldn’t read part of your save, so that part has started over.',
    'save.failed': 'The game couldn’t save just now. It will try again the next time it saves.',
    'save.off': 'The game can’t save on this computer, so what happens here won’t be kept.',
    'save.newer': 'A newer copy of the game saved on this computer. This copy won’t save over it, so what happens here won’t be kept.',
    'save.read-failed': 'The game couldn’t open the saved game. Try again to pick up where you left off.'
} as const;

export type WordId = keyof typeof STAND_IN_WORDS;

export const WORD_IDS = Object.keys(STAND_IN_WORDS) as WordId[];

export interface ScreenTexts { readonly texts?: ReadonlyArray<{ readonly id: string; readonly text: string; readonly says?: string }> }

export function screenOverrides(file?: ScreenTexts): Record<string, string> {
    return Object.fromEntries((file?.texts ?? []).map((row) => [row.id, row.text]));
}

/** Which voice line says each screen text (the content file's "says": a line in content/lines/screens.lines.json). */
export function screenLines(file?: ScreenTexts): Record<string, string> {
    return Object.fromEntries((file?.texts ?? []).flatMap((row) => (row.says ? [[row.id, row.says]] : [])));
}

/** The voice line that says a shell word, through the content file's "says", or null when none does. */
export function lineForWord(id: WordId, lines: Readonly<Record<string, string>>): string | null {
    return lines[`screen.${CONTENT_IDS[id] ?? id}`] ?? null;
}

// Most story-room IDs are the shell ID with "screen." in front. These controls have different IDs.
const CONTENT_IDS: Partial<Record<WordId, string>> = {
    'menu.big-captions': 'menu.captions-big',
    'menu.grownups': 'menu.grown-ups',
    'grownups.title': 'menu.grown-ups',
    'grownups.ask': 'gate.question',
    'grownups.new-player': 'gate.start-over',
    'grownups.roost': 'gate.skip',
    'grownups.page': 'gate.page',
    'grownups.page.title': 'grownup.title',
    'grownups.page.copy': 'grownup.copy',
    'problem.browser': 'browser',
    'problem.load': 'load-failed',
    'problem.graphics': 'graphics-failed',
    'problem.again': 'try-again'
};

/** The words for an id: the content file's if it has them, else the stand-in, with {braces} filled from `values`. */
export function wordsFor(id: WordId, overrides: Readonly<Record<string, string>> = {}, values: Readonly<Record<string, string | number>> = {}): string {
    const authored = overrides[`screen.${CONTENT_IDS[id] ?? id}`] ?? overrides[id];
    const fallback = STAND_IN_WORDS[id];
    // The question must name the number the adult can tap, and the copy label must identify this build.
    const slots = fallback.match(/\{\w+\}/g) ?? [];
    const text = authored && slots.every(slot => authored.includes(slot)) ? authored : fallback;
    return text.replace(/\{(\w+)\}/g, (all, key: string) => (values[key] === undefined ? all : String(values[key])));
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
    'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'] as const;
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'] as const;

/** A whole number from 0 to 99 as English words ("forty-seven"). */
export function numberWord(n: number): string {
    if (!Number.isInteger(n) || n < 0 || n > 99) throw new RangeError(`numberWord: ${n} is not a whole number from 0 to 99`);
    if (n < 20) return ONES[n]!;
    const tens = TENS[Math.floor(n / 10)]!;
    return n % 10 === 0 ? tens : `${tens}-${ONES[n % 10]!}`;
}
