// Pure, engine-free state machine and save contract for Part 3 (Through town) and its shared
// town encounters supplied to Parts 2 (way-in), 4 (roost), and 5 (bakery-1).
// Zero DOM, zero PlayCanvas, zero wall-clock timers.
import type { NextPlace } from '../../core/next-place.ts';

export const TOWN_SAVE_SECTION = 'town';
export const TOWN_SAVE_VERSION = 1;

export type Point3 = readonly [number, number, number];
export type TownEncounterPhase = 'before-finds' | 'with-followers' | 'all-home';

/** Authored island marks from art/3d/greybox/layout.json & content/story/run.json. */
export const TOWN_SPOTS = {
    wayBankFoot: [5.5673, -0.002, 13] as Point3,
    roostFront: [0, 0.0122, 1.8] as Point3,
    roostRafi: [2.6, 0.0122, 0.6] as Point3,
    roostRadius: 3.5,
    bankFootRadius: 3.5,
    orin: [-80.45, 0, 10.95] as Point3,
    clockTowerLook: [-83.5, 13.8, -18.0] as Point3,
    bea: [-62.75, 0, 3.66] as Point3,
    scaleFront: [-64, 0, 5.2] as Point3,
    hillPath: [-73.2, 5.7546, -29.6] as Point3,
    millCenter: [-86, 12, -48] as Point3,
    millScaffoldFoot: [-95.2, 11.9422, -48] as Point3,
    /** Upper scaffold open south bay (between center post z=-48 and south post z=-45.6), on a grounded 0.42 m work-step. */
    millMara: [-93.55, 18.42, -46.85] as Point3,
} as const;

export const TOWN_RADII = {
    orinEnter: 7.5,
    orinLeave: 10.5,
    beaEnter: 7.2,
    beaLeave: 10.0,
    scaffoldFootEnter: 14.5,
    scaffoldHillEnter: 26.0,
    scaffoldHillMinY: 7.2,
    hillPathEnter: 7.5,
    scaffoldFootLeave: 20.0,
    scaffoldHillLeave: 32.0,
    scaffoldLeaveMaxY: 5.2,
    maraAfterEnter: 16.0,
} as const;

/** Angle in degrees from start to target (matching walk.ts convention). */
export function facingBetween(from: Point3, to: Point3): number {
    return (Math.atan2(to[0] - from[0], to[2] - from[2]) * 180) / Math.PI;
}

export const TOWN_START_FACING = facingBetween(TOWN_SPOTS.wayBankFoot, TOWN_SPOTS.roostFront);

export interface TownResumePose {
    readonly position: Point3;
    readonly facing: number;
}

export interface TownSave {
    readonly v: 1;
    readonly hillExchangeDone: boolean;
    readonly scaffoldSoloCount: number;
    readonly scaffoldAfterDone: boolean;
    readonly orin: {
        readonly alone: boolean;
        readonly followers: boolean;
        readonly after: boolean;
    };
    readonly bea: {
        readonly alonePrompted: boolean;
        readonly aloneAnswered: boolean;
        readonly followers: boolean;
        readonly after: boolean;
    };
    /** Plain JSON (never undefined): last safe standing spot while mid-Part 3, or null when finished/fresh. */
    readonly resumePose: TownResumePose | null;
}

export interface TownWorldContext {
    /** True when walking from the bank with Rafi during Part 3. */
    readonly withRafi: boolean;
    /** True when the child already met Rafi at the bank; false on early solo detour straight from the dock. */
    readonly metRafiAtBank: boolean;
    /** Number of rescued Gearlings currently following the child. */
    readonly followers: number;
    /** True once all ten Gearlings are back home and the roost bell has rung. */
    readonly allHome: boolean;
    /** True once Mara's windmill has been repaired (Part 6 done / post-ending explore). */
    readonly millFixed: boolean;
}

export const DEFAULT_TOWN_CONTEXT: TownWorldContext = {
    withRafi: true,
    metRafiAtBank: true,
    followers: 0,
    allHome: false,
    millFixed: false,
};

