// The shell's own happenings, for the parts of the game to follow: a new player (start over), the menu
// opening and closing, Quit, and the grown-up's skip ahead to the roost. Engine-free and page-free.

export type ShellEventName = 'new-player' | 'menu-open' | 'menu-close' | 'quit' | 'skip-to-roost';

export interface ShellEvents {
    on(name: ShellEventName, listener: () => void | Promise<void>): () => void;
    /** Tells every listener, one after another, and waits for each. */
    emit(name: ShellEventName): Promise<void>;
    /** Every event so far, oldest first (for the test hooks). */
    log(): readonly ShellEventName[];
}

export function createEvents(onError?: (message: string) => void): ShellEvents {
    const listeners = new Map<ShellEventName, Set<() => void | Promise<void>>>();
    const seen: ShellEventName[] = [];
    return {
        on(name, listener) {
            let set = listeners.get(name);
            if (!set) listeners.set(name, (set = new Set()));
            set.add(listener);
            return () => { set?.delete(listener); };
        },
        async emit(name) {
            seen.push(name);
            for (const l of [...(listeners.get(name) ?? [])]) {
                try { await l(); } catch (err) { onError?.(`${name}: ${err instanceof Error ? err.message : String(err)}`); }
            }
        },
        log: () => [...seen]
    };
}
