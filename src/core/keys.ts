// The presenter's keys: Ctrl + Alt + a letter for the three grown-up actions (the direction, section 6:
// "Whoever shows the demo also gets keys for the grown-up actions (Ctrl + Alt + a letter, as in
// Riverheart)"). Named as on a normal (Windows-style) keyboard, the user's own; on this Mac Alt is the
// Option key. Keys are matched by their place on the keyboard (event.code), since Alt changes the letter
// typed. Made from Riverheart's src/ui/keys.ts (build/b9-10). Engine-free and page-free.

export const CHORD = 'Ctrl + Alt';

export interface PresenterKey {
    readonly code: string;
    /** As the presenter's card shows it. */
    readonly name: string;
    /** What it does, as the card says it (a screen words id, src/core/words.ts). */
    readonly does: string;
}

/** The letters are a working choice, listed for the lead: N for a new player, R for the roost, G for the grown-up page. */
export const PRESENTER_KEYS = {
    newPlayer: { code: 'KeyN', name: `${CHORD} + N`, does: 'grownups.new-player' },
    roost: { code: 'KeyR', name: `${CHORD} + R`, does: 'grownups.roost' },
    grownUpPage: { code: 'KeyG', name: `${CHORD} + G`, does: 'grownups.page' }
} as const satisfies Record<string, PresenterKey>;

export type PresenterKeyId = keyof typeof PRESENTER_KEYS;

/** The key a keydown is, when it is one of the presenter's (Ctrl and Alt held, nothing else). */
export function presenterKeyOf(e: { readonly code: string; readonly ctrlKey: boolean; readonly altKey: boolean; readonly metaKey: boolean; readonly shiftKey: boolean }): PresenterKeyId | null {
    if (!e.ctrlKey || !e.altKey || e.metaKey || e.shiftKey) return null;
    for (const [id, key] of Object.entries(PRESENTER_KEYS)) if (key.code === e.code) return id as PresenterKeyId;
    return null;
}