export function freshTownSave(): TownSave {
    return {
        v: TOWN_SAVE_VERSION,
        hillExchangeDone: false,
        scaffoldSoloCount: 0,
        scaffoldAfterDone: false,
        orin: { alone: false, followers: false, after: false },
        bea: { alonePrompted: false, aloneAnswered: false, followers: false, after: false },
        resumePose: null,
    };
}

function asBool(value: unknown): boolean {
    return value === true;
}

function asNonNegInt(value: unknown): number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}

function asResumePose(raw: unknown): TownResumePose | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    const pos = obj['position'];
    const facing = obj['facing'];
    if (
        !Array.isArray(pos) ||
        pos.length !== 3 ||
        !pos.every((n) => typeof n === 'number' && Number.isFinite(n)) ||
        typeof facing !== 'number' ||
        !Number.isFinite(facing)
    ) {
        return null;
    }
    return {
        position: [pos[0] as number, pos[1] as number, pos[2] as number],
        facing,
    };
}

/** Parses and normalizes saved `sections.town` data safely, falling back to a fresh record on invalid input. */
export function parseTownSave(raw: unknown): TownSave {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return freshTownSave();
    const obj = raw as Record<string, unknown>;
    if (obj['v'] !== TOWN_SAVE_VERSION) return freshTownSave();
    const orin = obj['orin'] && typeof obj['orin'] === 'object' && !Array.isArray(obj['orin'])
        ? (obj['orin'] as Record<string, unknown>)
        : {};
    const bea = obj['bea'] && typeof obj['bea'] === 'object' && !Array.isArray(obj['bea'])
        ? (obj['bea'] as Record<string, unknown>)
        : {};
    const aloneAnswered = asBool(bea['aloneAnswered']);
    return {
        v: TOWN_SAVE_VERSION,
        hillExchangeDone: asBool(obj['hillExchangeDone']),
        scaffoldSoloCount: asNonNegInt(obj['scaffoldSoloCount']),
        scaffoldAfterDone: asBool(obj['scaffoldAfterDone']),
        orin: {
            alone: asBool(orin['alone']),
            followers: asBool(orin['followers']),
            after: asBool(orin['after']),
        },
        bea: {
            alonePrompted: aloneAnswered || asBool(bea['alonePrompted']),
            aloneAnswered,
            followers: asBool(bea['followers']),
            after: asBool(bea['after']),
        },
        resumePose: asResumePose(obj['resumePose']),
    };
}

export function townEncounterPhase(ctx: TownWorldContext): TownEncounterPhase {
    if (ctx.allHome) return 'all-home';
    if (ctx.followers > 0) return 'with-followers';
    return 'before-finds';
}

/** Scaffold stays shut until all ten Gearlings are home (PLAY-ORDER row 21: "Open only after rescue"). */
export function isScaffoldShut(ctx: TownWorldContext): boolean {
    return !ctx.allHome && !ctx.millFixed;
}

/** Map stop marked when Mara calls down 3.06 on a solo uphill detour. */
export function soloRedirectNextPlace(ctx: TownWorldContext): NextPlace {
    if (!ctx.metRafiAtBank) {
        return {
            id: 'town',
            label: 'Rafi at the bank',
            pos: [...TOWN_SPOTS.wayBankFoot],
            radius: TOWN_SPOTS.bankFootRadius,
            yaw: -90,
        };
    }
    return {
        id: 'roost',
        label: "Rafi's roost",
        pos: [...TOWN_SPOTS.roostFront],
        radius: TOWN_SPOTS.roostRadius,
        yaw: 180,
    };
}

export function flatDistance(a: Point3, b: Point3): number {
    return Math.hypot(a[0] - b[0], a[2] - b[2]);
}

export function isNearOrin(pos: Point3, currentlyNear: boolean): boolean {
    const d = flatDistance(pos, TOWN_SPOTS.orin);
    return currentlyNear ? d <= TOWN_RADII.orinLeave : d <= TOWN_RADII.orinEnter;
}

