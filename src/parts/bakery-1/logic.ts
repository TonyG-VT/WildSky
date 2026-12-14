// Pure engine-free rules, world coordinates, greeting priority, and progression for Part 5 (bakery-1).
// Covers:
// - 5.01-5.03 during the hunt (with strict roof priority: 5.03 ahead of generic followers 5.02)
// - 5.04 at Plum's bakery after all ten Gearlings are home and the big bell has rung
// - Cold oven & waiting buns inspection (both outside at the bread window and inside at bakery.oven-front)
// - Uphill walk following Tassel toward Mara's windmill, Mara's 3.13 call + sail pin, and hand-off to mill-1
import { hasArrived, type NextPlace } from '../../core/next-place.ts';
import type { BakeryLineId } from './lines.ts';
import type { BakeryHuntState, BakerySave, BakeryStage, SavedSpot } from './state.ts';

export type Vec3 = readonly [number, number, number];

/** Authored world coordinates in Highwind Haven's metre frame (from layout.json & bakery-v33.glb). */
export const BAKERY_SPOTS = {
    /** Approach on the village lane just east of Plum's yard, facing west toward the yard gate and bread window. */
    approach: { pos: [-12.4, 0.03, 2.2] as Vec3, yaw: -76 },
    /** Bakery yard gate opening from the roost side. */
    yardGate: { pos: [-17.2, 0.03, 0.0] as Vec3, yaw: -90 },
    /** In front of Plum's bread window, facing Plum. */
    shopFront: { pos: [-18.2, 0.03, 3.95] as Vec3, yaw: -90, radius: 3.0 },
    /** Where Plum stands by his bread window in the yard, facing east toward the yard and roost. */
    plum: { pos: [-19.6, 0.03, 3.95] as Vec3, yaw: 90 },
    /** Outside the open bakery door, on its step. */
    doorOut: { pos: [-20.35, 0.15, 0.35] as Vec3, yaw: -90 },
    /** Inside the bakery past the open door swing. */
    inside: { pos: [-22.84, 0.15, 0.35] as Vec3, yaw: -90 },
    /** Inside the bakery in front of the cold stone oven. */
    ovenFront: { pos: [-26.8, 0.15, 2.6] as Vec3, yaw: -90 },
    /** Centre of the cold stone hearth opening inside the bakery. */
    ovenHearth: { pos: [-28.05, 1.02, 3.55] as Vec3 },
    /** Top of Plum's flour worktable inside the bakery (bakery_inside_benchflour top y = 0.95). */
    worktableBuns: { pos: [-24.45, 0.95, 4.35] as Vec3 },
    /** Foot of the climbable trellis on the north-east corner of the bakery. */
    trellisFoot: { pos: [-20.37, 0.03, -2.6] as Vec3, yaw: -90 },
    /** Top of the trellis on Plum's stone roof. */
    roof: { pos: [-21.25, 3.611, -2.6] as Vec3, yaw: -90 },
    /** Top of Plum's chimney where the dark thread from the windmill terminates (chimney_top). */
    chimneyTop: { pos: [-25.6, 8.64, 3.77] as Vec3 },
    /** High tie point on Mara's windmill tower where the dark thread to the bakery begins. */
    millThreadOrigin: { pos: [-84.5, 24.4, -45.5] as Vec3 },
    /** Mara's vantage on the windmill scaffold deck while holding/pinning the sail before coming down (facing SE down the hill trail). */
    maraScaffold: { pos: [-93.2, 15.0, -46.3] as Vec3, yaw: 52 },
    /** Part 6 (mill-1) hand-off spot at the foot of Mara's windmill scaffold (from content/story/run.json). */
    millScaffoldFoot: { pos: [-95.2, 11.9422, -48.0] as Vec3, yaw: 90, radius: 4.0 }
} as const;

