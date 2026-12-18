import ferry from '../../content/story/beats/ferry.json';
import type { Point3 } from '../core/child-pose.ts';

const lines = ferry.visits.find(v => v.visit === 'aboard')!.lines;
const keys = lines['0.09']!.text + ' ' + lines['0.10']!.text;
const stick = lines['0.11']!.text;

// A hybrid screen can report both input types. Follow the device that
// started play, never the synthetic click following a touch.
export function controlGuide(coarse: boolean) {
    let touch = coarse, teaching = false, moved = false, looked = false;
    let start: Point3 | undefined;
    return {
        select(input: string) {
            if (start || !['touch','mouse','keyboard','pen'].includes(input)) return;
            touch = input === 'touch' || input === 'pen';
        },
        get text() { return touch ? stick : keys; },
        permits(id: string) {
            if (id === '0.11') return touch;
            if (id === '0.09' || id === '0.10') return !touch;
            return true;
        },
        step(tag: string, at: Point3, moving: boolean, looking: boolean) {
            if (tag.startsWith('title.')) return '';
            if (!start) {
                start = [...at];
                teaching = tag.startsWith('aboard.');
            }
            if (teaching) {
                moved ||= moving && Math.hypot(at[0]-start[0],at[2]-start[2]) > .15;
                looked ||= looking;
                teaching = !(moved && looked);
                if (teaching) return this.text;
            }
            if (tag === 'gap.Ready' || tag === 'climb.Crates')
                return this.text.match(/(?:Space jumps|Tap Jump)\./)?.[0] ?? '';
            return '';
        },
        reset() {
            start = undefined;
            teaching = moved = looked = false;
        }
    };
}
