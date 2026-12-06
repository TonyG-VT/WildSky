// The game's screen texts supply the speaker names printed before a caption.
export const CAPTION_PREFIX = 'caption.who.';

/** Read the speaker names from the game's screen texts. */
export function captionNamesFrom(screen: unknown): Readonly<Record<string, string>> {
    return Object.fromEntries(
        (screen as { readonly texts: ReadonlyArray<{ readonly id: string; readonly text: string }> }).texts
            .filter((t) => t.id.startsWith(CAPTION_PREFIX))
            .map((t) => [t.id.slice(CAPTION_PREFIX.length), t.text])
    );
}

/** The speaker id of the child's own lines. */
export const CHILD_SPEAKER = 'child';

/**
 * Read the child's name from a saved pick id with the name- prefix or a bare name.
 * An empty pick has no display name.
 */
export function childName(pick: string | null | undefined): string | null {
    const bare = (pick ?? '').trim().replace(/^name-/i, '');
    if (bare === '') return null;
    return bare.charAt(0).toUpperCase() + bare.slice(1);
}

/**
 * Show the child's chosen name on their own lines. Other speakers take their names from the
 * game's map. Return null when the speaker has no display name.
 */
export function captionName(speaker: string, child: string | null = null, names: Readonly<Record<string, string>> = {}): string | null {
    if (speaker === CHILD_SPEAKER) return child;
    return names[speaker] ?? null;
}
