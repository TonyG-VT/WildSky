// The one adapter connecting the pure StoryRun engine to the shell's places and discovered Part modules.
// Today each part opens its own shell place. Once play-move and small-map land and parts share one live
// island, only this adapter (forwarding onNextPlace to the small map and holding the live island place)
// and each island part's start() change; StoryRun and Part stay untouched.
import { START_PLACE } from '../core/places.ts';
import type { NextPlace, PartDriver, RunPartHandle } from '../core/story-run.ts';
import type { Shell } from '../game/shell.ts';
import type { Part } from './part.ts';

export interface PlacesPartDriver extends PartDriver {
    /** Latest NextPlace reported by the run, ready for the small map when joined. */
    nextPlace(): NextPlace | null;
}

export function createPlacesDriver(shell: Shell, parts: ReadonlyMap<string, Part>): PlacesPartDriver {
    let latestNextPlace: NextPlace | null = null;
    return {
        hasPart: (id) => parts.has(id),
        async startPart(id, run: RunPartHandle) {
            const part = parts.get(id);
            if (!part) throw new Error(`story-run: no part registered for "${id}"`);
            await part.start(run);
        },
        async stopPart(id) {
            const part = parts.get(id);
            if (part) await part.stop();
        },
        async toTitle() {
            await shell.places.go(START_PLACE);
        },
        onNextPlace(next) {
            latestNextPlace = next;
        },
        onError(message) {
            shell.onError(message);
        },
        nextPlace: () => latestNextPlace
    };
}
