// A place's own sounds (the sound plan's BUILD-LIST 1.9): each visit lists its beds, each with where it is heard and
// how loud it sits, set from the bed's measured loudness (audio/game/sfx/index.json `lufs`) so that one place's beds
// together are about -40 LUFS on their bus when nobody speaks (a working number: about 6 dB over the very faint music).
// A bed fades in and out with the child's distance, so neighbouring places crossfade with no hard border; a bed tied to
// a state (the broken windmill, the mended one) glides to its new level over 2 s when the state changes. Beds play as
// sounds (the menu's Sounds volume) on the game clock, so they stop in the menu. Outdoor beds use the outdoors bus,
// which muffles indoors.
//
// The windmill's sounds follow its sails on screen (BUILD-LIST 1.11): its distant wobble plays while the sails wobble,
// before the fix, never after. Orin's clock clicks near the tower at an uneven pace before the fix, and stops after.
// The windmill is part of every visit's island, so its beds and Orin's clicks follow the windmill's own repair in
// every visit, not the visit's task: in Bea's visit after Mara's fix the mill hums near it and the clock is quiet.
// When the child jumps from one place to another (a respawn, a hand-placed step), the beds crossfade over 2 s rather
// than the walking glide of 0.5 s (the film listen-back heard a hard cut where a teleport moved the child 70 m).
import filesFile from '../../audio/game/sfx/index.json';
import { createRng } from '../core/sky/rng.ts';
import type { CuePlayer } from './cues.ts';
import type { LoopHandle, Sound } from './sound.ts';

/** One place's beds together, near, with nobody speaking (LUFS, on their bus). */
export const BEDS_TOGETHER_LUFS = -40;
/** A state's beds change over this long (the windmill mended; the bakery's oven warming). */
export const STATE_GLIDE_S = 2;
/** Orin's clock before the fix: a click every 1.5 to 3.5 s, full within 6 m of the tower, gone past 24 m. */
export const CLICK_GAP_S = [1.5, 3.5] as const;
export const CLICK_NEAR_M = 6;
export const CLICK_FAR_M = 24;
/** Beds glide this long to a new level while the child walks... */
export const WALK_GLIDE_S = 0.5;
/** ...and this long when the child moved further than JUMP_M in one tick (a respawn or a hand-placed step). */
export const JUMP_GLIDE_S = 2;
export const JUMP_M = 3;

export type BedState = 'broken' | 'fixed';
export interface BedSpec {
    readonly pool: string;
    /** How loud this bed sits when the child is near it (LUFS). */
    readonly level: number;
    readonly center: readonly [number, number];
    /** Full level within this many metres... */
    readonly radius: number;
    /** ...fading to nothing over this many more. */
    readonly fade: number;
    /** Plays only in this state of the place's repair; left out, it plays in both. */
    readonly when?: BedState;
    /** Whose repair `when` reads: the visit's own (left out), or the windmill's, which every visit's island shows. */
    readonly follows?: 'mill';
    readonly bus: 'outdoors' | 'beds';
}

// Where the morning visits are on the island (the movement world's metres, x and z).
const TOWN: readonly [number, number] = [-38, 4];
const MILL: readonly [number, number] = [-92, -48];
const SQUARE: readonly [number, number] = [-64, 5];

/** The windmill's own beds, the same in every visit: its distant wobble in town and its broken groan near it before the
 * fix, its smooth hum near it after (BUILD-LIST 1.9 and 1.11). */
const WINDMILL: readonly BedSpec[] = [
    { pool: 'windmill-wobble-distant-loop', level: -47, center: TOWN, radius: 34, fade: 14, when: 'broken', follows: 'mill', bus: 'outdoors' },
    { pool: 'mill-broken-loop', level: -40, center: MILL, radius: 14, fade: 16, when: 'broken', follows: 'mill', bus: 'outdoors' },
    { pool: 'mill-smooth-loop', level: -40, center: MILL, radius: 14, fade: 16, when: 'fixed', follows: 'mill', bus: 'outdoors' }
];

export const PLACE_BEDS: Readonly<Record<string, readonly BedSpec[]>> = {
    // Mara's windmill, the morning: the walk from the roost through town, then the mill (script part 6).
    'mill-morning': [
        { pool: 'town-morning-loop', level: -41, center: TOWN, radius: 34, fade: 14, bus: 'outdoors' },
        ...WINDMILL
    ],
    // Bea's scale, the morning: the square with the market open (script part 8), and the windmill wherever the child
    // walks near it (the visit can start on the mill's deck, where Mara's visit ended).
    'bea-weights': [
        { pool: 'town-morning-loop', level: -40, center: SQUARE, radius: 40, fade: 20, bus: 'outdoors' },
        ...WINDMILL
    ]
};

const FILES = (filesFile as { pools: Record<string, Array<{ f: string; lufs?: number }>> }).pools;
/** A bed file's measured loudness, from the import (index.json). */
export function bedLufs(pool: string, file: string): number | null {
    return FILES[pool]?.find((f) => f.f === file)?.lufs ?? null;
}

/** How near the child is to a bed: 1 within its radius, 0 past radius + fade, a smooth curve between. */
export function nearness(distance: number, radius: number, fade: number): number {
    if (distance <= radius) return 1;
    if (distance >= radius + fade) return 0;
    const t = (distance - radius) / fade;
    return 1 - t * t * (3 - 2 * t);
}

