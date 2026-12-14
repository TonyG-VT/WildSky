import type { Point3 } from '../../core/child-pose.ts';
import type { Stage } from './stage.ts';
import type { LessonState } from './lesson.ts';

const indices = Array.from({length:10}, (_,i) => i+1);

// Bells never participate in the guide. When there are no untouched objects,
// leave the choice to the child.
export function nextObject(phase: string, s: LessonState, chalk: number[], recount: number[]) {
    if (phase === 'hopper') return chalk.length ? 'pad.6' : 'board';
    const list = phase === 'count' ? indices.slice(0,3) : phase === 'recount' ? indices
        : phase === 'last' || phase === 'pair' ? [0,...indices.slice(5,s.seats+2)] : [];
    const n = list.find(i => !(phase === 'recount' ? recount : s.touches).includes(i));
    return n === undefined ? '' : 'pad.'+n;
}

export function neutralTake(times: number) {
    // These variants describe movement and the waiting line. They do not
    // assume the child counted the full group at home.
    return [2,5,6,7][times % 4];
}

export function flightPoint(stage: Pick<Stage,'point'>, focus: string, s: LessonState, child: Point3): Point3 | undefined {
    if (focus === 'board') return stage.point('board');
    if (focus === 'empty') {
        let near = Infinity, target: Point3 | undefined;
        for (const n of indices.slice(s.seats)) {
            const p = stage.point(`pad.${n}`);
            const d = Math.hypot(child[0]-p[0],child[1]-p[1],child[2]-p[2]);
            if (d < near) { near = d; target = p; }
        }
        return target;
    }
    if (focus.startsWith('pad.')) return stage.point(Number(focus.split('.')[1]));
}
