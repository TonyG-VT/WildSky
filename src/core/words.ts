// Every word the shell shows on screen, by id: the title, the menu, the grown-up step and page, and
// the plain messages. These are stand-ins in plain words until the story room writes the screen's
// words (the direction, section 9 step 8: every word passes the natural-lines and slop checks); a
// content file content/lines/screen.json, in Riverheart's format ({ "texts": [{ "id", "text" }] }),
// replaces any of them by id (src/ui/words.ts). {braces} are filled by the game. Engine-free and
// page-free.

export const STAND_IN_WORDS = {
    'title.name': 'Aetherwild',
    'title.start': 'Start',
    'loading': 'Loading…',

    'menu.open': 'Menu',
    'menu.title': 'Paused',
    'menu.resume': 'Keep playing',
    'menu.sound': 'Sound',
    'menu.music': 'Music',
    'menu.voices': 'Voices',
    'menu.sounds': 'Sounds',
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
    'grownups.page.copy': 'This copy: {copy}',
    'grownups.page.nothing': 'Nothing played yet.',
    'grownups.page.back': 'Back',
    'grownups.keys': 'Keys for whoever shows the game',

    'problem.browser': 'This browser can’t draw the game. Open it in Google Chrome or Safari, updated to the newest version.',
    'problem.load': 'The game didn’t finish loading. Check the internet connection, then try again.',
    'problem.graphics': 'The game’s picture stopped working. Try again to pick up where you left off.',
    'problem.elsewhere': 'The game is open in another window too, and that window saved last. Try again to carry on here.',
    'problem.again': 'Try again',

    'save.failed': 'The game couldn’t save just now. It will try again the next time it saves.',
    'save.off': 'The game can’t save on this computer, so what happens here won’t be kept.',
    'save.newer': 'A newer copy of the game saved on this computer. This copy won’t save over it, so what happens here won’t be kept.',
    'save.read-failed': 'The game couldn’t open the saved game. Try again to pick up where you left off.'
} as const;

export type WordId = keyof typeof STAND_IN_WORDS;

export const WORD_IDS = Object.keys(STAND_IN_WORDS) as WordId[];

/** The words for an id: the content file's if it has them, else the stand-in, with {braces} filled from `values`. */
export function wordsFor(id: WordId, overrides: Readonly<Record<string, string>> = {}, values: Readonly<Record<string, string | number>> = {}): string {
    const text = overrides[id] ?? STAND_IN_WORDS[id];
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
