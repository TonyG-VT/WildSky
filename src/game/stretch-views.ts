import type { Point3 } from '../core/child-pose.ts';
import type { Runner } from '../direction/runner.ts';
import type { Line } from '../direction/sheet.ts';
import { captionWords } from '../direction/timing.ts';
import type { Mark } from './stretch-walk.ts';
import type { PointCue } from './stretch-point.ts';

export type View = { eye: Point3; aim: Point3; fov: number };
export type Shot = View & {
    in: number; follow?: 'child'; byBeat?: Record<string, Shot>; byLine?: Record<string, Shot>;
    insert?: Shot & { word: string; after?: boolean };
    anchor?: { who: 'child'; mark: Point3 };
};
type HelpView = { shot: Shot; marks: Record<string, Mark> };
export type Help = HelpView & {
    during: string[]; point: { at:string; from:string; to:string }; alt?: { deck: HelpView };
};
export type Block = {
    frame: 'world'|'ferry'; shots: Record<string, Shot>; marks: Record<string, Record<string, Mark>>;
    help?: Record<string, Help>;
    points?: Record<string, PointCue>;
};

export function needsHaven(visit: string) {
    if (visit.startsWith('ferry.')) return ['ferry.approach', 'ferry.horn', 'ferry.dock'].includes(visit);
    return !visit.startsWith('pick.');
}

// b3-ashore FIELDS, 18. Resolve the ground offset once on the cut.
// Ask and Tell share this view even if the child moves during the line.
export function anchorView(shot: Shot, at: Point3): View {
    if (!shot.anchor) return shot;
    const [x,,z] = shot.anchor.mark;
    const shift = (p: Point3): Point3 => [p[0] + (at[0]-x), p[1], p[2] + (at[2]-z)];
    return { eye: shift(shot.eye), aim: shift(shot.aim), fov: shot.fov };
}

// FIELDS.md uses the word on the live caption, so a trimmed clip, pause
// or a different reply cannot move the insert to the wrong syllable.
// `after` waits until that word has finished (3.07 cuts as "Listen" ends).
export function wordTime(line: Line, word: string, after = false) {
    const i = line.words.findIndex(([text]) => text.replace(/\p{P}+$/u, '') === word);
    if (i >= 0) {
        const span = captionWords(line)[i];
        return after ? span.end : span.start;
    }
    if (!line.words.length) return (line.start + line.end) / 2;
    throw Error('Missing shot word ' + word + ' in ' + line.caption);
}

export function handoff(block: Block, shot: Shot, run: Pick<Runner, 'held'|'upcoming'>) {
    if (run.held) return;
    // A ferry arrival can replace the insert on the very next draw.
    const next = run.upcoming;
    if (!next || (block.frame === 'ferry' && next.trigger === 'actor.arrived')) return shot;
}

export function transitionTime(steering: boolean, shot: Shot, release: Shot | undefined) {
    // Rejoining a staged shot uses its own entrance, even when release is a cut.
    return steering ? release?.in ?? .59 : shot.in;
}

export function lineShot(base: Shot, beat: Shot, id: string, line: Line | undefined, seconds: number,
    outgoing?: Shot) {
    const first = line && (base.byLine?.[line.caption] ?? base.byLine?.[id]);
    // The voice clock can reset before the next shot draws.
    // Keep its close-up through that handoff instead of replaying the opening.
    if (outgoing && outgoing === first?.insert) return outgoing;
    if (!first || seconds >= line!.end) return beat;
    const insert = first.insert;
    const cut = insert ? wordTime(line!, insert.word, insert.after) : 0;
    return insert && seconds >= cut ? insert : first;
}

// 04 Explore keeps the collision-tested eye, live heading and player drag.
// At the stairs the camera lifts for the rail. Frame the horizon too,
// using the 23 degree pitch and 62 degree lens in b3-ferry/INSPECTION.
export function horizon(rig: View): View {
    const { eye, aim } = rig;
    const flat = Math.hypot(aim[0]-eye[0],aim[2]-eye[2]);
    const low = eye[1] - flat * Math.tan(23 * Math.PI / 180);
    return { ...rig, aim:[aim[0], Math.max(aim[1],low), aim[2]], fov: Math.max(62,rig.fov) };
}

// Use the existing reminder timer. The first .4 s let Gale leave the
// wheel before "The horn!". A requested cue uses the same entrance.
export function reminderView() {
    let current: Help | undefined, active: HelpView | undefined;
    let age = 0, spoken = false, reaction = 0, released = false;
    function reset() {
        current = active = undefined;
        age = reaction = 0;
        spoken = released = false;
    }
    function update(dt: number, help: Help | undefined, deck: boolean, lead: boolean, line: Line | undefined,
        seconds: number, steering: boolean, response: number) {
        if (!help) reset();
        if (help && !current && (lead || line) && !steering) {
            current = help;
            active = deck && help.alt ? help.alt.deck : help;
        }
        if (current) {
            age += dt;
            if (line) spoken = true;
            else if (spoken) reaction += dt;
            if (steering || age >= 8) released = true;
            if (!line && !lead && (!spoken || current.point.to === 'end of the line' || reaction >= response)) reset();
        }
        const view = released ? undefined : active;
        const pointing = view && current && (reaction || line && seconds >= wordTime(line, current.point.from));
        return { view, point: pointing ? current?.point.at : undefined,
            reacting: !!view && reaction > 0, prepared: !help?.alt || age >= .4 - 1e-8 };
    }
    return { update, reset };
}
