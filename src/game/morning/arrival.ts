// One scene's memory of which stop the map star has reached. Drop the object and the memory goes with it.
import { apart, hasArrived, type NextPlace } from '../../core/next-place.ts';

/**
 * How far the star stays off after a real arrival.
 * Weight stand 5 is 9.46 m from the baskets, and a child reaching for it stands about 10 m out,
 * so the weights use 13 m. Every other stop uses its radius plus 4 m.
 */
export function outerMetres(place: NextPlace): number {
    return place.id === 'weights' ? 13 : place.radius + 4;
}

export interface Arrival {
    /** True after a real arrival until the child is past the outer distance, another stop is asked about, or reset. */
    reached(place: NextPlace, x: number, y: number, z: number, mode?: string): boolean;
    reset(): void;
}

export function createArrival(): Arrival {
    let id: string | null = null;
    return {
        reached(place, x, y, z, mode) {
            const distance = apart(place, x, y, z);
            if (id !== null && id !== place.id) id = null;
            if (id === place.id) {
                if (distance > outerMetres(place)) id = null;
                else return true;
            }
            // Latch only on a real arrival. The brake's deck rule lives in hasArrived,
            // so a climb inside the sphere does not count. Leaving uses the distance,
            // so a later climb while still nearby does not bring the star back.
            if (hasArrived(place, x, y, z, mode)) {
                id = place.id;
                return true;
            }
            return false;
        },
        reset() {
            id = null;
        },
    };
}

/** How long a carry-only change of stop can last before the star follows it. */
export const STAR_HOLD_S = 0.4;

export interface StarHold {
    /** The stop the star should draw. A brief empty hand does not move it. Picking something up does. */
    shown(liveId: string, now: number, hand: string, rules: string): string;
    reset(): void;
}

export function createStarHold(): StarHold {
    let shownId: string | null = null;
    let hand = '';
    let rules = '';
    let pending: { id: string; since: number } | null = null;
    return {
        shown(liveId, now, nextHand, nextRules) {
            if (shownId === null) {
                shownId = liveId;
                hand = nextHand;
                rules = nextRules;
                pending = null;
                return liveId;
            }
            const rulesChanged = nextRules !== rules;
            const handChanged = nextHand !== hand;
            // A pick-up is a real change of stop. An empty hand is the align tap, and that one still waits.
            const pickedUp = handChanged && nextHand !== '';
            rules = nextRules;
            hand = nextHand;
            if (rulesChanged || liveId === shownId || pickedUp) {
                pending = null;
                shownId = liveId;
                return liveId;
            }
            // The stop changed, and the hands did not. Follow it at once.
            if (!handChanged && pending === null) {
                shownId = liveId;
                return liveId;
            }
            if (pending === null || pending.id !== liveId) pending = { id: liveId, since: now };
            if (now - pending.since >= STAR_HOLD_S) {
                shownId = liveId;
                pending = null;
            }
            return shownId;
        },
        reset() {
            shownId = null;
            hand = '';
            rules = '';
            pending = null;
        },
    };
}
