// One visit-finish signal shared by the morning scenes (mill-morning, bea-weights) and the story-run
// part adapters (src/parts/mill-1, src/parts/bea-1). While a listener is attached (the story run is
// driving), completing the visit notifies the listener instead of calling shell.places.go(...) on its own.
import type { VisitId } from './adapter.ts';

const listeners = new Map<VisitId, Set<() => void>>();

/** Subscribes to a morning visit's finish signal. Returns an unsubscribe function. */
export function onMorningFinish(visit: VisitId, listener: () => void): () => void {
    let set = listeners.get(visit);
    if (!set) {
        set = new Set();
        listeners.set(visit, set);
    }
    set.add(listener);
    return () => { set.delete(listener); };
}

/**
 * Emits the finish signal for `visit`. Returns true when at least one listener (the story run)
 * handled the finish so the scene skips its standalone places.go(...); false in standalone morning mode.
 */
export function notifyMorningFinish(visit: VisitId, onError?: (message: string) => void): boolean {
    const list = [...(listeners.get(visit) ?? [])];
    if (list.length === 0) return false;
    for (const listener of list) {
        try {
            listener();
        } catch (err) {
            onError?.(`morning finish ${visit}: ${err instanceof Error ? err.message : String(err)}`);
        }
    }
    return true;
}

/**
 * Builds the `close(other)` callback for a morning scene:
 * - While a story-run listener is attached, notifies it on every press without latching `exitSent`,
 *   so a child can press the exit again after a failed save while duplicate presses are guarded by the run.
 * - In standalone morning mode (no listener), invokes `fallback(other)` at most once.
 */
export function createMorningExit(
    visit: VisitId,
    fallback: (other: boolean) => void,
    onError?: (message: string) => void
): (other: boolean) => void {
    let exitSent = false;
    return (other) => {
        if (exitSent) return;
        if (notifyMorningFinish(visit, onError)) return;
        exitSent = true;
        fallback(other);
    };
}
