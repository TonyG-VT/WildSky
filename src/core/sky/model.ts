// The sky's state and its controls, in plain code: one control for each part, as the job asks.
//
//   the time of day    0 dawn to 1 day; set, glided, or following the docking (dawn turns to day as the ferry docks)
//   the cloud sea      its drift: how fast the clouds flow along the wind, metres a second (0 still)
//   the far islands    their veil: how thickly cloud hangs round them, 0 clear to 1 hidden
//   each thread        its slack: 0 taut and healthy (lit, beads gliding) to 1 slack and drifted (dark, sagging, tangled)
//
// Every control moves on the game clock (game milliseconds handed in) and glides, so nothing snaps on screen.
// The engine side (src/world/sky/) asks `frame(nowMs)` each frame and only draws what it says.
import { checkCloudSea, CLOUD_SEA, driftOffset, MAX_FALLS, type CloudSeaState, type FallSpot } from './cloud-sea.ts';
import { daylightAt, dockingDaylight, TimeOfDay, type Daylight, type DockingDaylightOptions } from './daylight.ts';
import { Glide } from './glide.ts';
import type { FarIsland } from './islands.ts';
import { FALL, fallColumn, farIslands, HAVEN, THREAD_PLAN, threadSpecs, type FallRoom, type IslandOutline, type ThreadPlan } from './layout.ts';
import { threadLight, type ThreadSpec } from './threads.ts';

export type SkyTier = 'high' | 'low';

export interface SkyModelOptions {
    readonly tier?: SkyTier;
    /** The time of day to start at (default 1, day). */
    readonly timeOfDay?: number;
    /** The cloud sea's level, wind and drift (default the stand-in's). */
    readonly cloudSea?: Partial<Omit<CloudSeaState, 'falls'>>;
    /** The far islands' veil to start at (default 0.5). */
    readonly veil?: number;
    /** The room for the windmill's fall (default the stand-in's; null for none). */
    readonly fall?: FallRoom | null;
    readonly threads?: readonly ThreadPlan[];
    readonly haven?: IslandOutline;
}

/** One frame of the sky, everything the drawing needs. */
export interface SkyFrame {
    readonly nowMs: number;
    readonly timeSec: number;
    readonly timeOfDay: number;
    readonly light: Daylight;
    readonly cloudSea: CloudSeaState;
    /** How far the clouds have flowed (x, z metres): the drawing subtracts it from world places. */
    readonly cloudOffset: readonly [number, number];
    readonly veil: number;
    /** Each thread as it is this frame (its slack included) and how lit it is (1 taut, 0 out). */
    readonly threads: ReadonlyArray<{ readonly spec: ThreadSpec; readonly light: number }>;
}

/** What the sky's controls are set to, for the test hooks and the grown-ups' checks. */
export interface SkyState {
    readonly tier: SkyTier;
    readonly timeOfDay: number;
    readonly timeOfDayTarget: number;
    readonly followingDocking: boolean;
    readonly drift: number;
    readonly veil: number;
    readonly slack: Readonly<Record<string, number>>;
    readonly islands: number;
    readonly threads: number;
    readonly falls: number;
}

export class SkyModel {
    readonly tier: SkyTier;
    readonly islands: readonly FarIsland[];
    readonly haven: IslandOutline;
    readonly fall: FallRoom | null;
    private readonly time: TimeOfDay;
    private docking: { readonly progress: () => number; readonly options: DockingDaylightOptions } | null = null;
    private sea: CloudSeaState;
    private driftFromMs = 0;
    private driftBase: readonly [number, number] = [0, 0];
    private readonly veil: Glide;
    private readonly specs: ThreadSpec[];
    private readonly slack = new Map<string, Glide>();

    constructor(options: SkyModelOptions = {}) {
        this.tier = options.tier ?? 'high';
        this.fall = options.fall === undefined ? FALL : options.fall;
        this.haven = options.haven ?? HAVEN;
        this.islands = farIslands(this.tier, this.fall ?? FALL);
        this.time = new TimeOfDay(options.timeOfDay ?? 1);
        const falls: FallSpot[] = this.fall
            ? [{ x: this.fall.sea[0], z: this.fall.sea[2], radius: this.fall.splashRadius, strength: this.fall.splashStrength }]
            : [];
        this.sea = { ...CLOUD_SEA, ...options.cloudSea, falls };
        checkCloudSea(this.sea);
        this.veil = new Glide(options.veil ?? 0.5);
        this.specs = threadSpecs(this.islands, options.threads ?? THREAD_PLAN, this.haven, this.sea.level, this.fall ? [fallColumn(this.fall)] : []);
        for (const s of this.specs) this.slack.set(s.id, new Glide(s.slack));
    }

    // ---------------------------------------------------------------------------------- the time of day

