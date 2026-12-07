// Walk-in places, behind the loading cover (engine proof 3, engine-tests/walkin-device/RESULTS.md and
// WARMUP-PLAN.md). A walk-in shows the player things nothing drew before: its room (hidden from the street),
// its walls faded and its roof lifted while the camera is inside, its indoor light. PlayCanvas 2.24 builds a
// WebGPU pipeline the first time each mesh is drawn in each state, on the spot, so with a cold cache the first
// sight of a room stalls the picture for a second or two. Small proxy spheres (warmup.ts) don't cover it: a
// pipeline also depends on the mesh's own vertex layout and on every pass it is drawn in (shadows, the camera
// frame's passes). So each state a walk-in can be seen in is rehearsed with the real meshes: the place is put in
// that state, the camera where that state is seen from, and frames are drawn until they come quickly again.
// Then the place goes back as it was. Only the stage (or a test page) calls this, behind a cover.
import type { Frames } from './frame.ts';

export interface Rehearsal {
    /** For the report: which place and state ("bakery: inside"). */
    readonly name: string;
    /** Puts the scene in this state, the camera where it is seen from. */
    enter(): void;
    /** Puts the scene back as it was. */
    leave(): void;
}

export interface RehearsalReport {
    readonly name: string;
    readonly frames: number;
    readonly ms: number;
    /** The slowest frame while it was drawn, in ms (what the player would have seen as a stall). */
    readonly slowestFrameMs: number;
    /** True when frames came quickly again before the limits. */
    readonly settled: boolean;
}

export interface RehearseOptions {
    /** A frame under this many ms counts as quick. */
    readonly quickMs?: number;
    /** This many quick frames in a row end a state. */
    readonly quickFrames?: number;
    readonly minFrames?: number;
    readonly maxFrames?: number;
    /** Give up on a state after this many ms, so a slow chip never keeps the cover up for minutes. */
    readonly maxMs?: number;
    /** The page's time in ms (performance.now). */
    readonly now: () => number;
}

/** Draws every state once behind the cover, one after another, and puts each back. */
export async function rehearse(frames: Frames, states: readonly Rehearsal[], options: RehearseOptions): Promise<RehearsalReport[]> {
    const quickMs = options.quickMs ?? 34;
    const quickFrames = options.quickFrames ?? 3;
    const minFrames = options.minFrames ?? 4;
    const maxFrames = options.maxFrames ?? 600;
    const maxMs = options.maxMs ?? 15_000;
    const reports: RehearsalReport[] = [];
    for (const state of states) {
        state.enter();
        const start = options.now();
        let last = start, count = 0, quick = 0, slowest = 0, settled = false;
        try {
            while (true) {
                await frames.nextFrame();
                const now = options.now();
                const took = now - last;
                last = now;
                count++;
                // timed from enter(), so the first frame (where this state's pipelines are built) counts too
                slowest = Math.max(slowest, took);
                quick = took < quickMs ? quick + 1 : 0;
                settled = count >= minFrames && quick >= quickFrames;
                if (settled || count >= maxFrames || now - start >= maxMs) break;
            }
        } finally {
            state.leave();
        }
        reports.push({ name: state.name, frames: count, ms: Math.round(options.now() - start), slowestFrameMs: Math.round(slowest), settled });
    }
    return reports;
}
