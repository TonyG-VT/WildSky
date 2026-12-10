import type { Point3 } from '../../core/child-pose.ts';
import type { WalkFrame } from './island-walk.mjs';
import type { MorningWorld } from './island-world.mjs';

export function displayPose(previous: WalkFrame | null, current: WalkFrame, fraction: number,
    world: Pick<MorningWorld, 'depth' | 'sweepSphere'>): {
        drawn: Point3; facing: number; eye: Point3; look: Point3;
    } | null;
