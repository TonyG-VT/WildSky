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
