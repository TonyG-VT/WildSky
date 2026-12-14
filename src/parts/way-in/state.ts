// Pure, engine-free state machine, geometry triggers, fall-rescue detection, and versioned
// save schema for Part 2 (way-in: the way in, and Rafi) plus the solo scaffold detour (3.06).
import type { ChildPose, Point3 } from '../../core/child-pose.ts';
import { isRecord, type Json } from '../../core/json.ts';
import { LINE_IDS, type BankReplyChoice } from './lines.ts';

export const WAY_IN_SECTION = 'way-in';
export const WAY_IN_SAVE_FORMAT = 'aetherwild/way-in-save';
export const WAY_IN_SAVE_VERSION = 1;

export type BankReplyStatus = 'unopened' | 'open' | 'answered' | 'silent';

export interface BankReplyRecord {
    readonly status: BankReplyStatus;
    readonly choice: BankReplyChoice | null;
}

export type WayInBeat =
    | 'dock-gate'
    | 'gap-approach'
    | 'crossed-gap'
    | 'climbed-crates'
    | 'slid-bank'
    | 'rafi-intro'
    | 'rafi-replies'
    | 'rafi-answer'
    | 'rafi-lead'
    | 'done';

export interface WayInSave {
    readonly format: typeof WAY_IN_SAVE_FORMAT;
    readonly v: typeof WAY_IN_SAVE_VERSION;
    readonly heardDeparture: boolean;
    readonly heardGapWarning: boolean;
    readonly fallCount: number;
    readonly nextFallIndex: number;
    readonly ferryReturns: number;
    readonly heardBellReturn: boolean;
    readonly crossedGap: boolean;
    readonly climbedCrates: boolean;
    readonly slidBank: boolean;
    readonly rafiMet: boolean;
    readonly rafiIntroDone: boolean;
    readonly bankReply: BankReplyRecord;
    readonly heardRafiAnswer: boolean;
    readonly heardRafiLead: boolean;
    readonly rafiFinished: boolean;
    readonly maraDetourCount: number;
    readonly maraMarkedRoost: boolean;
    readonly lastBeat: WayInBeat;
}

/** Exact world coordinates shared with layout.mjs and content/story/run.json. */
export const WAY_IN_SPOTS = {
    dockGate: [30, 1.027, 12.3] as Point3,
    // Face directly west from dock.gate toward way.bank-foot (matching walkPart).
    dockFacing: Math.atan2(5.5673 - 30, 13 - 12.3) * (180 / Math.PI),
    bankFoot: [5.5673, -0.002, 13] as Point3,
    bankFootYaw: -90,
    roostFront: [0, 0.0122, 1.8] as Point3,
    roostFrontYaw: 180,
    roostRafiSpot: [2.6, 0, 0.6] as Point3,
    millScaffoldFoot: [-95.2, 11.9422, -48] as Point3,
    maraSpot: [-93.91, 12, -44.29] as Point3,
    ferryBerth: [32.8, 1.027, 9.15] as Point3,
    galeSpot: [29.55, 1.027, 10.65] as Point3,
    gapX: [19.3, 20.7] as const,
    gapZ: [12, 14] as const,
} as const;

export function createInitialWayInSave(): WayInSave {
    return {
        format: WAY_IN_SAVE_FORMAT,
        v: WAY_IN_SAVE_VERSION,
        heardDeparture: false,
        heardGapWarning: false,
        fallCount: 0,
        nextFallIndex: 0,
        ferryReturns: 0,
        heardBellReturn: false,
        crossedGap: false,
        climbedCrates: false,
        slidBank: false,
        rafiMet: false,
        rafiIntroDone: false,
        bankReply: { status: 'unopened', choice: null },
        heardRafiAnswer: false,
        heardRafiLead: false,
        rafiFinished: false,
        maraDetourCount: 0,
        maraMarkedRoost: false,
        lastBeat: 'dock-gate',
    };
}

function asBool(value: unknown, fallback = false): boolean {
    return typeof value === 'boolean' ? value : fallback;
}

function asNonNegInt(value: unknown, fallback = 0): number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : fallback;
}

