// The grey box is plain JS. These are the pieces the stretch reads.
declare module '*/greybox/src/layout.mjs' {
    type Point = [number, number, number];
    export const PIER: {
        x0: number; x1: number; z0: number; z1: number; top: number;
        stairs: { x0: number; x1: number; z0: number; z1: number; rises: number };
    };
    export const OUTLINE: [number, number][];
    export function dockRails(): { name: string; min: Point; max: Point }[];
    export function dockParts(): { name: string; tag: string; group: string; faces: number[][][] }[];
}

declare module '*/greybox/src/geom.mjs' {
    export function inside(poly: readonly (readonly [number, number])[], x: number, z: number): boolean;
}