export function isNearBea(pos: Point3, currentlyNear: boolean): boolean {
    const d = flatDistance(pos, TOWN_SPOTS.scaleFront);
    return currentlyNear ? d <= TOWN_RADII.beaLeave : d <= TOWN_RADII.beaEnter;
}

/**
 * Solo uphill approach zone for Mara's 3.06 / 3.13 with wide leave hysteresis so Mara calls again
 * on a new solo approach, never on every step (PLAY-ORDER NOTES: "never on every step").
 */
export function isInScaffoldZone(pos: Point3, currentlyInside: boolean): boolean {
    const dFoot = flatDistance(pos, TOWN_SPOTS.millScaffoldFoot);
    const dMill = flatDistance(pos, TOWN_SPOTS.millCenter);
    const dHillPath = flatDistance(pos, TOWN_SPOTS.hillPath);
    if (!currentlyInside) {
        return (
            dFoot <= TOWN_RADII.scaffoldFootEnter ||
            (dMill <= TOWN_RADII.scaffoldHillEnter && pos[1] >= TOWN_RADII.scaffoldHillMinY) ||
            (dHillPath <= TOWN_RADII.hillPathEnter && pos[1] >= 4.2)
        );
    }
    // Stay "inside" until the child leaves the upper hill cleanly, re-arming only for a genuinely new approach.
    return !(
        dFoot > TOWN_RADII.scaffoldFootLeave &&
        dMill > TOWN_RADII.scaffoldHillLeave &&
        pos[1] < TOWN_RADII.scaffoldLeaveMaxY
    );
}

export interface ZoneMembership {
    readonly nearOrin: boolean;
    readonly nearBea: boolean;
    readonly inScaffoldZone: boolean;
    /** Latch preventing step-spam inside the scaffold zone until the child leaves and returns. */
    readonly scaffoldTriggeredThisVisit: boolean;
    /** Latch preventing repeated return-cues at Bea's scale until the child leaves and returns. */
    readonly beaTriggeredThisVisit: boolean;
}

export const INITIAL_ZONES: ZoneMembership = {
    nearOrin: false,
    nearBea: false,
    inScaffoldZone: false,
    scaffoldTriggeredThisVisit: false,
    beaTriggeredThisVisit: false,
};

export type TownAction =
    | { readonly kind: 'hill-exchange' }
    | { readonly kind: 'scaffold-solo' }
    | { readonly kind: 'mara-after' }
    | { readonly kind: 'orin'; readonly phase: TownEncounterPhase }
    | { readonly kind: 'bea-alone-start' }
    | { readonly kind: 'bea-alone-return' }
    | { readonly kind: 'bea-followers' }
    | { readonly kind: 'bea-after' };

export interface TownEvaluation {
    readonly zones: ZoneMembership;
    readonly action: TownAction | null;
    /** True if the child walked out of Bea's area while her "Who, me?" reply prompt was open. */
    readonly hideBeaPrompt: boolean;
}

export interface TownStepInput {
    readonly pos: Point3;
    readonly save: TownSave;
    readonly ctx: TownWorldContext;
    readonly prevZones: ZoneMembership;
    /** True while any town line or exchange is currently speaking. */
    readonly speaking: boolean;
    /** True while Bea's "Who, me?" button is currently displayed on screen. */
    readonly beaPromptVisible: boolean;
    /** True when Part 3 itself is active (allows 3.01–3.05 hill exchange with Rafi). */
    readonly inTownPart: boolean;
    /** Elapsed game ms inside Part 3 (gives the opening frame a short breath before 3.01 begins). */
    readonly elapsedInTownMs: number;
}

export const HILL_EXCHANGE_DELAY_MS = 650;

/**
 * Pure decision step evaluated on movement/tick. Enforces:
 * - Single greeting at a time (never starts a new action while speaking)
 * - Scaffold 3.06 fires once per fresh solo approach before rescue (hysteresis prevents step spam)
 * - Orin & Bea fire one greeting per matching state
 * - Bea 3.10 waits indefinitely for the child's tap; walking away hides the prompt and holds it open;
 *   returning while still in before-finds fires 'bea-alone-return' (tip pan again first, then re-prompt)
 * - Later states ('with-followers', 'all-home') never answer 3.10 for the boy
 */