function parseBankReply(raw: unknown): BankReplyRecord {
    if (!isRecord(raw)) return { status: 'unopened', choice: null };
    const status = raw['status'];
    const choice = raw['choice'];
    const validChoice: BankReplyChoice | null =
        choice === 'help' || choice === 'many' || choice === 'where' ? choice : null;
    if (status === 'answered' && validChoice !== null) {
        return { status: 'answered', choice: validChoice };
    }
    if (status === 'silent') {
        return { status: 'silent', choice: null };
    }
    if (status === 'open') {
        return { status: 'open', choice: null };
    }
    return { status: 'unopened', choice: null };
}

const VALID_BEATS = new Set<WayInBeat>([
    'dock-gate',
    'gap-approach',
    'crossed-gap',
    'climbed-crates',
    'slid-bank',
    'rafi-intro',
    'rafi-replies',
    'rafi-answer',
    'rafi-lead',
    'done',
]);

/** Validates and normalizes a stored sections['way-in'] record, defaulting safely if missing or malformed. */
export function parseWayInSave(raw: unknown): WayInSave {
    const base = createInitialWayInSave();
    if (!isRecord(raw) || raw['format'] !== WAY_IN_SAVE_FORMAT) return base;
    const v = raw['v'];
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1 || v > WAY_IN_SAVE_VERSION) return base;
    const rawBeat = raw['lastBeat'];
    const lastBeat: WayInBeat =
        typeof rawBeat === 'string' && VALID_BEATS.has(rawBeat as WayInBeat) ? (rawBeat as WayInBeat) : base.lastBeat;
    const fallCount = asNonNegInt(raw['fallCount']);
    const nextFallIndex = asNonNegInt(raw['nextFallIndex']) % LINE_IDS.fallCatches.length;
    return {
        format: WAY_IN_SAVE_FORMAT,
        v: WAY_IN_SAVE_VERSION,
        heardDeparture: asBool(raw['heardDeparture']),
        heardGapWarning: asBool(raw['heardGapWarning']),
        fallCount,
        nextFallIndex,
        ferryReturns: asNonNegInt(raw['ferryReturns']),
        heardBellReturn: asBool(raw['heardBellReturn']),
        crossedGap: asBool(raw['crossedGap']),
        climbedCrates: asBool(raw['climbedCrates']),
        slidBank: asBool(raw['slidBank']),
        rafiMet: asBool(raw['rafiMet']),
        rafiIntroDone: asBool(raw['rafiIntroDone']),
        bankReply: parseBankReply(raw['bankReply']),
        heardRafiAnswer: asBool(raw['heardRafiAnswer']),
        heardRafiLead: asBool(raw['heardRafiLead']),
        rafiFinished: asBool(raw['rafiFinished']),
        maraDetourCount: asNonNegInt(raw['maraDetourCount']),
        maraMarkedRoost: asBool(raw['maraMarkedRoost']),
        lastBeat,
    };
}

export function toSaveJson(save: WayInSave): Json {
    return {
        format: save.format,
        v: save.v,
        heardDeparture: save.heardDeparture,
        heardGapWarning: save.heardGapWarning,
        fallCount: save.fallCount,
        nextFallIndex: save.nextFallIndex,
        ferryReturns: save.ferryReturns,
        heardBellReturn: save.heardBellReturn,
        crossedGap: save.crossedGap,
        climbedCrates: save.climbedCrates,
        slidBank: save.slidBank,
        rafiMet: save.rafiMet,
        rafiIntroDone: save.rafiIntroDone,
        bankReply: {
            status: save.bankReply.status,
            choice: save.bankReply.choice,
        },
        heardRafiAnswer: save.heardRafiAnswer,
        heardRafiLead: save.heardRafiLead,
        rafiFinished: save.rafiFinished,
        maraDetourCount: save.maraDetourCount,
        maraMarkedRoost: save.maraMarkedRoost,
        lastBeat: save.lastBeat,
    };
}

/**
 * Checks whether the roost's big bell has rung across the shared save sections.
 * Supports future Part 4 sections (`gearlingLessons`, `roost`) and completed `run.done`.
 */
export function isRoostBellRung(
    sections: Readonly<Record<string, unknown>> | undefined,
    override: boolean | null = null,
): boolean {
    if (override !== null) return override;
    if (!sections) return false;
    const run = sections['run'];
    if (isRecord(run) && Array.isArray(run['done']) && run['done'].includes('roost')) return true;
    for (const key of ['gearlingLessons', 'roost']) {
        const sec = sections[key];
        if (!isRecord(sec)) continue;
        if (sec['bigBellRung'] === true || sec['bellRung'] === true || sec['phase'] === 'done') return true;
        const hands = sec['hands'];
        if (isRecord(hands) && hands['phase'] === 'done') return true;
    }
    return false;
}

