import type { Entity, Mesh } from 'playcanvas';

export function setRoostChime(roost: Entity, struck: boolean): void;
export function hideLegacy(wayIn: Entity, meshPositions: (mesh: Mesh) => number[]): void;
export function showRoostState(
    roost: Entity,
    cover: 'open' | 'dropped',
    chalk: 'blank' | 3 | 4 | 5 | 8 | 10 | '3' | '4' | '5' | '8' | '10',
): void;