export function evaluateTownStep(input: TownStepInput): TownEvaluation {
    const nearOrin = isNearOrin(input.pos, input.prevZones.nearOrin);
    const nearBea = isNearBea(input.pos, input.prevZones.nearBea);
    const inScaffoldZone = isInScaffoldZone(input.pos, input.prevZones.inScaffoldZone);
    // Reset per-visit latches only when the child actually leaves the zone (with hysteresis).
    let scaffoldTriggeredThisVisit = inScaffoldZone ? input.prevZones.scaffoldTriggeredThisVisit : false;
    let beaTriggeredThisVisit = nearBea ? input.prevZones.beaTriggeredThisVisit : false;
    const phase = townEncounterPhase(input.ctx);

    // Hide Bea's "Who, me?" prompt if the child walks away OR if the world has moved past before-finds.
    const hideBeaPrompt = input.beaPromptVisible && (!nearBea || phase !== 'before-finds');

    if (input.speaking) {
        return {
            zones: { nearOrin, nearBea, inScaffoldZone, scaffoldTriggeredThisVisit, beaTriggeredThisVisit },
            action: null,
            hideBeaPrompt,
        };
    }

    // 1. Entering (or newly free to speak inside) the windmill hill / scaffold zone.
    if (inScaffoldZone && !scaffoldTriggeredThisVisit) {
        if (input.ctx.allHome && !input.ctx.millFixed && !input.save.scaffoldAfterDone) {
            scaffoldTriggeredThisVisit = true;
            return {
                zones: { nearOrin, nearBea, inScaffoldZone, scaffoldTriggeredThisVisit, beaTriggeredThisVisit },
                action: { kind: 'mara-after' },
                hideBeaPrompt,
            };
        }
        if (isScaffoldShut(input.ctx)) {
            scaffoldTriggeredThisVisit = true;
            return {
                zones: { nearOrin, nearBea, inScaffoldZone, scaffoldTriggeredThisVisit, beaTriggeredThisVisit },
                action: { kind: 'scaffold-solo' },
                hideBeaPrompt,
            };
        }
    }

    // 2. Bea at her market scale.
    if (nearBea && !input.ctx.millFixed) {
        if (phase === 'before-finds' && !input.save.bea.aloneAnswered) {
            if (!input.save.bea.alonePrompted && !beaTriggeredThisVisit) {
                beaTriggeredThisVisit = true;
                return {
                    zones: { nearOrin, nearBea, inScaffoldZone, scaffoldTriggeredThisVisit, beaTriggeredThisVisit },
                    action: { kind: 'bea-alone-start' },
                    hideBeaPrompt,
                };
            }
            if (input.save.bea.alonePrompted && !input.beaPromptVisible && !beaTriggeredThisVisit) {
                beaTriggeredThisVisit = true;
                return {
                    zones: { nearOrin, nearBea, inScaffoldZone, scaffoldTriggeredThisVisit, beaTriggeredThisVisit },
                    action: { kind: 'bea-alone-return' },
                    hideBeaPrompt,
                };
            }
        } else if (phase === 'with-followers' && !input.save.bea.followers) {
            return {
                zones: { nearOrin, nearBea, inScaffoldZone, scaffoldTriggeredThisVisit, beaTriggeredThisVisit },
                action: { kind: 'bea-followers' },
                hideBeaPrompt,
            };
        } else if (phase === 'all-home' && !input.save.bea.after) {
            return {
                zones: { nearOrin, nearBea, inScaffoldZone, scaffoldTriggeredThisVisit, beaTriggeredThisVisit },
                action: { kind: 'bea-after' },
                hideBeaPrompt,
            };
        }
    }

    // 3. Orin at the clock tower.
    if (nearOrin && !input.ctx.millFixed) {
        if (phase === 'before-finds' && !input.save.orin.alone) {
            return {
                zones: { nearOrin, nearBea, inScaffoldZone, scaffoldTriggeredThisVisit, beaTriggeredThisVisit },
                action: { kind: 'orin', phase: 'before-finds' },
                hideBeaPrompt,
            };
        }
        if (phase === 'with-followers' && !input.save.orin.followers) {
            return {
                zones: { nearOrin, nearBea, inScaffoldZone, scaffoldTriggeredThisVisit, beaTriggeredThisVisit },
                action: { kind: 'orin', phase: 'with-followers' },
                hideBeaPrompt,
            };
        }
        if (phase === 'all-home' && !input.save.orin.after) {
            return {
                zones: { nearOrin, nearBea, inScaffoldZone, scaffoldTriggeredThisVisit, beaTriggeredThisVisit },
                action: { kind: 'orin', phase: 'all-home' },
                hideBeaPrompt,
            };
        }
    }

    // 4. Opening hill view & Mara on scaffold exchange with Rafi (3.01–3.05) on the bank-to-roost walk.
    if (
        input.inTownPart &&
        input.ctx.withRafi &&
        !input.ctx.allHome &&
        !input.ctx.millFixed &&
        !input.save.hillExchangeDone &&
        !nearBea &&
        !nearOrin &&
        !inScaffoldZone &&
        input.elapsedInTownMs >= HILL_EXCHANGE_DELAY_MS &&
        flatDistance(input.pos, TOWN_SPOTS.wayBankFoot) <= 18
    ) {
        return {
            zones: { nearOrin, nearBea, inScaffoldZone, scaffoldTriggeredThisVisit, beaTriggeredThisVisit },
            action: { kind: 'hill-exchange' },
            hideBeaPrompt,
        };
    }

    return {
        zones: { nearOrin, nearBea, inScaffoldZone, scaffoldTriggeredThisVisit, beaTriggeredThisVisit },
        action: null,
        hideBeaPrompt,
    };
}

