// World metres, degrees about +Y. Zero faces +Z. Position is the capsule's foot.
export type Point3 = [number, number, number];
export interface ChildPose {
    position: Point3;
    velocity: Point3;
    facing: number;
    /** The desktop view is within 5° behind the child, measured at the solved eye. */
    cameraBehind?: boolean;
    grounded: boolean;
    onStairs: boolean;
    /** Rise per metre along the direction of travel. */
    grade?: number;
    /** Continuous step number (integers at tread centres) and tread depth, including approach. */
    tread?: { index: number; run: number; levels: readonly number[]; z0: number; z1: number };
    jumping: boolean;
    mode: string;
    carried: { kind: string; id?: string; index?: number } | null;
}
let current: ChildPose | null = null;
const listeners = new Set<(pose: ChildPose | null) => void>();
export const readChildPose = () => current;
export function onChildPose(listener: (pose: ChildPose | null) => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}
export function publishChildPose(pose: ChildPose | null) {
    current = pose;
    for (const listener of listeners) listener(pose);
}
