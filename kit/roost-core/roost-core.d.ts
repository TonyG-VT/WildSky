// roost-core 1.0.0 (types), from kit/m1-roost.yaml 0.12.0. src/ sha256 1674bab7b3b8497d376d1c4db82d59dd71edbc9e723595a004bb06c88f2f391f
// Built from kit/roost-core/src/ by kit/roost-core/node/tools/build.mjs; do not edit. kit/roost-core/DESIGN.md is the design.
// The classic script roost-core.js sets globalThis.M1RoostCore, whose type is RoostCoreApi below.

/** The four groups of Gearlings (gearlings.who_is_where): the three home at the start, and the runaways' three. */
export type Group = 'home' | 'roof' | 'barrel' | 'long-grass';
export type RunawayGroup = 'roof' | 'barrel' | 'long-grass';
/** askWay's and helpTarget's goals. */
export type Goal = RunawayGroup | 'roost';
/** Where the player is (roost_core.where). */
export type On = 'ground' | 'roof' | 'trellis';
export type GearlingState = 'lost' | 'following' | 'going-home' | 'perched';
/** The twelve reasons a call can be refused. */
export type Reason = 'bad-argument' | 'time-backwards' | 'unknown-gearling' | 'not-begun' | 'already-begun' | 'not-lost' | 'no-followers' | 'not-going-home' | 'out-of-order' | 'done' | 'missing-position' | 'unknown-line';
/** The calls a roost takes, by name (Roost.call). */
export type CallName = 'follow' | 'goHome' | 'landed' | 'snapshot' | 'reachRoost' | 'advance' | 'askWay' | 'tapTassel' | 'helpTarget' | 'say';
/** A place on the ground: whole mm in anchor.roost's frame, each at most 10,000,000 either way. */
export interface XZ {
    x: number;
    z: number;
}
/** anchor.roost, anchor.trellis_bottom, and perch-spot.01 to perch-spot.10 in fill order. */
export interface Places {
    roost: XZ;
    trellis_bottom: XZ;
    perches: XZ[];
}
export interface RoostOptions {
    /** 10 */
    perchCount: number;
    /** exactly gearling.01, gearling.02 and gearling.03, in that order */
    homeAtStart: string[];
    places: Places;
    /** the piece's clock now: whole ms, 0 to 1,000,000,000 */
    t: number;
    /** false in every setup but start and at-roost-help */
    offers: boolean;
    /** gets every logged call, which the build sends as the hook event roost-core-call */
    onCall?: (entry: Entry) => void;
}
export interface Where {
    player: {
        x: number;
        z: number;
        on: On;
    };
    /** the x and z of every runaway still lost, by Gearling id */
    lost: {
        [gearling: string]: XZ;
    };
}
/** One logged call. The hook event roost-core-call carries these fields. */
export interface Entry {
    /** numbers the roosts 1, 2, 3 ... within the page */
    roost: number;
    /** 0 for createRoost, then 1, 2, 3 ... for each logged call */
    seq: number;
    /** the clock at the call: for an accepted advance its t; for every other call, a refused advance too, the clock it left as it was */
    t: number;
    call: string;
    /** the arguments as roost-core read them: plain JSON, exactly as many as the call takes */
    args: unknown[];
    answer: object;
}
export interface Refused {
    ok: false;
    refused: Reason;
    detail?: string | number;
}
export interface OkAnswer {
    ok: true;
}
export interface FollowAnswer {
    ok: true;
    /** the n-th accepted follow in this roost, counting from 1 */
    order: number;
}
export interface GoHomeAnswer {
    ok: true;
    /** every follower in follow order, each with the next free perch in fill order */
    home: {
        gearling: string;
        perch: string;
    }[];
}
export interface LandedAnswer {
    ok: true;
    tally: number;
    /** all ten perches full */
    done: boolean;
    /** the group this landing finished, or null */
    found: RunawayGroup | null;
}
export interface LineEvent {
    at: number;
    type: 'line-end' | 'line-start' | 'line-pause' | 'line-resume';
    line: string;
}
export interface OfferEvent {
    at: number;
    type: 'offer-declined' | 'help-offer';
    level: number;
}
/** In time order; at equal times line-end, line-start, line-pause, line-resume, offer-declined, help-offer. */
export type RoostEvent = LineEvent | OfferEvent;
export interface AdvanceAnswer {
    ok: true;
    events: RoostEvent[];
    next_at: number | null;
}
export interface AskWayAnswer {
    ok: true;
    goal: Goal;
    /** 'anchor.roost', 'anchor.trellis_bottom' or a Gearling id */
    point: string;
    at: XZ;
}
export interface TapAnswer {
    ok: true;
    level: number;
    merged: boolean;
    took_offer: boolean;
    climbed: boolean;
    /** at attention, the perch Tassel flies to; otherwise null */
    perch: string | null;
}
export interface HelpTarget {
    goal: Goal;
    point: string;
    at: XZ;
    /** at together, the runaway Tassel points to; otherwise null */
    gearling: string | null;
}
export interface HelpTargetAnswer {
    ok: true;
    /** 0, 4, 5 or 6 */
    level: number;
    target: HelpTarget | null;
}
export interface SayAnswer {
    ok: true;
    /** the clock if the line starts now, else null */
    starts_at: number | null;
    /** 0 if it started, else its place in the queue (1 is next) */
    queued: number;
}
export type Answer = OkAnswer | FollowAnswer | GoHomeAnswer | LandedAnswer | AdvanceAnswer | AskWayAnswer | TapAnswer | HelpTargetAnswer | SayAnswer | Refused;
export interface Snapshot {
    /** roost-core's version */
    core: string;
    /** the YAML version its data came from */
    spec: string;
    t: number;
    perch_count: number;
    offers_on: boolean;
    begun: boolean;
    begun_at: number | null;
    /** all ten perches full (the hook's own done comes after the chimes, the bell and the cheer) */
    done: boolean;
    tally: number;
    follow_count: number;
    /** in id order */
    gearlings: {
        id: string;
        group: Group;
        state: GearlingState;
        order: number | null;
        perch: string | null;
    }[];
    /** in fill order; gearling is the one perched there or going home to it */
    perches: {
        id: string;
        full: boolean;
        gearling: string | null;
    }[];
    landing_queue: string[];
    /** the groups landed answers have named, in that order */
    found: RunawayGroup[];
    help: {
        level: number;
        /** 4 up to min(level, 6); [] below 4 and after done */
        lasting: number[];
        offer: {
            level: number;
            opened_at: number;
            closes_at: number;
        } | null;
        no_offer_until: number | null;
        next_offer_at: number | null;
        last_progress_at: number | null;
        last_tap_at: number | null;
        last_offer_taken_at: number | null;
    };
    /** ends_at is null while the line is paused; remaining_ms is null while it plays */
    line: {
        id: string;
        started_at: number;
        ends_at: number | null;
        remaining_ms: number | null;
    } | null;
    line_queue: {
        id: string;
        length_ms: number;
    }[];
    quiet: boolean;
    next_at: number | null;
    refused_calls: number;
    /** the last 16, oldest first */
    refusals: {
        seq: number;
        call: string;
        refused: Reason;
    }[];
}
export interface Roost {
    follow(gearling: string): FollowAnswer | Refused;
    goHome(): GoHomeAnswer | Refused;
    landed(gearling: string): LandedAnswer | Refused;
    snapshot(): Snapshot;
    reachRoost(): OkAnswer | Refused;
    advance(t: number, quiet: boolean): AdvanceAnswer | Refused;
    askWay(where: Where): AskWayAnswer | Refused;
    tapTassel(where: Where): TapAnswer | Refused;
    helpTarget(where: Where): HelpTargetAnswer | Refused;
    say(line: string, length_ms: number): SayAnswer | Refused;
    /** the same as roost[name](...args); an unknown name is refused as bad-argument */
    call(name: string, args: unknown[]): Answer | Snapshot;
}
export interface CaseStep {
    call: string;
    args: unknown[];
}
export interface CaseInput {
    name: string;
    create: unknown;
    steps: CaseStep[];
}
export type Thrown = null | 'TypeError' | 'RangeError';
export interface CaseResult {
    name: string;
    threw: Thrown;
    /** one per step, in order; [] when createRoost threw */
    answers: (Answer | Snapshot)[];
}
export interface GoldenJob {
    format: 'm1-golden-job/1';
    id: string;
    cases: CaseInput[];
}
export interface GoldenResult {
    format: 'm1-golden-result/1';
    job: string;
    /** name: 'roost-core' or 'port:<language>' */
    impl: {
        name: string;
        version: string;
    };
    cases: CaseResult[];
}
export interface GoldenStep {
    call: string;
    args: unknown[];
    /** null: not compared (a silent advance put back by logToCase) */
    answer: Answer | Snapshot | null;
}
export interface GoldenCase {
    format: 'm1-roost-golden/1';
    name: string;
    about: string;
    covers: string[];
    create: unknown;
    create_throws: Thrown;
    steps: GoldenStep[];
}
export interface ReplayMismatch {
    seq: number;
    call: string;
    /** the logged answer, or what the entry should have held (its seq, roost or t); null for a silent advance replay put back, which must give no events */
    expected: unknown;
    actual: unknown;
}
export interface ReplayResult {
    ok: boolean;
    /** the log's entries after createRoost, each replayed and compared */
    steps: number;
    mismatches: ReplayMismatch[];
    /** the replayed roost's snapshot at the end; null when createRoost failed */
    snapshot: Snapshot | null;
}
export interface Ids {
    readonly gearlings: readonly string[];
    readonly perches: readonly string[];
    readonly groups: {
        readonly [G in Group]: readonly string[];
    };
    readonly lines: readonly string[];
}
export interface Timings {
    readonly first_cue_ms: number;
    readonly stuck_ms: number;
    readonly offer_open_ms: number;
    readonly declined_quiet_ms: number;
    readonly tap_gap_ms: number;
}
export interface Setup {
    readonly offers: boolean;
    /** each call as [name, ...args], to run through roost.call on a new roost made with t 0 */
    readonly calls: readonly (readonly [string, ...unknown[]])[];
}
/** What the classic script roost-core.js puts in globalThis.M1RoostCore. */
export interface RoostCoreApi {
    readonly version: string;
    readonly spec: string;
    readonly IDS: Ids;
    readonly TIMINGS: Timings;
    readonly SETUPS: {
        readonly [name: string]: Setup;
    };
    createRoost(options: RoostOptions): Roost;
    runCase(c: CaseInput): CaseResult;
    runJob(job: GoldenJob): GoldenResult;
    replay(entries: Entry[]): ReplayResult;
    logToCase(entries: Entry[], name: string): GoldenCase;
}

/** roost-core's own version. */
export declare const version: string;
/** The kit/m1-roost.yaml version its data came from. */
export declare const spec: string;
/** The ids roost-core knows: Gearlings in id order, perches in fill order, the four groups and the lines. */
export declare const IDS: Ids;
/** The help timings, in whole ms. */
export declare const TIMINGS: Timings;
/** test_hook.setups: each setup's offers, and the calls to run through roost.call on a new roost made at t 0. */
export declare const SETUPS: {
    readonly [name: string]: Setup;
};
/** Makes a roost. Throws a TypeError for a missing or wrongly typed option, and a RangeError for a wrong value. */
export declare function createRoost(options: RoostOptions): Roost;
/** Runs one golden case: makes its roost and makes every step's call, drawing nothing. */
export declare function runCase(c: CaseInput): CaseResult;
/** Answers a golden job (m1-golden-job/1) as m1-golden-result/1. */
export declare function runJob(job: GoldenJob): GoldenResult;
/** Replays one roost's log and compares every answer, putting back the advances that weren't logged. */
export declare function replay(entries: Entry[]): ReplayResult;
/** Turns one roost's log into a golden case (m1-roost-golden/1). */
export declare function logToCase(entries: Entry[], name: string): GoldenCase;
