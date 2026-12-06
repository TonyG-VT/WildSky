// The places play moves between: the title ("start", the shell's own) and whatever places the game's
// parts add (Copy A adds "roost"). One place at a time; a move waits for the place it leaves and the
// place it enters, and moves happen one after another, never at once. Engine-free and page-free.
//
// A move counts only once the new place has entered: until then play is still where it was (current()),
// and the listeners hear of it only after. A place whose enter() fails is left again (so it can tidy up
// what it got to) and play goes back to the place it came from, or to the title when that fails too or
// play was nowhere yet, so the child is always on a screen that works and the next try loads the place
// again (the outside review, 2026-12-06). The move's promise rejects with the place's own error.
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
    /** The place play is in, or null before the first move. While a move is under way it is still the place play is leaving. */
    current(): string | null;
    /** The place being moved to, while a move is under way. */
    going(): string | null;
    /** Whether the menu's corner button shows over the place play is in. */
    menuHere(): boolean;
    /**
     * Moves play to a place. Resolves once it has entered; a move to where play already is does nothing.
     * Rejects when the place fails to open: play is then back where it was (or at the title).
     */
    go(id: string): Promise<void>;
    /** Calls back after each move that changed the place play is in, with that place. */
    onChange(listener: (id: string) => void): () => void;
}

const PLACE_ID = /^[a-z][a-z0-9.-]{0,63}$/;

export function createPlaces(onError?: (message: string) => void): Places {
    const known = new Map<string, Place>();
    const listeners = new Set<(id: string) => void>();
    let current: string | null = null;
    let going: string | null = null;
    let queue: Promise<void> = Promise.resolve();

    const text = (err: unknown): string => (err instanceof Error ? err.message : String(err));

    /**
     * After `failed` didn't open: leave it again (so it can tidy up), then enter the place play came from, or the
     * title when that fails too or play was nowhere yet. Returns where play is now (null: nowhere would open).
     */
    async function goBack(failed: string, from: string | null): Promise<string | null> {
        const ways = [from, START_PLACE].filter((p): p is string => p !== null && p !== failed && known.has(p));
        const back = [...new Set(ways)];
        try { await known.get(failed)?.leave?.(back[0] ?? START_PLACE); } catch (err) { onError?.(`places: ${failed} could not tidy up after it failed to open: ${text(err)}`); }
        for (let i = 0; i < back.length; i++) {
            const id = back[i]!;
            try {
                await known.get(id)?.enter?.(failed);
                return id;
            } catch (err) {
                onError?.(`places: going back to ${id} after ${failed} failed to open: ${text(err)}`);
                try { await known.get(id)?.leave?.(back[i + 1] ?? START_PLACE); } catch { /* it failed to open; nothing more to tidy */ }
            }
        }
        return null;
    }

    async function move(id: string): Promise<void> {
        const to = known.get(id);
        if (!to) throw new Error(`places: no place called "${id}"`);
        if (current === id) return;
        const from = current;
        going = id;
        let failure: { error: unknown } | null = null;
        try {
            if (from !== null) await known.get(from)?.leave?.(id);
            try {
                await to.enter?.(from);
                current = id;
            } catch (err) {
                failure = { error: err };
                current = await goBack(id, from);
            }
        } finally {
            going = null;
        }
        if (current !== from && current !== null) {
            const here = current;
            for (const listener of [...listeners]) {
                try { listener(here); } catch (err) { onError?.(`places: ${text(err)}`); }
            }
        }
        if (failure) throw failure.error;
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
