// One destination for the story, Tassel and the map. Distances use the island's metre frame.
export interface NextPlace { id: string; label: string; pos: [number, number, number]; radius: number; yaw?: number }

let current: NextPlace | null = null;
const listeners = new Set<(place: NextPlace | null) => void>();

export function getNextPlace(): NextPlace | null {
    return current;
}

export function onNextPlaceChange(listener: (place: NextPlace | null) => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function setNextPlace(place: NextPlace | null): void {
    if (place === current) return;
    current = place;
    for (const listener of listeners) listener(place);
}

/**
 * A rise or drop under 2 m is the same ground, so a slope still counts.
 * The mill brake is a deck. Its ladder stands inside that flat disc the whole way up,
 * so a shared rise would count the stairs. That one stop is always a full 3D distance.
 * The sphere still reaches about a metre down the shaft, so the deck has its own rule.
 */
const FLAT_DY = 2;

/**
 * How far under the brake's planks still counts as standing on them.
 * The ladder shaft is farther down than this the whole way up to the top rungs.
 */
const BRAKE_DECK_DROP = 0.25;

/** Distance used for arrival. A small rise or drop is measured on the flat. */
export function apart(place: NextPlace, x: number, y: number, z: number): number {
    const dy = y - place.pos[1];
    if (place.id !== 'brake' && Math.abs(dy) < FLAT_DY) return Math.hypot(x - place.pos[0], z - place.pos[2]);
    return Math.hypot(x - place.pos[0], dy, z - place.pos[2]);
}

/**
 * True only while the child is inside the stop.
 * The brake counts only once the child stands on its deck: not while climbing or
 * mantling, and not from the stairs or the ladder below the planks.
 * Every other stop ignores the movement mode. Remembering a visit belongs to the scene.
 */
export function hasArrived(place: NextPlace, x: number, y: number, z: number, mode?: string): boolean {
    if (place.id === 'brake' && !onBrakeDeck(y - place.pos[1], mode)) return false;
    return apart(place, x, y, z) <= place.radius;
}

/** Standing on the brake's deck. A climb or a mantle is not that, and neither is the shaft below. */
function onBrakeDeck(dy: number, mode: string | undefined): boolean {
    if (mode === 'climb' || mode === 'mantle') return false;
    return dy >= -BRAKE_DECK_DROP;
}