    /** Sets the time of day at once (0 dawn, 1 day), and stops following the docking. */
    setTimeOfDay(value: number): void {
        this.docking = null;
        this.time.set(value);
    }

    /** Glides the time of day to `value` over `seconds` of game time, and stops following the docking. */
    glideTimeOfDay(value: number, seconds: number, nowMs: number): void {
        if (this.docking) this.time.set(this.timeOfDayAt(nowMs));
        this.docking = null;
        this.time.glideTo(value, seconds, nowMs);
    }

    /**
     * Dawn turns to day as the ferry docks: from now on the time of day follows `progress` (0 setting off, 1
     * tied up), whoever moves the ferry. Pass null to stop following (the time of day stays where it got to).
     */
    followDocking(progress: (() => number) | null, options: DockingDaylightOptions = {}, nowMs = 0): void {
        if (progress === null) {
            if (this.docking) this.time.set(this.timeOfDayAt(nowMs));
            this.docking = null;
            return;
        }
        this.docking = { progress, options };
    }

    timeOfDayAt(nowMs: number): number {
        if (this.docking) {
            const p = this.docking.progress();
            return dockingDaylight(Number.isFinite(p) ? p : 0, this.docking.options);
        }
        return this.time.valueAt(nowMs);
    }

    // ------------------------------------------------------------------------------------ the cloud sea

    /** The cloud sea's drift, metres a second along the wind. Changing it never moves a cloud, only its speed. */
    setDrift(metresPerSecond: number, nowMs: number): void {
        if (!Number.isFinite(metresPerSecond) || metresPerSecond < 0) throw new Error(`cloud sea: drift must be 0 or more, got ${metresPerSecond}`);
        this.driftBase = this.cloudOffsetAt(nowMs);
        this.driftFromMs = nowMs;
        this.sea = { ...this.sea, drift: metresPerSecond };
    }

    cloudOffsetAt(nowMs: number): readonly [number, number] {
        const d = driftOffset(this.sea, (nowMs - this.driftFromMs) / 1000);
        return [this.driftBase[0] + d[0], this.driftBase[1] + d[1]];
    }

    /** Puts where a fall meets the cloud sea (the windmill's piece calls this when its fall is placed). */
    setFalls(falls: readonly FallSpot[]): void {
        if (falls.length > MAX_FALLS) throw new Error(`cloud sea: at most ${MAX_FALLS} falls`);
        const next = { ...this.sea, falls: [...falls] };
        checkCloudSea(next);
        this.sea = next;
    }

    // ----------------------------------------------------------------------------------- the far islands

    /** How thickly cloud veils the far islands, 0 clear to 1 hidden; glides over `seconds` (0: at once). */
    setVeil(value: number, seconds = 0, nowMs = 0): void {
        if (seconds > 0) this.veil.glideTo(value, seconds, nowMs);
        else this.veil.set(value);
    }

    // --------------------------------------------------------------------------------------- the threads

    threadIds(): string[] {
        return this.specs.map((s) => s.id);
    }

    /** A thread's slack, 0 taut and healthy to 1 slack and drifted; glides over `seconds` (0: at once). */
    setSlack(id: string, value: number, seconds = 0, nowMs = 0): void {
        const g = this.slack.get(id);
        if (!g) throw new Error(`threads: no thread called "${id}"`);
        if (seconds > 0) g.glideTo(value, seconds, nowMs);
        else g.set(value);
    }

    slackAt(id: string, nowMs: number): number {
        const g = this.slack.get(id);
        if (!g) throw new Error(`threads: no thread called "${id}"`);
        return g.valueAt(nowMs);
    }

    // --------------------------------------------------------------------------------------- each frame

    frame(nowMs: number): SkyFrame {
        const timeOfDay = this.timeOfDayAt(nowMs);
        return {
            nowMs,
            timeSec: nowMs / 1000,
            timeOfDay,
            light: daylightAt(timeOfDay),
            cloudSea: this.sea,
            cloudOffset: this.cloudOffsetAt(nowMs),
            veil: this.veil.valueAt(nowMs),
            threads: this.specs.map((s) => {
                const slack = this.slack.get(s.id)!.valueAt(nowMs);
                return { spec: { ...s, slack }, light: threadLight(slack) };
            })
        };
    }

    state(nowMs: number): SkyState {
        const slack: Record<string, number> = {};
        for (const [id, g] of this.slack) slack[id] = g.valueAt(nowMs);
        return {
            tier: this.tier,
            timeOfDay: this.timeOfDayAt(nowMs),
            timeOfDayTarget: this.docking ? 1 : this.time.target(),
            followingDocking: this.docking !== null,
            drift: this.sea.drift,
            veil: this.veil.valueAt(nowMs),
            slack,
            islands: this.islands.length,
            threads: this.specs.length,
            falls: this.sea.falls.length
        };
    }
}
