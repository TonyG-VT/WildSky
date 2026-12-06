// Lines with a recorded take for a chosen name use <base>.<name>. The base line covers all other picks.

/** Find the take for a saved pick id or bare name in the game's list of recorded names. */
export function namedLine(base: string, pick: string | null | undefined, names: readonly string[]): string {
    const name = (pick ?? '').trim().toLowerCase().replace(/^name-/, '');
    return names.includes(name) ? `${base}.${name}` : base;
}
