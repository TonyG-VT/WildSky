// The bakery already watches the child during the hunt. Give it the finds,
// leaving the choice, speech and persistence of Plum’s greeting in one place.
import type { Point3 } from '../../core/child-pose.ts';
import { setBakeryHuntState } from '../bakery-1/index.ts';
import { isFarFromPlum, isNearPlum } from '../bakery-1/logic.ts';
import type { BakeryHuntState } from '../bakery-1/state.ts';
import type { LessonState } from './lesson.ts';
import { collected, followers } from './trail.ts';

export function shareHuntWithPlum() {
    let sent: BakeryHuntState | undefined;
    return (s: LessonState, position: Point3, allHome: boolean) => {
        // The trellis is between the greeting and leave radii. The bakery
        // remembers the previous approach there, but a change lasts one tick.
        // Keep the new greeting for the window or the next approach.
        if (sent && !isNearPlum(position) && !isFarFromPlum(position)) return;
        const count = followers(s).length;
        const roofCleared = collected(s, 'roof');
        if (sent?.followers === count && sent.roofCleared === roofCleared && sent.allHome === allHome) return;
        sent = { followers: count, roofCleared, allHome };
        setBakeryHuntState(sent);
    };
}
