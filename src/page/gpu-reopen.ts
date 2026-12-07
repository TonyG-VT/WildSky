// The page opened again by the game itself after its graphics device was lost (engine proof 4;
// engine-tests/walkin-device/RESULTS.md). What the browsers did on this Mac, 2026-12-06 and 07:
// - Chrome's graphics process takes a moment to come back after a crash: the game waits 1.5 s before opening
//   itself again, and the page opened again asks a few times, a second apart.
// - After a second crash in a short while, Chrome blocks the site's graphics for every page the site opens itself,
//   for about two minutes (a reload the person starts from the browser's own button works at once). So the plain
//   message shows and the page keeps asking, and opens itself again once the graphics are back (measured: play came
//   back at the save by itself about 100 s after the loss).
// - After a third crash, Chrome turns its graphics off until it is restarted: the message stays.
// - WebKit: a page whose graphics process died never gets the graphics again, but the page opened again does, every
//   time. So the message's watch also opens the page again once after 60 s, whatever the old page is told.
// The waits here are wall time on purpose: they run outside the game, before its clock starts or after play has
// stopped (the timer lint allows this one file, gate.json).

const KEY = 'aw.gpu-reopened';

/** Waits `ms` of wall time. */
export function waitMs(ms: number): Promise<void> {
    return new Promise((resolve) => { setTimeout(resolve, ms); });
}

/** How many times in a row the game opened this page again for its graphics (0: it didn't). Read once, at start. */
export function takeReopened(): number {
    try {
        const n = Number(window.sessionStorage.getItem(KEY) ?? 0);
        window.sessionStorage.removeItem(KEY);
        return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    } catch {
        return 0;
    }
}

/** Opens the page again; the save carries play on. `times` is this reopening's count in a row. */
export function reopenPage(times: number, beforeReload: () => void = () => undefined): void {
    try { window.sessionStorage.setItem(KEY, String(times)); } catch { /* the save still carries play on */ }
    beforeReload();
    window.location.reload();
}

export type AdapterAnswer = { readonly ok: true; readonly adapter: string } | { readonly ok: false; readonly why: string };

/** Asks for the graphics adapter up to `tries` times, `gapMs` apart, until the browser gives one. */
export async function askAgain(ask: () => Promise<AdapterAnswer>, first: AdapterAnswer, tries = 3, gapMs = 1000): Promise<AdapterAnswer> {
    let answer = first;
    for (let i = 0; !answer.ok && i < tries; i++) {
        await waitMs(gapMs);
        answer = await ask();
    }
    return answer;
}

/**
 * While the plain graphics message shows: asks every `everyMs` and opens the page again as soon as the browser
 * gives its graphics back (Chrome's two-minute block), or once `anywayAfterMs` has passed (a fresh page can get
 * the graphics a page that lost its device can't: WebKit), for at most `forMs`. Returns the function that stops it
 * (the message's own Try again).
 */
export function reopenWhenBack(ask: () => Promise<AdapterAnswer>, reopen: () => void, options: { readonly everyMs?: number; readonly forMs?: number; readonly anywayAfterMs?: number } = {}): () => void {
    const everyMs = options.everyMs ?? 10_000, forMs = options.forMs ?? 300_000, anywayAfterMs = options.anywayAfterMs ?? 60_000;
    let stopped = false;
    const started = performance.now();
    void (async () => {
        while (!stopped && performance.now() - started < forMs) {
            await waitMs(everyMs);
            if (stopped) return;
            const answer = await ask();
            if (stopped) return;
            if (answer.ok || performance.now() - started >= anywayAfterMs) { stopped = true; reopen(); }
        }
    })();
    return () => { stopped = true; };
}

/** At most this many pages in a row opened by the game for its graphics; then the message waits for a person. */
export const MOST_REOPENS = 4;