/** Distances (in metres) governing triggers and hysteresis. */
export const BAKERY_RADII = {
    /** Horizontal distance from Plum's stand to trigger a shop greeting at ground level. */
    plumGreet: 4.6,
    /** Horizontal distance the child must move away from Plum before a later state can greet again. */
    plumLeave: 7.0,
    /** Maximum vertical offset from Plum's ground plane so climbing onto the 3.61 m roof never triggers ground speech. */
    plumMaxHeightDiff: 1.8,
    /** Distance from bakery.oven-front to register direct cold-oven inspection inside the shop. */
    coldOven: 3.4,
    /** Horizontal distance from mill.scaffold-foot where Mara spots the child climbing the hill and calls 3.13. */
    maraCall: 26.0,
    /** Minimum elevation (or closer fallback distance) so Mara calls as the child climbs the hill trail. */
    maraCallMinY: 2.2,
    maraCallCloseFallback: 15.0,
    /** Minimum horizontal movement before writing a mid-walk safe-position checkpoint. */
    safeCheckpointStep: 5.0
} as const;

export const BAKERY_SHOP_NEXT_PLACE: NextPlace = {
    id: 'bakery-1',
    label: "Part 5. Plum's bakery",
    pos: [...BAKERY_SPOTS.shopFront.pos],
    radius: BAKERY_SPOTS.shopFront.radius,
    yaw: BAKERY_SPOTS.shopFront.yaw
};

export const MILL_HANDOFF_NEXT_PLACE: NextPlace = {
    id: 'mill-1',
    label: 'Part 6. Mara\'s windmill, visit 1: the morning',
    pos: [...BAKERY_SPOTS.millScaffoldFoot.pos],
    radius: BAKERY_SPOTS.millScaffoldFoot.radius,
    yaw: BAKERY_SPOTS.millScaffoldFoot.yaw
};

export function horizDist(a: Vec3, b: Vec3): number {
    return Math.hypot(a[0] - b[0], a[2] - b[2]);
}

/** True when the child is inside Plum's ground-floor bakery room (not up on the roof). */
export function isInsideBakery(pos: Vec3): boolean {
    const [x, y, z] = pos;
    return x >= -29.4 && x <= -20.9 && z >= -0.7 && z <= 6.5 && y >= -0.3 && y < 2.2;
}

/** True when the child is on Plum's roof (at the top of the trellis, y ~ 3.61 m). */
export function isOnBakeryRoof(pos: Vec3): boolean {
    const [x, y, z] = pos;
    return y >= 2.8 && x >= -26.0 && x <= -19.5 && z >= -5.5 && z <= 0.5;
}

/**
 * True when the child is close enough to Plum at ground level to hear his greeting:
 * either near his bread window in the yard, or inside the bakery shop on the ground floor.
 * Explicitly false while climbing or standing on the roof.
 */
export function isNearPlum(pos: Vec3): boolean {
    if (Math.abs(pos[1] - BAKERY_SPOTS.plum.pos[1]) > BAKERY_RADII.plumMaxHeightDiff) return false;
    if (horizDist(pos, BAKERY_SPOTS.plum.pos) <= BAKERY_RADII.plumGreet) return true;
    return isInsideBakery(pos);
}

/** True when the child has walked clearly away from Plum's yard and shop. */
export function isFarFromPlum(pos: Vec3): boolean {
    if (isInsideBakery(pos)) return false;
    return horizDist(pos, BAKERY_SPOTS.plum.pos) >= BAKERY_RADII.plumLeave;
}

/** True when the child is inside the bakery looking at the cold stone oven and waiting buns. */
export function isNearColdOven(pos: Vec3): boolean {
    if (!isInsideBakery(pos)) return false;
    return horizDist(pos, BAKERY_SPOTS.ovenFront.pos) <= BAKERY_RADII.coldOven;
}

/** True when the child is heading up the hill in clear view of Mara on the windmill scaffold. */
export function isNearMaraCall(pos: Vec3): boolean {
    const d = horizDist(pos, BAKERY_SPOTS.millScaffoldFoot.pos);
    if (d <= BAKERY_RADII.maraCallCloseFallback) return true;
    return d <= BAKERY_RADII.maraCall && pos[1] >= BAKERY_RADII.maraCallMinY;
}

/** True when the child has reached the grounded hand-off spot at Mara's windmill scaffold foot. */
export function isAtMillHandoff(pos: Vec3, grounded: boolean, mode?: string): boolean {
    if (!grounded) return false;
    return hasArrived(MILL_HANDOFF_NEXT_PLACE, pos[0], pos[1], pos[2], mode);
}