/**
 * Decides where the child spawns on part start or reload:
 * - Fresh start or reload before meeting Rafi: dock.gate (reopening on the dock before roost,
 *   without replaying already-heard introductions).
 * - Reload while Rafi's encounter is underway (including open replies or pending 2.20):
 *   way.bank-foot facing Rafi so waiting prompts restore in place.
 */
export function initialSpawnFor(save: WayInSave, resumed: boolean): { position: Point3; facing: number } {
    if (resumed && save.rafiMet && !save.rafiFinished) {
        return {
            position: [...WAY_IN_SPOTS.bankFoot],
            facing: -118,
        };
    }
    return {
        position: [...WAY_IN_SPOTS.dockGate],
        facing: WAY_IN_SPOTS.dockFacing,
    };
}

/** Pure solo windmill-scaffold detour watcher (3.06), registered from docking until rescue. */
export interface ScaffoldDetourWatcher {
    readonly inZone: boolean;
    /** Evaluates the child's pose. Returns true on each new solo approach while rescue is not complete. */
    check(pos: readonly [number, number, number], rescued: boolean): boolean;
    reset(): void;
}

export function createScaffoldDetourWatcher(): ScaffoldDetourWatcher {
    let inZone = false;
    const [sx, , sz] = WAY_IN_SPOTS.millScaffoldFoot;
    const [mx, , mz] = WAY_IN_SPOTS.maraSpot;
    return {
        get inZone() {
            return inZone;
        },
        check([x, y, z], rescued) {
            if (rescued) {
                inZone = false;
                return false;
            }
            const distScaffold = Math.hypot(x - sx, z - sz);
            const distMara = Math.hypot(x - mx, z - mz);
            const near = y >= 8.5 && (distScaffold <= 13.5 || distMara <= 8.5);
            const far = y < 6.0 || (distScaffold >= 21 && distMara >= 18);
            if (!inZone && near) {
                inZone = true;
                return true;
            }
            if (inZone && far) {
                inZone = false;
            }
            return false;
        },
        reset() {
            inZone = false;
        },
    };
}

/** Pure runtime tracker that turns ChildPose updates into Part 2 story events. */
export interface WayInRuntime {
    ropeClosed: boolean;
    hasLeftPier: boolean;
    inFerryZone: boolean;
    prevPose: ChildPose | null;
    hadFallAir: boolean;
    suppressRescueTicks: number;
    readonly scaffoldDetour: ScaffoldDetourWatcher;
}

export function createWayInRuntime(save: WayInSave, resumed: boolean): WayInRuntime {
    const alreadyLeft = resumed && (save.heardGapWarning || save.crossedGap || save.rafiMet);
    const spawnsAtDock = !resumed || !save.rafiMet;
    return {
        ropeClosed: alreadyLeft,
        hasLeftPier: !spawnsAtDock,
        inFerryZone: spawnsAtDock,
        prevPose: null,
        hadFallAir: false,
        suppressRescueTicks: 2,
        scaffoldDetour: createScaffoldDetourWatcher(),
    };
}

export type WayInEvent =
    | { readonly kind: 'rope-closed' }
    | { readonly kind: 'gap-warning'; readonly lines: readonly string[] }
    | { readonly kind: 'fall-catch'; readonly lineId: string; readonly fallCount: number; readonly catchIndex: number }
    | { readonly kind: 'ferry-return'; readonly lineId: string; readonly visitKind: 'first' | 'again' | 'bell' }
    | { readonly kind: 'milestone'; readonly milestone: 'crossed-gap' | 'climbed-crates' | 'slid-bank' }
    | { readonly kind: 'rafi-meet' }
    | { readonly kind: 'rafi-silent-skip' }
    | { readonly kind: 'mara-detour'; readonly lineId: string; readonly viaBank: boolean };

export interface StepContext {
    readonly bellRung: boolean;
    readonly rafiAnchor: readonly [number, number] | null;
}

/**
 * Pure per-pose transition step for Part 2. Updates `runtime` (transient zone latches) and
 * returns the updated `WayInSave`, whether persistence is warranted, and emitted events.
 */
