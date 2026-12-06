// "Back to the last safe spot" (the menu, the direction section 6). The part of the game that moves
// the child (the movement lane) notes each safe spot through the save keeper (keeper.markSafeSpot) and
// gives the one way to put the child back there (onReturn). The menu's button shows only when both are
// there. Engine-free and page-free.
import type { SafeSpot } from './save.ts';

export type ReturnHandler = (spot: SafeSpot) => void | Promise<void>;

export interface SafeSpots {
    /** The movement lane's way to put the child back on a spot. Returns the function that takes it away. */
    onReturn(handler: ReturnHandler): () => void;
    /** True when a way back is given and a safe spot is known. */
    canReturn(): boolean;
    /** Puts the child back on the last safe spot. False when there is no way back or no spot yet. */
    goBack(): Promise<boolean>;
    /** How many times the child has been put back (for the test hooks). */
    returns(): number;
}

export function createSafeSpots(last: () => SafeSpot | null): SafeSpots {
    let handler: ReturnHandler | null = null;
    let returns = 0;
    return {
        onReturn(h) {
            handler = h;
            return () => { if (handler === h) handler = null; };
        },
        canReturn: () => handler !== null && last() !== null,
        async goBack() {
            const spot = last();
            if (!handler || !spot) return false;
            await handler(spot);
            returns++;
            return true;
        },
        returns: () => returns
    };
}
