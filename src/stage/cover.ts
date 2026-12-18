// The loading cover: a plain sheet over the picture while the shaders are built behind it. It carries no
// words; the loading page (index.html) lies over it with the game's name until the start screen can take a
// tap. Made from Riverheart's src/stage/cover.ts (build/b9-10), with Aetherwild's own class name.
export interface Cover {
    /** Fades the cover out and removes it. */
    lift(): void;
    /** Lets a breath of what is under it through, so the page draws it all. */
    thin(): void;
    readonly raisedAt: number;
}

export function raiseCover(): Cover {
    const sheet = document.createElement('div');
    sheet.className = 'aw-cover';
    sheet.setAttribute('aria-hidden', 'true');
    Object.assign(sheet.style, {
        position: 'fixed', inset: '0', background: '#1b1f24', zIndex: '1000', opacity: '1',
        transition: 'opacity 0.3s ease', pointerEvents: 'none'
    });
    document.body.appendChild(sheet);
    let lifted = false;
    return {
        raisedAt: performance.now(),
        lift() {
            if (lifted) return;
            lifted = true;
            // the browser's own fade does the timing, so no timer is needed here
            sheet.addEventListener('transitionend', () => sheet.remove(), { once: true });
            sheet.style.opacity = '0';
        },
        thin() {
            if (!lifted) sheet.style.opacity = '0.985';
        }
    };
}

// The first page can overlap a saved start on reload. Keep the clock running
// for the load, but never let an input through to the controls underneath.
let opening = 0;
let firstPage: HTMLElement | null = null;
const held = new Set<string>();
export function inputCovered() {
    if (firstPage && (!firstPage.isConnected || firstPage.style.opacity === '0')) firstPage = null;
    return opening > 0 || firstPage !== null;
}

export function holdOpeningInput() {
    opening++;
    return () => { opening--; };
}

export async function whileOpening(start: () => Promise<void>) {
    const release = holdOpeningInput();
    try { await start(); }
    finally { release(); }
}

/** Install before the menu, shortcuts and walker subscribe. */
export function guardLoadingInput(page: (HTMLElement & { takeWalkKeys?: () => Set<string> }) | null) {
    firstPage = page;
    for (const code of page?.takeWalkKeys?.() ?? []) held.add(code);
    function block(e: Event) {
        const covered = inputCovered();
        // A direction may already be held when Start is clicked.
        if (!covered && (e.type !== 'keydown' || !document.body?.classList.contains('rough-title'))) return;
        // The visible confirmation before a restart still needs a choice.
        if (e.target instanceof Element && e.target.closest(covered ? 'dialog.aw-restart[open]' :
            'dialog[open], .aw-menu, input, textarea, select, [contenteditable]')) return;
        if (e.type === 'keydown') {
            const key = e as KeyboardEvent;
            if (key.ctrlKey || key.metaKey || key.altKey) return;
            if (!key.repeat && /^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(key.code))
                held.add(key.code);
        }
        if (!covered) return;
        e.preventDefault();
        e.stopImmediatePropagation();
    }
    for (const type of ['keydown', 'pointerdown', 'click']) window.addEventListener(type, block, true);
    window.addEventListener('keyup', e => held.delete(e.code), true);
    window.addEventListener('blur', () => held.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) held.clear(); });
}

// Stage placement resets the walker more than once. Transfer a held direction
// on the first uncovered sample, without waiting for an OS key repeat.
export function takeWalkKeys(keys: Set<string>) {
    if (!held.size) return;
    for (const code of held) keys.add(code);
    held.clear();
}
