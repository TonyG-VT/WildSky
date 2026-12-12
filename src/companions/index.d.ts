export type V3 = [number, number, number];
export type Q = [number, number, number, number];
export type NextPlace = { id: string; label: string; pos: [number, number, number]; radius: number };
export type ChildPose = {
    t: number;
    pos: V3;
    vel: V3;
    yaw: number;
    grounded: boolean;
    onStairs: boolean;
    jumping: boolean;
    carrying: boolean;
};
export type RideFrameLike = {
    id: string;
    pose: { pos: V3; rot: Q };
    prev: { pos: V3; rot: Q };
    turn(): number;
};
export type GroundHit = { y: number; normal: V3; frame: RideFrameLike | null; id?: number };
export type SweepHit = { hit: boolean; fraction: number; point?: V3; normal?: V3; id?: number };
export interface CompanionWorld {
    groundAt(x: number, z: number, aroundY?: number | null): GroundHit | null;
    sweepCapsule(from: V3, to: V3, radius: number, height: number): SweepHit;
    sweepSphere(from: V3, to: V3, radius: number): SweepHit;
    ray(from: V3, to: V3): SweepHit;
    rampPath?(from: V3, to: V3): V3[] | null;
    sphereClear?(at: V3, radius: number): boolean;
}
export type CameraInput = {
    pos?: V3;
    viewProj?: number[];
    depth?: 'gl' | 'zero';
    middle?: { x: number; z: number };
    seen?(point: V3, radius: number): boolean;
};
export type WorkSpot = {
    pos: V3;
    active?: boolean;
    holdStill?: boolean;
    watchingSpots?: V3[];
    mustSee?: V3[];
};
export type CompanionContext = {
    camera?: CameraInput | null;
    work?: WorkSpot;
    ladder?: { foot: V3; top: V3; hoist?: { frame: RideFrameLike; spots?: V3[] } };
    carry?: { id: string; pos: V3 } | null;
    wind?: V3;
    perches?: { id: string; pos: V3 }[];
    occupiedSide?: number;
};
export type GearlingState = 'follow' | 'catchup' | 'wait' | 'watch' | 'work' | 'react' | 'rejoin';
export type MoveFailure = {
    angle: number;
    why: string | null;
    rise: number | null;
    groundY: number | null;
    hitId: number | null;
    normal: V3 | null;
};
export type GearlingOutput = {
    id: string;
    kind: string;
    pos: V3;
    yaw: number;
    speed: number;
    groundSpeed: number;
    driveSpeed: number;
    groundY: number | null;
    vel: V3;
    state: GearlingState;
    clip: string;
    clipTime: number;
    wheelTurn: number;
    wheelSpeed: number;
    body: { pitch: number; roll: number; lift: number };
    target: V3;
    waypoint: V3 | null;
    reactionS: number;
    slot: number;
    trailFollowing: boolean;
    grounded: boolean;
    frame: string;
    teleported: boolean;
    wasVisible: boolean;
    visible: boolean;
    carried: boolean;
    moveFailure?: MoveFailure | null;
};
export type TasselOutput = {
    pos: V3;
    yaw: number;
    speed: number;
    vel: V3;
    state: 'follow' | 'lead' | 'return' | 'showTheWay' | 'dartToward' | 'perch';
    clip: string;
    bank: number;
    pitch: number;
    float: { bob: number; rotation: Q };
    tail: {
        rotations: Q[] | null;
        tip: V3;
        airWorld: V3;
        airBody: V3;
        mode: string;
    };
    lookAt: V3 | null;
    pointTail: V3 | null;
    target: V3;
    hover: V3;
    guide: 'follow' | 'lead' | 'return';
    errand: { kind: 'showTheWay' | 'dartToward'; target: V3; reached: boolean } | null;
    perched: boolean;
    perchId: string | null;
};
export type CompanionsFrame = { t: number; gearlings: GearlingOutput[]; tassel: TasselOutput };
export type GearlingSettings = Record<string, number | number[]>;
export type TasselSettings = Record<string, number | number[] | boolean>;
export type GearlingFlockOptions = {
    world: CompanionWorld;
    count?: number;
    seed?: number | string;
    steps: 'ramp' | 'skills';
    ladders: 'hoist' | 'wait';
    settings?: Partial<GearlingSettings>;
    kinds?: string[];
    starts?: V3[];
    ids?: string[];
};
export type TasselFlightOptions = {
    world: CompanionWorld;
    settings?: Partial<TasselSettings>;
    rig?: unknown;
    position?: V3;
    yaw?: number;
};
export type CompanionsOptions = {
    world: CompanionWorld;
    gearlingCount?: number;
    seed?: number | string;
    steps: 'ramp' | 'skills';
    ladders: 'hoist' | 'wait';
    gearlingSettings?: Partial<GearlingSettings>;
    gearlingKinds?: string[];
    gearlingStarts?: V3[];
    gearlingIds?: string[];
    tasselSettings?: Partial<TasselSettings>;
    tasselRig?: unknown;
    tasselPosition?: V3;
    tasselYaw?: number;
};

export class GearlingFlock {
    constructor(options: GearlingFlockOptions);
    step(child: ChildPose, context?: CompanionContext): GearlingOutput[];
}
export class TasselFlight {
    constructor(options: TasselFlightOptions);
    position: V3;
    velocity: V3;
    lastOutput: TasselOutput | null;
    step(child: ChildPose, nextPlace?: NextPlace | null, context?: CompanionContext): TasselOutput;
    showTheWay(point: V3): void;
    dartToward(point: V3, metres?: number): void;
    pointTail(point: V3): void;
    lookAt(point: V3 | null): void;
    clearErrand(): void;
}
export class Companions {
    constructor(options: CompanionsOptions);
    gearlings: GearlingFlock;
    tassel: TasselFlight;
    step(child: ChildPose, nextPlace?: NextPlace | null, context?: CompanionContext): CompanionsFrame;
}
export class AmmoCompanionWorld implements CompanionWorld {
    constructor(ammoWorld: any, options?: { mask?: number; frames?: RideFrameLike[]; frameOf?: (id: number) => string; rampPath?: (from: V3, to: V3) => V3[] | null; staticGround?: boolean });
    groundAt(x: number, z: number, aroundY?: number | null): GroundHit | null;
    sweepCapsule(from: V3, to: V3, radius: number, height: number): SweepHit;
    sweepSphere(from: V3, to: V3, radius: number): SweepHit;
    ray(from: V3, to: V3): SweepHit;
    rampPath(from: V3, to: V3): V3[] | null;
    sphereClear(at: V3, radius: number): boolean;
}
export const STEP: number;
export const MAX_GEARLINGS: number;
export const GEARLING_SETTINGS: Readonly<GearlingSettings>;
export const TASSEL_SETTINGS: Readonly<TasselSettings>;
export function viewProjection(options: { pos: V3; look: V3; fov?: number; aspect?: number; near?: number; far?: number }): number[];