/**
 * Selects which single Plum greeting should play on approach, enforcing the play order's priority:
 * 1. After the roost's big bell (allHome) -> 5.04 (`plum.after.01`)
 * 2. Both roof Gearlings down (roofCleared) -> 5.03 (`plum.roof.01`) — takes priority over generic followers 5.02!
 * 3. Gearlings following (followers > 0, roof not yet cleared) -> 5.02 (`plum.followers.01`)
 * 4. Before any finds (followers === 0, !roofCleared, !allHome) -> 5.01 (`plum.alone.01`)
 * Each state plays at most once.
 */
export function selectPlumGreeting(
    hunt: BakeryHuntState,
    heard: readonly BakeryLineId[]
): Exclude<BakeryLineId, 'mara.after.01'> | null {
    if (hunt.allHome) {
        return heard.includes('plum.after.01') ? null : 'plum.after.01';
    }
    if (hunt.roofCleared) {
        return heard.includes('plum.roof.01') ? null : 'plum.roof.01';
    }
    if (hunt.followers > 0) {
        return heard.includes('plum.followers.01') ? null : 'plum.followers.01';
    }
    return heard.includes('plum.alone.01') ? null : 'plum.alone.01';
}

/** The shared NextPlace marker (small map star + Tassel lead target) for Part 5's current stage. */
export function nextPlaceForStage(stage: BakeryStage): NextPlace | null {
    if (stage === 'approach') return BAKERY_SHOP_NEXT_PLACE;
    if (stage === 'done') return null;
    return MILL_HANDOFF_NEXT_PLACE;
}

/**
 * Computes where to place the child when Part 5 (`bakery-1`) starts:
 * - On reload (`resumed === true`), restores `save.lastSafe` if available, else the stage's natural spot.
 * - On fresh entry, if the child is already standing on safe ground between the roost and the bakery
 *   (continuous walk from Part 4), keeps their live position so there is no jump; otherwise starts
 *   on the village shop approach facing Plum's bakery.
 */
export function startPoseForBakery(
    save: BakerySave,
    resumed: boolean,
    livePose: { readonly position: Vec3; readonly facing: number; readonly grounded: boolean } | null
): SavedSpot {
    if (resumed && save.lastSafe) {
        return save.lastSafe;
    }
    if (resumed) {
        if (save.stage === 'plum-greeted' || save.stage === 'uphill') {
            return { position: [...BAKERY_SPOTS.shopFront.pos], facing: BAKERY_SPOTS.shopFront.yaw };
        }
        if (save.stage === 'mara-called') {
            return { position: [-82.8, 7.6, -37.4], facing: -52 };
        }
    }
    if (!resumed && livePose && livePose.grounded) {
        const [x, y, z] = livePose.position;
        const onRoostToBakeryWalk = x >= -26 && x <= 8 && z >= -10 && z <= 12 && y >= -0.5 && y <= 2.0;
        if (onRoostToBakeryWalk) {
            return { position: [x, y, z], facing: livePose.facing };
        }
    }
    return {
        position: [...BAKERY_SPOTS.approach.pos],
        facing: BAKERY_SPOTS.approach.yaw
    };
}

export interface StepInput {
    /** True when Part 5 itself is the active story part; false when running as hunt background observer in Parts 3-4. */
    readonly partActive: boolean;
    readonly pos: Vec3;
    readonly facing: number;
    readonly grounded: boolean;
    readonly mode?: string;
    readonly hunt: BakeryHuntState;
    readonly speaking: boolean;
    /** Whether the child was already inside Plum's greeting zone on the previous step (enforces one greeting per approach). */
    readonly wasNearPlum: boolean;
    /** Whether a higher-priority state arrived since the last greeting (unlocks greeting even if still nearby). */
    readonly stateChanged: boolean;
}

export interface StepOutput {
    readonly save: BakerySave;
    readonly speak: BakeryLineId | null;
    readonly wasNearPlum: boolean;
    readonly shouldFinish: boolean;
    readonly shouldCheckpoint: boolean;
}

/**
 * Pure per-tick state transition for both hunt encounters (5.01-5.03) and Part 5's post-bell sequence (5.04 -> 3.13 -> handoff).
 */
