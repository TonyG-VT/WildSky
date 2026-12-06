// Full screen, for the menu's switch and the Start button. A browser that refuses (no full screen in an
// iframe, or no tap to ask from) leaves the game in its window.
//
// It keeps track of whether the page really was in full screen, from its own requests and from what it
// sees, because Safari's engine sends its full-screen events late: going in and coming out can arrive
// together, both reading "not full screen" (seen in Playwright's WebKit on 2026-12-06). So each change says
// whether full screen was really left (`left`), once per real way out.

export interface FullScreen {
    isOn(): boolean;
    /** Asks for full screen, or leaves it. Resolves once the browser has answered. */
    toggle(): Promise<boolean>;
    request(): Promise<boolean>;
    /** `on`: in full screen now. `left`: this change took the page out of a full screen it was really in. */
    onChange(listener: (on: boolean, left: boolean) => void): () => void;
}

export function pageFullScreen(doc: Document = document): FullScreen {
    const element = (): Element | null => doc.fullscreenElement ?? null;
    /** Whether the page was last seen in full screen. */
    let known = element() !== null;
    const isOn = (): boolean => {
        const on = element() !== null;
        if (on) known = true;
        return on;
    };
    const listeners = new Set<(on: boolean, left: boolean) => void>();
    doc.addEventListener('fullscreenchange', () => {
        const on = element() !== null;
        const left = !on && known;
        known = on;
        for (const l of [...listeners]) l(on, left);
    });
    async function request(): Promise<boolean> {
        const root = doc.documentElement;
        if (isOn()) return true;
        if (typeof root.requestFullscreen !== 'function') return false;
        try { await root.requestFullscreen({ navigationUI: 'hide' }); } catch { /* refused: play on in the window */ }
        return isOn();
    }
    return {
        isOn,
        request,
        async toggle() {
            if (!isOn()) return request();
            try { await doc.exitFullscreen(); } catch { /* already out */ }
            return isOn();
        },
        onChange(listener) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        }
    };
}
