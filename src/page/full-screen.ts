// Full screen, for the menu's switch and the Start button. A browser that refuses (no full screen in an
// iframe, or no user gesture) leaves the game in its window.

export interface FullScreen {
    isOn(): boolean;
    /** Asks for full screen, or leaves it. Resolves once the browser has answered. */
    toggle(): Promise<boolean>;
    request(): Promise<boolean>;
    onChange(listener: (on: boolean) => void): () => void;
}

export function pageFullScreen(doc: Document = document): FullScreen {
    const isOn = (): boolean => doc.fullscreenElement !== null && doc.fullscreenElement !== undefined;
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
            const on = (): void => listener(isOn());
            doc.addEventListener('fullscreenchange', on);
            return () => doc.removeEventListener('fullscreenchange', on);
        }
    };
}