export function stepWayIn(
    save: WayInSave,
    runtime: WayInRuntime,
    pose: ChildPose,
    ctx: StepContext,
): { readonly save: WayInSave; readonly changed: boolean; readonly events: readonly WayInEvent[] } {
    let next = save;
    let changed = false;
    const events: WayInEvent[] = [];
    const [x, y, z] = pose.position;

    // 1. Detect a fall rescue (IslandWalk.returnToSafety snaps the child up onto safe ground with zero velocity).
    const prev = runtime.prevPose;
    if (runtime.suppressRescueTicks > 0) {
        runtime.suppressRescueTicks--;
        runtime.hadFallAir = false;
    } else if (prev !== null) {
        if (pose.mode === 'air' && (!pose.jumping || y < -0.15 || pose.velocity[1] < -2.2)) {
            runtime.hadFallAir = true;
        }
        const velMag = Math.hypot(pose.velocity[0], pose.velocity[1], pose.velocity[2]);
        const dy = y - prev.position[1];
        const rescuedFromFall =
            pose.grounded &&
            pose.mode === 'ground' &&
            velMag < 0.05 &&
            dy > 0.18 &&
            (runtime.hadFallAir || prev.position[1] < -0.2);
        if (rescuedFromFall) {
            const catchIndex = next.nextFallIndex % LINE_IDS.fallCatches.length;
            const lineId = LINE_IDS.fallCatches[catchIndex]!;
            const fallCount = next.fallCount + 1;
            const nextFallIndex = (catchIndex + 1) % LINE_IDS.fallCatches.length;
            next = { ...next, fallCount, nextFallIndex };
            changed = true;
            runtime.hadFallAir = false;
            events.push({ kind: 'fall-catch', lineId, fallCount, catchIndex });
        } else if (pose.grounded && pose.mode === 'ground' && y >= -0.1) {
            runtime.hadFallAir = false;
        }
    }
    runtime.prevPose = {
        ...pose,
        position: [x, y, z],
        velocity: [pose.velocity[0], pose.velocity[1], pose.velocity[2]],
    };

    // 2. Boarding gate rope closes once the boy moves west off the gate spot.
    if (!runtime.ropeClosed && x < 28.4) {
        runtime.ropeClosed = true;
        events.push({ kind: 'rope-closed' });
    }

    // 3. Track leaving the pier so return visits to Captain Gale only fire on real returns.
    if (x < 24.8) {
        runtime.hasLeftPier = true;
        runtime.inFerryZone = false;
    } else if (x < 25.6) {
        runtime.inFerryZone = false;
    }

    // 4. Return visits to Captain Gale at the moored ferry (2.06 -> 2.07; 2.08 after big bell).
    const onEastPier = pose.grounded && x >= 27.6 && x <= 31.2 && z >= 10.8 && z <= 15.0 && y >= 0.7;
    if (runtime.hasLeftPier && !runtime.inFerryZone && onEastPier) {
        runtime.inFerryZone = true;
        if (ctx.bellRung) {
            if (!next.heardBellReturn) {
                next = { ...next, heardBellReturn: true };
                changed = true;
            }
            events.push({ kind: 'ferry-return', lineId: LINE_IDS.ferryReturnAfterBell, visitKind: 'bell' });
        } else {
            const visitNum = next.ferryReturns + 1;
            const lineId = visitNum === 1 ? LINE_IDS.ferryReturnFirst : LINE_IDS.ferryReturnAgain;
            next = { ...next, ferryReturns: visitNum };
            changed = true;
            events.push({
                kind: 'ferry-return',
                lineId,
                visitKind: visitNum === 1 ? 'first' : 'again',
            });
        }
    }

    // 5. Gap warning (2.02 -> 2.03 -> 2.04) when approaching the gap from the east before crossing.
    const nearGapEast =
        !next.heardGapWarning &&
        !next.crossedGap &&
        x <= 24.4 &&
        x >= WAY_IN_SPOTS.gapX[0] &&
        z >= 10.5 &&
        z <= 15.5;
    if (nearGapEast) {
        next = { ...next, heardDeparture: true, heardGapWarning: true, lastBeat: 'gap-approach' };
        changed = true;
        events.push({ kind: 'gap-warning', lines: LINE_IDS.gapWarning });
    }

    // 6. Milestones along the way in: crossed gap, climbed three crates, slid grassy bank.
    if (!next.crossedGap && pose.grounded && x <= 19.0 && x >= 15.0 && z >= 10.5 && z <= 15.5 && y >= -0.25) {
        next = { ...next, crossedGap: true, lastBeat: 'crossed-gap' };
        changed = true;
        events.push({ kind: 'milestone', milestone: 'crossed-gap' });
    }
    if (!next.climbedCrates && pose.grounded && x <= 12.6 && x >= 9.8 && y >= 1.55 && z >= 8.8 && z <= 17.2) {
        next = { ...next, crossedGap: true, climbedCrates: true, lastBeat: 'climbed-crates' };
        changed = true;
        events.push({ kind: 'milestone', milestone: 'climbed-crates' });
    }
    if (!next.slidBank && next.climbedCrates && x <= 9.6 && x >= 5.0 && y <= 1.25 && z >= 8.5 && z <= 17.5) {
        next = { ...next, slidBank: true, lastBeat: 'slid-bank' };
        changed = true;
        events.push({ kind: 'milestone', milestone: 'slid-bank' });
    }

    // 7. Solo detour uphill to Mara's shut windmill scaffold (3.06), registered from docking until rescue.
    if (runtime.scaffoldDetour.check(pose.position, ctx.bellRung)) {
        const viaBank = !next.rafiMet;
        next = {
            ...next,
            maraDetourCount: next.maraDetourCount + 1,
            maraMarkedRoost: true,
        };
        changed = true;
        events.push({ kind: 'mara-detour', lineId: LINE_IDS.maraDetour, viaBank });
    }

    // 8. Rafi encounter at the foot of the bank (2.09-2.13).
    const atBankFoot =
        !next.rafiMet &&
        pose.grounded &&
        x <= 7.8 &&
        x >= -1.5 &&
        z >= 8.0 &&
        z <= 18.0 &&
        y <= 0.65;
    if (atBankFoot) {
        next = {
            ...next,
            heardDeparture: true,
            heardGapWarning: true,
            crossedGap: true,
            slidBank: true,
            rafiMet: true,
            lastBeat: 'rafi-intro',
        };
        changed = true;
        events.push({ kind: 'rafi-meet' });
    }

    // 9. Silent walk-away while Rafi's optional bank replies are open: no timer, walking on skips replies.
    if (next.bankReply.status === 'open') {
        const [rx, rz] = ctx.rafiAnchor ?? [WAY_IN_SPOTS.bankFoot[0] - 1.2, WAY_IN_SPOTS.bankFoot[2] - 0.8];
        const distFromRafi = Math.hypot(x - rx, z - rz);
        const walkedTowardTown = z < 8.4 || x < 1.2;
        if (distFromRafi > 4.4 || walkedTowardTown) {
            events.push({ kind: 'rafi-silent-skip' });
        }
    }

    return { save: next, changed, events };
}

