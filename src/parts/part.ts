import { createAttemptRules, createInterruptionRules, createLessonSave, createRoostRules } from '../../packages/gearling-lessons/src/index.ts';
import { checkpoint } from '../game/save.ts';
import type { SaveKeeper } from '../core/keeper.ts';
import type { StoryIsland } from '../game/morning/story.ts';
import type { Shell } from '../game/shell.ts';
import type { Sky } from '../world/sky/sky.ts';

/** What the run gives a part when it starts it. */
export interface PartRun {
    /** The part calls this when it is finished. Resolves to false when advancing did not happen so the part can try again. */
    finished(): void | Promise<boolean>;
    /** True when the part opens from a save (Keep playing); false when it follows the part before it. */
    readonly resumed: boolean;
    /** Natural transition within the same run, without a jump or reload. */
    readonly continued?: boolean;
}

/** One part of the demo. Each lives in its own folder: src/parts/<id>/index.ts exports `part`. */
export interface Part {
    /** Its id in content/story/run.json. */
    readonly id: string;
    /** True when this part sets its own stops via src/core/next-place.ts while running (e.g. morning visits). */
    readonly ownsNextPlace?: boolean;
    /** Called once at start-up: add the part's place(s), lines, voices and test hooks to the shell. */
    setUp(shell: Shell, sky: Sky, island?: StoryIsland): void | Promise<void>;
    /** The run starts the part. */
    start(run: PartRun): Promise<void>;
    /** The run stops the part on every exit (normal finish, Quit to the title, or a test jump). Must be safe if already finished. */
    stop(): Promise<void>;
}

// The package serialises edits by sink identity. One sink and one copy of the
// pending moves per player, even when the child walks away and back.
function openLessons(save: SaveKeeper) {
    const player = save.current().player;
    const sink = createLessonSave({
        section: key => save.section(key),
        async setSection(key, value) {
            if (save.current().player !== player) throw new Error('lesson belongs to previous player');
            await checkpoint(save, key, value);
        }
    });
    return {
        player, sink, attempts: createAttemptRules(sink),
        moves: createInterruptionRules(sink), roost: createRoostRules(sink)
    };
}

const sessions = new WeakMap<SaveKeeper, ReturnType<typeof openLessons>>();
export function lessonSession(save: SaveKeeper) {
    let session = sessions.get(save);
    if (!session || session.player !== save.current().player) {
        session = openLessons(save);
        sessions.set(save, session);
    }
    return session;
}
