import type { Shell } from '../game/shell.ts';
import type { Sky } from '../world/sky/sky.ts';

/** What the run gives a part when it starts it. */
export interface PartRun {
    /** The part calls this once, when it is finished. The run saves and starts the next part. */
    finished(): void;
    /** True when the part opens from a save (Keep playing); false when it follows the part before it. */
    readonly resumed: boolean;
}

/** One part of the demo. Each lives in its own folder: src/parts/<id>/index.ts exports `part`. */
export interface Part {
    /** Its id in content/story/run.json. */
    readonly id: string;
    /** Called once at start-up: add the part's place(s), lines, voices and test hooks to the shell. */
    setUp(shell: Shell, sky: Sky): void | Promise<void>;
    /** The run starts the part. */
    start(run: PartRun): Promise<void>;
    /** The run stops the part early: Quit to the title, or a test jump. */
    stop(): Promise<void>;
}
