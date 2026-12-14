// Starting over as a new player. Engine-free and page-free.
//
// The morning writes its checkpoint when it closes. Wiping first, then closing, used to put that
// checkpoint on the fresh save. A close writes only for the player the scene opened for
// (`checkpointBelongsToPlayer`). New game also treats any saved section as a previous player
// (`hasPriorSave`), so a checkpoint that does get written is wiped before the next visit.
//
// The wipe is stored before play moves to the title. The shell reads the save as soon as the place
// is the title, and it does not wait. Moving first would show the title while the old save is still
// the one stored.
import type { SaveData } from './save.ts';

/** True when this device already has a player to replace. Any saved section counts, not only the run. */
export function hasPriorSave(save: Pick<SaveData, 'sections' | 'place' | 'look' | 'name'>): boolean {
    if (Object.keys(save.sections).length > 0) return true;
    return save.place !== null || save.look !== null || save.name !== null;
}

/** A scene may checkpoint only while the save is still the player it opened for. */
export function checkpointBelongsToPlayer(openedFor: string, playerNow: string): boolean {
    return openedFor === playerNow;
}

/**
 * Wipe, then leave. The open place's close runs after the fresh save is stored, and it must not
 * write the old visit back (`checkpointBelongsToPlayer`).
 */
export async function startOverAsNewPlayer(steps: {
    readonly wipe: () => Promise<unknown>;
    readonly closeMenu: () => void;
    readonly resetRun: () => Promise<void>;
    readonly leaveOpenPlace: () => Promise<void>;
}): Promise<void> {
    await steps.wipe();
    steps.closeMenu();
    await steps.resetRun();
    await steps.leaveOpenPlace();
}
