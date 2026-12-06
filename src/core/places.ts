// The places play moves between: the title ("start", the shell's own) and whatever places the game's
// parts add (Copy A adds "roost"). One place at a time; a move waits for the place it leaves and the
// place it enters, and moves happen one after another, never at once. Engine-free and page-free.
//
// Made from the idea of Riverheart's router (src/core/router.ts, build/b9-10: chapters in order, jump
// to any), cut down to what the shell needs: Quit goes back to the title, "skip ahead to the roost"
// jumps there, and the save remembers where to open.

/** The title: where the game opens, and where Quit goes. */
export const START_PLACE = 'start';

export interface Place {
    /** A short name: letters, digits, dots and dashes ("roost"). */
    readonly id: string;
    /** Whether the menu's corner button shows over this place (default true; false for the title). */
    readonly menu?: boolean;
    /** Play moves here. Play waits for it (a place can load what it needs first). */
    enter?(from: string | null): void | Promise<void>;
    /** Play leaves for another place. */
    leave?(to: string): void | Promise<void>;
}

export interface Places {
    add(place: Place): void;
    has(id: string): boolean;
    ids(): string[];
    /** The place play is in, or null before the first move. */
    current(): string | null;
    /** The place being moved to, while a move is under way. */
    going(): string | null;
    /** Whether the menu's corner button shows over the place play is in. */
    menuHere(): boolean;
    /** Moves play to a place. Resolves once it has entered; a move to where play already is does nothing. */
    go(id: string): Promise<void>;
    /** Calls back after each move, with the place entered. */
    onChange(listener: (id: string) => void): () => void;
}

const PLACE_ID = /^[a-z][a-z0-9.-]{0,63}$/;

export function createPlaces(onError?: (message: string) => void): Places {
    const known = new Map<string, Place>();
    const listeners = new Set<(id: string) => void>();
    let current: string | null = null;
    let going: string | null = null;
    let queue: Promise<void> = Promise.resolve();

    async function move(id: string): Promise<void> {
        const to = known.get(id);
        if (!to) throw new Error(`places: no place called "${id}"`);
        if (current === id) return;
        const from = current;
        going = id;
        try {
            if (from !== null) await known.get(from)?.leave?.(id);
            current = id;
            await to.enter?.(from);
        } finally {
            going = null;
        }
        for (const listener of [...listeners]) {
            try { listener(id); } catch (err) { onError?.(`places: ${err instanceof Error ? err.message : String(err)}`); }
        }
    }

    return {
        add(place) {
            if (!PLACE_ID.test(place.id)) throw new Error(`places: "${place.id}" isn't a place name (letters, digits, dots and dashes)`);
            if (known.has(place.id)) throw new Error(`places: "${place.id}" is already there`);
            known.set(place.id, place);
        },
        has: (id) => known.has(id),
        ids: () => [...known.keys()],
        current: () => current,
        going: () => going,
        menuHere: () => current !== null && going === null && known.get(current)?.menu !== false,
        go(id) {
            const run = queue.then(() => move(id));
            // a failed move doesn't stop the next one
            queue = run.catch(() => undefined);
            return run;
        },
        onChange(listener) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        }
    };
}
