import type { Point3 } from '../core/child-pose.ts';

export interface RescueView { eye: Point3; aim: Point3; fov: number }

// The body is already back on the footing. The picture uses that same eye
// this frame, behind him, instead of crawling up from where he fell.
export function viewWithRescue<V extends RescueView>(shown: V, safe: RescueView, rescue: string | null | undefined): V | RescueView {
    if (rescue !== 'return-to-footing') return shown;
    return { eye:[safe.eye[0], safe.eye[1], safe.eye[2]], aim:[safe.aim[0], safe.aim[1], safe.aim[2]], fov:safe.fov };
}
