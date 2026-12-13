// Where the score plays (the sound plan's BUILD-LIST 1.3): every playable place of the demo joins one piece as a
// visit; the title, the visit chooser, the look pick and the two time cards stay silent (the menu is a pause, not a
// place: haven-music.ts stops the music there). Story parts open places named `part.<id>` (src/parts/card.ts,
// stand-in.ts); the morning visits and the roost have their own names.
import { START_PLACE } from '../core/places.ts';

export type MusicArea = 'visit' | 'menu' | 'other';

/** The visit chooser over the town (src/game/index.ts STAND_IN_PLACE): a screen of buttons, silent like the title. */
export const CHOOSER_PLACE = 'shell-view';
/** Places that are visits under their own names. */
export const VISIT_PLACES: ReadonlySet<string> = new Set(['mill-morning', 'bea-weights', 'roost']);
/** Story parts whose place is silent: the look pick (part 0) and the two time cards. */
export const SILENT_PARTS: ReadonlySet<string> = new Set(['pick', 'card-next-day', 'card-week-later']);

export function musicArea(placeId: string): MusicArea {
    if (placeId === START_PLACE || placeId === CHOOSER_PLACE) return 'menu';
    if (placeId.startsWith('part.')) return SILENT_PARTS.has(placeId.slice(5)) ? 'other' : 'visit';
    return VISIT_PLACES.has(placeId) ? 'visit' : 'other';
}
