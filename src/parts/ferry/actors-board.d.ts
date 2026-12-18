// The world lead ships a plain JS layout. Coordinates are in deck metres unless named as route points.
declare module '*/greybox/src/ferry.mjs' {
    type Point = [number, number, number];
    type Rotation = [number, number, number, number];
    export const BOARD_MARKS: Record<'wheel' | 'horn.pull' | 'bow.stand' | 'gale.stand', Point>;
    export const HORN_PULL_DIRECTION: Point;
    export const FERRY: {
        length: number;
        beam: number;
        cabin: { x0: number; x1: number; z0: number; z1: number; ceiling: number; door: [number, number]; doorTop: number };
        helm: { top: number; x0: number; x1: number };
        stair: { z0: number; z1: number; rise: number; run: number; treads: number };
        gate: { x0: number; x1: number; side: number };
        outline: [number, number][];
    };
    export const FERRY_SPOTS: Record<string, { pos: Point; yaw: number; moves: string[]; what: string }>;
    export function ferryBoard(): {
        name: string; tag: string; faces: Point[][]; group: string; info: { gate?: boolean } | null;
    }[];
    export const BERTH: { pos: Point; heading: number };
    export const ROUTE_LENGTH: number;
    export const ROUTE_CTRL: Point[];
    export function routeAt(s: number): { p: Point; heading: number };
    export function turnRate(s: number): number;
    export function ferryRot(heading: number, roll?: number, pitch?: number): Rotation;
    export function ferryMotion(options?: {
        start?: number; goAt?: number | null; lurchAt?: number | null; calm?: boolean; docked?: boolean;
    }): {
        (t: number): { pos: Point; rot: Rotation; s: number; speed: number; heading: number };
        arriveAt: number; holdAt: number;
    };
}