export function stepBakery(current: BakerySave, input: StepInput): StepOutput {
    let save = current;
    let speak: BakeryLineId | null = null;
    let shouldFinish = false;
    let shouldCheckpoint = false;

    const nearPlum = isNearPlum(input.pos);
    const farFromPlum = isFarFromPlum(input.pos);
    let nextWasNear = input.wasNearPlum;

    if (farFromPlum) {
        nextWasNear = false;
    }

    // Track cold oven inspection when walking inside the bakery (works both during hunt and in Part 5).
    if (!save.ovenSeen && isNearColdOven(input.pos)) {
        save = { ...save, ovenSeen: true };
        shouldCheckpoint = true;
    }

    // Determine effective hunt state: while Part 5 itself is active, all ten Gearlings are home after the bell.
    const effectiveHunt: BakeryHuntState = input.partActive
        ? { followers: input.hunt.followers, roofCleared: true, allHome: true }
        : input.hunt;

    // 1. Plum greeting trigger (5.01-5.03 during hunt, 5.04 in Part 5 after the bell).
    const canGreetNow = nearPlum && (!input.wasNearPlum || input.stateChanged);
    if (canGreetNow && !input.speaking) {
        const line = selectPlumGreeting(effectiveHunt, save.heard);
        if (line !== null) {
            speak = line;
            nextWasNear = true;
            const heard = [...save.heard, line];
            let stage = save.stage;
            if (line === 'plum.after.01' && stage === 'approach') {
                stage = 'plum-greeted';
            }
            save = { ...save, heard, stage };
            shouldCheckpoint = true;
        }
    }
    if (nearPlum) nextWasNear = true;

    // 2. Post-bell progression in Part 5 only.
    if (input.partActive) {
        // Once Plum has greeted with 5.04 and the child leaves the bakery yard toward town/hill, enter 'uphill'.
        if (save.stage === 'plum-greeted' && farFromPlum) {
            save = { ...save, stage: 'uphill' };
            shouldCheckpoint = true;
        }

        // Uphill Mara call (3.13) once the child has heard Plum's 5.04 and climbs toward the windmill.
        const readyForMara =
            save.stage === 'plum-greeted' ||
            save.stage === 'uphill';
        if (
            readyForMara &&
            !speak &&
            !input.speaking &&
            !save.heard.includes('mara.after.01') &&
            isNearMaraCall(input.pos)
        ) {
            speak = 'mara.after.01';
            save = {
                ...save,
                stage: 'mara-called',
                heard: [...save.heard, 'mara.after.01'],
                sailPinned: true
            };
            shouldCheckpoint = true;
        }

        // Handoff at mill.scaffold-foot once grounded, after 5.04 and 3.13 have played and speech is clear.
        if (
            save.stage === 'mara-called' &&
            !speak &&
            !input.speaking &&
            isAtMillHandoff(input.pos, input.grounded, input.mode)
        ) {
            save = { ...save, stage: 'done' };
            shouldFinish = true;
            shouldCheckpoint = true;
        }

        // Update safe position checkpoint when grounded and moved significantly since last saved spot.
        if (input.grounded && save.stage !== 'done') {
            const movedEnough = !save.lastSafe || horizDist(input.pos, save.lastSafe.position) >= BAKERY_RADII.safeCheckpointStep;
            if (movedEnough || shouldCheckpoint) {
                save = {
                    ...save,
                    lastSafe: {
                        position: [input.pos[0], input.pos[1], input.pos[2]],
                        facing: input.facing
                    }
                };
                shouldCheckpoint = true;
            }
        }
    }

    return {
        save,
        speak,
        wasNearPlum: nextWasNear,
        shouldFinish,
        shouldCheckpoint
    };
}

/** Computes a gentle sagging catenary point along the dark thread from the windmill to Plum's chimney. */
export function darkThreadPoint(from: Vec3, to: Vec3, u: number, sagMetres = 2.4): Vec3 {
    if (u <= 0) return [from[0], from[1], from[2]];
    if (u >= 1) return [to[0], to[1], to[2]];
    const sag = 4 * u * (1 - u) * sagMetres;
    return [
        from[0] + (to[0] - from[0]) * u,
        from[1] + (to[1] - from[1]) * u - sag,
        from[2] + (to[2] - from[2]) * u
    ];
}