/** Pure save state transitions so every rule is deterministic and testable without a browser. */
export function markHillExchangeDone(save: TownSave): TownSave {
    return save.hillExchangeDone ? save : { ...save, hillExchangeDone: true };
}

export function markScaffoldSolo(save: TownSave): TownSave {
    return { ...save, scaffoldSoloCount: save.scaffoldSoloCount + 1 };
}

export function markScaffoldAfterDone(save: TownSave): TownSave {
    return save.scaffoldAfterDone ? save : { ...save, scaffoldAfterDone: true };
}

export function markOrinGreeted(save: TownSave, phase: TownEncounterPhase): TownSave {
    if (phase === 'before-finds') {
        return save.orin.alone ? save : { ...save, orin: { ...save.orin, alone: true } };
    }
    if (phase === 'with-followers') {
        return save.orin.followers ? save : { ...save, orin: { ...save.orin, followers: true } };
    }
    return save.orin.after ? save : { ...save, orin: { ...save.orin, after: true } };
}

export function markBeaPrompted(save: TownSave): TownSave {
    return save.bea.alonePrompted ? save : { ...save, bea: { ...save.bea, alonePrompted: true } };
}

export function markBeaAnswered(save: TownSave): TownSave {
    return save.bea.aloneAnswered
        ? save
        : { ...save, bea: { ...save.bea, alonePrompted: true, aloneAnswered: true } };
}

/** Later Bea greetings NEVER mark aloneAnswered (PLAY-ORDER NOTES: "A later greeting cannot answer for the boy"). */
export function markBeaLaterGreeted(save: TownSave, phase: 'with-followers' | 'all-home'): TownSave {
    if (phase === 'with-followers') {
        return save.bea.followers ? save : { ...save, bea: { ...save.bea, followers: true } };
    }
    return save.bea.after ? save : { ...save, bea: { ...save.bea, after: true } };
}

export function withResumePose(save: TownSave, pose: TownResumePose | null): TownSave {
    return { ...save, resumePose: pose };
}
