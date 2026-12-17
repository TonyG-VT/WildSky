import type { ChildPose, Point3 } from '../../core/child-pose.ts';
import type { walkInput } from './walk-input.ts';

export interface WalkFrame {
    child: ChildPose;
    drawn: Point3;
    jumpPhase?: number;
    turnRate: number;
    touchMoving?: boolean;
    held: boolean;
    capsuleDepth: number;
    camera: {
        pos: Point3; look: Point3; fov: number; yaw: number; pitch: number;
        dist: number; full: number; tilt: number; lookYaw: number;
        /** Actual horizontal bearing within 5° of the child’s facing. Desktop only. */
        eyeBehind?: boolean;
        settling: boolean; behind: number; distance: number;
    };
}
export class IslandWalk {
    constructor(world: object);
    readonly child: {
        availableAction(): 'climb' | 'mantle' | null;
        findAction(): { kind: 'climb'; ladder: import('./island-world.mjs').Ladder; descending: boolean }
            | { kind: 'mantle'; point: Point3 } | null;
    };
    readonly safe: { position: Point3; yaw: number } | null;
    /** True only on the step that put the child back after a long fall. */
    respawned: boolean;
    place(position: Point3, yaw: number, preserveLook?: boolean, guided?: boolean): void;
    step(dt: number, sample: ReturnType<ReturnType<typeof walkInput>['read']>, carried: ChildPose['carried']): WalkFrame;
    sight(frame: WalkFrame, aspect: number): { cameraDepth: number; visibleShare: number; headBlocked: boolean };
}
