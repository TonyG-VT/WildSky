export type Point = [number, number, number];
export type Rotation = [number, number, number, number];
export type Surface = {
    name: string;
    positions: Float32Array;
    indices: Uint32Array;
    col?: string;
    tag?: string;
    place?: string;
};
export interface Cast {
    hit: boolean;
    id: number;
    fraction: number;
    point: Point;
    normal: Point;
}
export interface Ladder {
    name: string;
    pose: { pos: Point; rot: Rotation };
    face: Point;
    width: number;
    top: number;
    climbEnd?: number;
}
export interface MorningWorld {
    ids: Map<string, number>;
    bodies: { tag: string; info: { part?: string; trellis?: Ladder; roofOf?: Ladder }; pos: Point; rot: Rotation }[];
    box(half: Point): unknown;
    capsuleShape(radius: number, height: number): unknown;
    add(shape: unknown, options: object): number;
    setPose(id: number, pos: Point, rot: Rotation): void;
    setEnabled(id: number, enabled: boolean): void;
    tagOf(id: number): string | null;
    infoOf(id: number): { part?: string; trellis?: Ladder; roofOf?: Ladder } | null;
    sweepCapsule(from: number[], to: number[], r: number, height: number, mask?: number): Cast;
    sweepSphere(from: number[], to: number[], r: number, mask?: number): Cast;
    ray(from: number[], to: number[], mask?: number): Cast;
    depth(center: number[], r: number, h: number, mask?: number): number;
    queries: number;
}
export function buildIslandWorld(
    ammo: unknown,
    collision: unknown,
    bytes: Uint8Array,
    island: Surface[],
    extra: Surface[],
    lanes: string[],
): MorningWorld;
export function islandWorldSteps(...args: Parameters<typeof buildIslandWorld>): Generator<void, MorningWorld>;