/** Pure transition helpers for Rafi's reply lifecycle. */
export function markDepartureHeard(save: WayInSave): WayInSave {
    return save.heardDeparture ? save : { ...save, heardDeparture: true };
}

export function markRafiIntroDone(save: WayInSave): WayInSave {
    if (save.rafiIntroDone && save.bankReply.status !== 'unopened') return save;
    return {
        ...save,
        rafiMet: true,
        rafiIntroDone: true,
        bankReply: save.bankReply.status === 'unopened' ? { status: 'open', choice: null } : save.bankReply,
        lastBeat: save.bankReply.status === 'unopened' ? 'rafi-replies' : save.lastBeat,
    };
}

export function commitBankReply(save: WayInSave, choice: BankReplyChoice | null): WayInSave {
    if (choice === null) {
        return {
            ...save,
            rafiMet: true,
            rafiIntroDone: true,
            bankReply: { status: 'silent', choice: null },
            lastBeat: 'rafi-lead',
        };
    }
    return {
        ...save,
        rafiMet: true,
        rafiIntroDone: true,
        bankReply: { status: 'answered', choice },
        lastBeat: 'rafi-answer',
    };
}

export function markRafiAnswerHeard(save: WayInSave): WayInSave {
    return save.heardRafiAnswer ? save : { ...save, heardRafiAnswer: true, lastBeat: 'rafi-lead' };
}

export function markRafiLeadHeard(save: WayInSave): WayInSave {
    return save.heardRafiLead ? save : { ...save, heardRafiLead: true, lastBeat: 'rafi-lead' };
}

export function markRafiFinished(save: WayInSave): WayInSave {
    return save.rafiFinished ? save : { ...save, rafiFinished: true, lastBeat: 'done' };
}