/** The gain that puts a bed file of `fileLufs` at its spec's level, times how near the child is. */
export function bedGain(spec: BedSpec, fileLufs: number, near = 1): number {
    return 10 ** ((spec.level - fileLufs) / 20) * near;
}

/** Loudness of beds played together, from each one's level (power sum, LUFS). */
export function together(levels: readonly number[]): number {
    return 10 * Math.log10(levels.reduce((sum, l) => sum + 10 ** (l / 10), 0));
}

export interface AmbienceOptions {
    readonly sound: Pick<Sound, 'loop'>;
    readonly cues: Pick<CuePlayer, 'urls' | 'play'>;
    readonly place: string;
    readonly seed: string | number;
    /** The clock tower's spot (x, z), for Orin's clicks; null where the tower isn't in the world. */
    readonly clockTower?: readonly [number, number] | null;
}

export interface Ambience {
    /**
     * Each tick: where the child is, whether the place is mended, the game seconds since the last tick, and whether
     * the windmill is mended (its beds and Orin's clicks follow it; left out, it is the place's own state).
     */
    update(x: number, z: number, state: BedState, dt: number, millState?: BedState): void;
    close(): void;
    report(): { readonly beds: ReadonlyArray<{ readonly pool: string; readonly file: string; readonly gain: number }>; readonly clicks: number };
}

export function createAmbience(o: AmbienceOptions): Ambience {
    const specs = PLACE_BEDS[o.place] ?? [];
    const rng = createRng(String(o.seed)).fork(`ambience/${o.place}`);
    interface Live { spec: BedSpec; file: string; lufs: number; handle: LoopHandle | null; starting: boolean; gain: number; closed: boolean }
    const live: Live[] = specs.map((spec) => {
        const files = FILES[spec.pool] ?? [];
        const pick = files[Math.floor(rng.float() * files.length)];
        return { spec, file: pick?.f ?? '', lufs: pick?.lufs ?? -23, handle: null, starting: false, gain: 0, closed: false };
    });
    let clickIn = rng.range(CLICK_GAP_S[0], CLICK_GAP_S[1]);
    let clicks = 0;
    let closed = false;
    let lastAt: readonly [number, number] | null = null;
    let jumpLeft = 0;

    function want(bed: Live, gain: number, glide: number): void {
        if (closed || bed.closed) return;
        if (Math.abs(gain - bed.gain) < 1e-4 && (bed.handle || bed.starting || gain === 0)) return;
        bed.gain = gain;
        if (bed.handle) { bed.handle.setGain(gain, glide); return; }
        if (gain <= 0 || bed.starting) return;
        // the built address carries a hash after the name ("03-town-t4-Ab12.ogg"): match the name's stem, never a neighbour
        const stem = (bed.file.split('/').pop() ?? '').replace(/\.ogg$/, '');
        const url = o.cues.urls(bed.spec.pool).find((u) => { const name = u.split('/').pop() ?? ''; return name === `${stem}.ogg` || name.startsWith(`${stem}-`); });
        if (!url) return;
        bed.starting = true;
        void o.sound.loop(url, 'sound', { bus: bed.spec.bus, gain: 0, what: `bed:${bed.spec.pool}`, fadeIn: 0.5 }).then((handle) => {
            bed.starting = false;
            if (!handle) return;
            if (closed || bed.closed) { handle.stop(0.3); return; }
            bed.handle = handle;
            handle.setGain(bed.gain, Math.max(1, glide));
        });
    }

    return {
        update(x, z, state, dt, millState = state) {
            // after a jump the crossfade keeps its end: later changes in it glide to the same moment
            if (lastAt !== null && Math.hypot(x - lastAt[0], z - lastAt[1]) > JUMP_M) jumpLeft = JUMP_GLIDE_S;
            else jumpLeft = Math.max(0, jumpLeft - dt);
            lastAt = [x, z];
            for (const bed of live) {
                const { spec } = bed;
                const near = nearness(Math.hypot(x - spec.center[0], z - spec.center[1]), spec.radius, spec.fade);
                const on = spec.when === undefined || spec.when === (spec.follows === 'mill' ? millState : state);
                const target = on ? bedGain(spec, bed.lufs, near) : 0;
                const changedState = (target === 0) !== (bed.gain === 0) && !on;
                want(bed, Math.round(target * 1e4) / 1e4, changedState || !on ? STATE_GLIDE_S : Math.max(WALK_GLIDE_S, jumpLeft));
            }
            if (millState === 'broken' && o.clockTower) {
                const d = Math.hypot(x - o.clockTower[0], z - o.clockTower[1]);
                clickIn -= dt;
                if (clickIn <= 0) {
                    clickIn = rng.range(CLICK_GAP_S[0], CLICK_GAP_S[1]);
                    const scale = nearness(d, CLICK_NEAR_M, CLICK_FAR_M - CLICK_NEAR_M);
                    if (scale > 0) { clicks++; void o.cues.play('orin-clock-click', { scale }); }
                }
            }
        },
        close() {
            closed = true;
            for (const bed of live) { bed.closed = true; bed.handle?.stop(1); bed.handle = null; }
        },
        report: () => ({ beds: live.filter((b) => b.gain > 0).map((b) => ({ pool: b.spec.pool, file: b.file, gain: b.gain })), clicks })
    };
}
