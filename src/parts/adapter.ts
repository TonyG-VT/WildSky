// The one adapter connecting the pure StoryRun engine to the shell's places, discovered Part modules,
// and the shared NextPlace store (src/core/next-place.ts) read by the small map and movement.
// Inside a part that manages its own stops (such as morning visits), the part's stops stay in the store;
// between parts (or on parts that do not set internal stops), the run publishes the next part's starting spot.
import { getNextPlace, onNextPlaceChange, setNextPlace, type NextPlace } from '../core/next-place.ts';
import { START_PLACE } from '../core/places.ts';
import type { PartDriver, RunPartHandle } from '../core/story-run.ts';
import type { StoryIsland } from '../game/morning/story.ts';
import type { Shell } from '../game/shell.ts';
import type { Part } from './part.ts';

export interface PlacesPartDriver extends PartDriver {
    /** Current destination in the shared NextPlace store. */
    nextPlace(): NextPlace | null;
}

function sameNextPlace(a: NextPlace | null, b: NextPlace | null): boolean {
    if (a === b) return true;
    if (!a || !b) return false;
    return (
        a.id === b.id &&
        a.label === b.label &&
        a.radius === b.radius &&
        a.yaw === b.yaw &&
        a.pos[0] === b.pos[0] &&
        a.pos[1] === b.pos[1] &&
        a.pos[2] === b.pos[2]
    );
}

export function createPlacesDriver(shell: Shell, parts: ReadonlyMap<string, Part>, onLoadFailure?: () => void, island?: StoryIsland): PlacesPartDriver {
    let partManagesNext = false;
    let writingFromRun = false;

    function publishFromRun(next: NextPlace | null): void {
        if (sameNextPlace(getNextPlace(), next)) return;
        writingFromRun = true;
        try {
            setNextPlace(next);
        } finally {
            writingFromRun = false;
        }
    }

    return {
        hasPart: (id) => parts.has(id),
        async startPart(id, run: RunPartHandle) {
            const part = parts.get(id);
            if (!part) throw new Error(`story-run: no part registered for "${id}"`);
            island?.setPart?.(id, !run.continued);
            publishFromRun(null);
            partManagesNext = id === 'pick' || id === 'ferry' || Boolean(part.ownsNextPlace);
            const off = onNextPlaceChange((place) => {
                if (!writingFromRun && place !== null) {
                    partManagesNext = true;
                }
            });
            try {
                await part.start(run);
            } catch (err) {
                partManagesNext = false;
                onLoadFailure?.();
                throw err;
            } finally {
                off();
            }
        },
        async stopPart(id) {
            partManagesNext = false;
            const part = parts.get(id);
            if (part) await part.stop();
        },
        async toTitle() {
            partManagesNext = false;
            publishFromRun(null);
            await shell.places.go(START_PLACE);
        },
        onNextPlace(next) {
            if (!partManagesNext) {
                publishFromRun(next);
            }
        },
        onError(message) {
            shell.onError(message);
        },
        nextPlace: () => getNextPlace()
    };
}
