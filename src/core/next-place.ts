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

export function hasArrived(place: NextPlace, x: number, y: number, z: number): boolean {
    return Math.hypot(x - place.pos[0], y - place.pos[1], z - place.pos[2]) <= place.radius;
}
