import { onChildPose, type ChildPose } from '../core/child-pose.ts';
import { hasArrived } from '../core/next-place.ts';
import { nextPlaceOf } from '../core/story-run.ts';
import type { StoryIsland } from '../game/morning/story.ts';
import { storyPart } from './card.ts';
import type { Part } from './part.ts';

/** Walk to the next scripted spot. On arrival, either finish or let a card finish the part. */
export function walkPart(id: string, nextId: string, hint: (pose: ChildPose) => string, arrival?: Part): Part {
    const start = storyPart(id).spot;
    const target = nextPlaceOf(storyPart(nextId));
    if (!start || !target) throw new Error(`Missing island spot for ${id} or ${nextId}`);
    // The marks describe where the characters stand. Face along the path between them.
    const facing = Math.atan2(target.pos[0] - start.pos[0], target.pos[2] - start.pos[2]) * 180 / Math.PI;
    let island: StoryIsland;
    let off: (() => void) | undefined;
    return {
        id,
        setUp(shell, sky, morning) {
            if (!morning) throw new Error(`${id} needs the morning island`);
            island = morning;
            return arrival?.setUp(shell, sky, morning);
        },
        async start(run) {
            await island.walk({ position: [...start.pos], facing });
            off = onChildPose((pose) => {
                if (!pose) return;
                island.hint(hint(pose));
                if (!pose.grounded || !hasArrived(target, ...pose.position)) return;
                off?.();
                if (arrival) void arrival.start(run);
                else void run.finished();
            });
        },
        async stop() {
            off?.();
            island.hint('');
            await arrival?.stop();
        }
    };
}
