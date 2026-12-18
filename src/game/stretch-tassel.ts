// Tassel in the first stretch. Each frame the stage hands over what it has just drawn. This works out where Tassel is
// wanted, what there is to look at and how it feels; Tassel itself (actors/tassel/core/living.ts) flies there, looks,
// reacts and keeps off faces, bodies and the rail. Deck metres aboard, world metres ashore, as in the rest of the stage.
import { Vec3, type Entity } from 'playcanvas';
import type { Body, Eye, Face, Frame, LivingCue, Mood, Reaction, Ring, Sight, Signals, Tassel } from '../actors/tassel/index.ts';
import { createRng } from '../actors/tassel/core/rng.ts';
import { add, addScaled, clamp, distance, dot, ease, length, lerp3, scale, sub, unit, type V3 } from '../actors/tassel/core/vec.ts';
import type { Scene } from '../direction/sheet.ts';
import type { Way } from '../direction/way-on.ts';
import type { Space } from './stretch-camera.ts';
import type { View } from './stretch-views.ts';
import type { Mark } from './stretch-walk.ts';

export interface TasselFrame {
    dt: number; gust: number; onLand: boolean; cut: boolean;
    scene: Pick<Scene, 'lines'> & { cast: Record<string, unknown> }; tag: string; line: string | null | undefined; choice: string | null;
    /** Where the player stands and faces, and the picture: the one drawn, and the one the camera is on its way to. */
    at: V3; view: View; space: Space;
    /** The way the boy faces as drawn, and the picture the camera is gliding to. */
    yaw?: number; destination?: View;
    /** Its place in this beat and the player's. Both are where things start, not where they must stay. */
    mark: Mark | undefined; home: Mark;
    /** The player is walking about, so Tassel keeps up with them and leaves its mark. */
    loose: boolean;
    /** A help picture, with marks of its own. */
    helping: boolean;
    /** What the tail points at. */
    points: readonly number[] | undefined;
    gateOpen: boolean; roll: number;
    island: { head: Entity; people: Record<string, Entity> } | undefined;
}

export interface TasselSignals extends Signals {
    /** Whether the player can see it at all. */
    drawn: boolean;
    space: 'deck' | 'island';
    /** The middle of its head in world metres, aboard and ashore, for whoever should look at it. */
    middle: V3;
    leading: { who: string; waiting: boolean; ahead: number } | null;
}

/** The knot's end of Tassel: the gust carries it in, and from then on it flies itself. */
export interface Companion { readonly friend: Tassel; adopt(): void; arrival(): V3 | undefined }

// What the player's answer at the bell does to it. The game takes `done` only when the count is right.
const ANSWERS: Record<string, Reaction> = { done: 'joy', doneTooFew: 'oops', doneTooMany: 'oops' };

// What each moment does to it. Anything not listed is calm and interested in whoever is talking.
const ACTS: Record<string, [Mood, Reaction?]> = {
    'gust.Knock': ['scared'], 'gust.Level': ['scared'],
    'tassel.Curl': ['asleep'], 'tassel.Stir': ['sad'], 'tassel.Woke': ['curious', 'startle'], 'tassel.Ask': ['curious'],
    'tassel.Hello': ['curious', 'greet'], 'tassel.React': ['happy', 'joy'], 'tassel.Answer': ['happy'], 'tassel.Up': ['happy', 'flick'],
    'loom.Gather': ['curious'], 'loom.Look': ['curious'], 'loom.Loom': ['curious'], 'loom.Tangle': ['sad', 'oops'],
    'loom.Loose': ['sad'], 'loom.Tail': ['proud', 'flick'],
    'name.Ask': ['curious'], 'name.Take': ['happy', 'joy'], 'name.Land': ['happy'], 'name.Hi': ['happy', 'greet'], 'name.Idea': ['curious'],
    'name.Mine': ['proud'], 'name.Stay': ['happy', 'nod'], 'name.Stuck': ['sad', 'oops'], 'name.Light': ['curious'], 'name.Free': ['happy', 'joy'],
    'islands.Walk': ['happy', 'beckon'], 'islands.Rail': ['curious'], 'islands.Three': ['proud', 'nod'], 'islands.Cloud': ['curious', 'startle'],
    'islands.Four': ['happy', 'joy'], 'islands.Proud': ['proud'],
    'approach.Falls': ['curious'], 'approach.Kick': ['brace', 'startle'], 'approach.Mill': ['curious'], 'approach.Answer': ['happy', 'nod'],
    'horn.Go': ['leading', 'beckon'], 'horn.Ready': ['curious'], 'horn.Pull': ['brace'], 'horn.Blow': ['happy', 'startle'], 'horn.Proud': ['proud', 'joy'],
    'dock.Touch': ['brace', 'startle'], 'dock.Rock': ['brace'], 'dock.Gate': ['happy', 'flick'],
    'gap.Warn': ['scared', 'startle'], 'gap.Roots': ['curious'], 'gap.Go': ['leading'], 'gap.Ready': ['leading', 'beckon'], 'gap.Leap': ['brace'],
    'gap.Land': ['happy', 'joy'],
    'climb.Crates': ['leading'], 'climb.Climb': ['leading', 'beckon'], 'climb.Top': ['happy', 'joy'], 'climb.Slide': ['happy', 'startle'],
    'rafi.Run': ['curious', 'startle'], 'rafi.Upset': ['sad'], 'rafi.Nose': ['curious'], 'rafi.Laugh': ['happy', 'joy'], 'rafi.Please': ['curious'],
    'rafi.React': ['happy', 'nod'], 'rafi.Lead': ['leading', 'beckon'],
    'gale-again.Balloon': ['curious'], 'gale-again.Toot': ['happy', 'startle'], 'gale-again.Away': ['sad'],
    'walk.Jerk': ['scared', 'startle'], 'walk.Shake': ['scared'], 'walk.Ask': ['curious'], 'walk.Street': ['leading'],
    'orin.Hammer': ['curious', 'startle'], 'orin.Listen': ['curious'],
    'bea.Kick': ['brace', 'startle'], 'bea.Tip': ['scared', 'startle'], 'bea.Scold': ['sad', 'oops'], 'bea.React': ['happy', 'nod'],
    'mara.Kick': ['brace', 'startle'], 'mara.Welcome': ['happy', 'greet'], 'mara.Send': ['leading'],
    'detour.Kick': ['brace', 'startle'], 'detour.Send': ['leading'],
    'arrive.Snore': ['curious', 'startle'], 'arrive.Growl': ['scared', 'startle'], 'arrive.SnoringMet': ['curious'], 'arrive.Snoring': ['curious'],
    'arrive.Windmill': ['curious'],
    'alone.Wave': ['happy', 'greet'], 'alone.Call': ['happy', 'flick'], 'alone.Come': ['leading', 'beckon'],
    'bell.Invite': ['curious'], 'bell.Rope': ['curious'], 'bell.Pull1': ['happy', 'startle'], 'bell.Pull2': ['happy', 'nod'], 'bell.Pull3': ['happy', 'nod'],
    'bell.Decide': ['curious'], 'bell.Write': ['curious'], 'bell.Counted': ['proud', 'joy'],
    'ask.Everybody': ['happy', 'startle'], 'ask.React': ['happy', 'nod'], 'ask.Call': ['curious', 'startle'], 'ask.Go': ['leading', 'joy'],
};

/** Wind that comes and goes. It never settles on a number and never repeats. */
function weather(seed: string) {
    const rng = createRng(seed);
    let from: V3 = [0, 0, 0], to: V3 = [0, 0, 0], at = 1, long = 0, now: V3 = [0, 0, 0], where = '';
    return (dt: number, place: 'deck' | 'calm' | 'cabin' | 'shore'): V3 => {
        at += dt;
        if (at >= long || place !== where) {
            where = place;
            from = now;
            const [low, high] = { deck: [.5, 3.2], calm: [.25, 1.3], cabin: [.12, .5], shore: [.2, 1.25] }[place]!;
            // Mostly middling, now and then a real gust.
            const gust = rng.float(), speed = low! + (high! - low!) * (gust < .2 ? rng.range(.75, 1) : rng.range(0, .6));
            const a = place === 'deck' ? Math.PI + rng.range(-.5, .5) : place === 'calm' ? Math.PI + rng.range(-1.2, 1.2) : rng.range(0, Math.PI * 2);
            to = [Math.cos(a) * speed, rng.range(-.12, .32) * speed, Math.sin(a) * speed];
            at = 0;
            long = rng.range(.7, 3.1);
        }
        return now = lerp3(from, to, ease(clamp(at / Math.min(long, 1.5), 0, 1)));
    };
}

const main: readonly (readonly [number, number])[] = [[4.48, 2.38], [5.36, 2.14], [6.15, 1.58], [6.67, .92], [6.93, .02]];
/** The rail across the front of the helm deck, 6 cm in from the real one, as the sides are. */
const FRONT = -2.66;
/** The inside of the rail where Tassel is. The helm is narrower than the main deck and widens down the stairs. */
function railAt(p: V3, front: number): Ring {
    if (p[1] > 1.95 && p[0] < -1.5) {
        const z = 2.02 + .3 * clamp((p[0] - .4 + 2.6) / 1, 0, 1);
        return [[-6.37, -z], [front, -z], [front, z], [-6.37, z]];
    }
    return [[-6.74, -2.32], ...main.map(([x, z]) => [x, -z] as const), ...[...main].reverse().map(([x, z]) => [x, z] as const), [-6.74, 2.32]];
}
/** What the picture keeps free of Tassel: a strip of 5% along each edge, Skip and Ask Tassel, the menu, and a caption of two
 *  rows or the replies. The sizes are those in ferry.css, stretch.css, menu.css and card.css. In picture heights from the middle. */
function frameOf(wide: number, high: number): Frame {
    const text = clamp(.01 * wide, 12, 18), words = clamp(Math.min(.02 * wide, .037 * high), 18, 32);
    const card = Math.min(.74 * wide, 990) / 2, top = Math.max(.034 * high, 14) + Math.max(2.6 * words + 2 * clamp(.0155 * high, 10, 18) + 8, 88);
    const x = (px: number) => px / high - wide / high / 2, y = (px: number) => .5 - px / high;
    return { edge: .05, areas: [[x(0), y(18 + 2.7 * text), x(22 + 14 * text), y(0)], [x(wide - 102), y(102), x(wide), y(0)],
        [-card / high, -.5, card / high, top / high - .5]] };
}
const inCabin = ([x, y]: V3) => x < -2.5 && y < 1.9;
/** Everything that stops a body, as in the camera's own test (stretch-camera.ts). */
const SOLID = 1 | 2 | 8 | 16 | 32 | 64;

export function tasselCompanion(actors: { root: Entity; boy: Entity; gale: Entity; companion: Companion }, camera: Entity) {
    const { friend, adopt, arrival } = actors.companion;
    adopt();
    const rng = createRng('stretch-tassel'), wind = weather('stretch-wind');
    const aboard = { child: actors.boy.findByName('Plain head') as Entity, gale: actors.gale.findByName('Plain head') as Entity };
    const heads = new Map<Entity, Entity | null>();
    let rope: Entity | null = null, galeArms: Entity[][] | undefined;
    let here: V3 | undefined, land = false, tag = '', lineNow: string | null | undefined, lineFor = 0, choice: string | null = null;
    let wasAt: V3 | undefined, going: V3 = [0, 0, 0], side = 1, sideFor = 9, still = 0, hit = false;
    let markNow: Mark | undefined, via: readonly V3[] | undefined;
    let errand: { off: V3; until: number } | undefined, nextErrand = 4, clock = 0;
    let frame: Frame | undefined, framed = '', slow = 0;
    let front = 0, way: Way | null = null, route: V3[] = [], stop = 0, waited = 0, fetching = 0, arrived = false, trip: readonly V3[] | undefined, ahead = 0;

    /** Where everybody's head and body are in this picture. */
    function cast(f: TasselFrame) {
        const faces: Face[] = [], bodies: Body[] = [], seen: Record<string, V3> = {};
        const back = f.onLand ? undefined : actors.root.getWorldTransform().clone().invert();
        const local = (node: Entity): V3 => {
            const p = node.getPosition(), q = back ? back.transformPoint(p, new Vec3()) : p;
            return [q.x, q.y, q.z];
        };
        const person = (id: string, head: V3, feet: V3, face: number, r: number) => {
            faces.push({ id, at: head, r: face });
            bodies.push({ id, a: add(feet, [0, r + .05, 0]), b: [feet[0], Math.max(feet[1] + r + .06, head[1] - .24), feet[2]], r });
            bodies.push({ id, a: head, b: head, r: face + .025 });
            seen[id] = head;
        };
        person('child', local(f.onLand && f.island ? f.island.head : aboard.child), f.at, .175, .2);
        if (!f.onLand) {
            person('gale', local(aboard.gale), local(actors.gale), .185, .27);
            // Her arms reach out to the wheel and point at things. They count as bodies, with room round the mitten so Tassel never looks held.
            galeArms ??= ['Sleeve', 'Forearm', 'Glove'].map((name) => actors.gale.find('name', name) as Entity[]);
            const [upper, fore, mitten] = galeArms;
            for (let i = 0; i < mitten.length; i++) {
                if (upper[i] && fore[i]) bodies.push({ id: 'gale', a: local(upper[i]), b: local(fore[i]), r: .1 });
                if (fore[i]) bodies.push({ id: 'gale', a: local(fore[i]), b: local(mitten[i]), r: .15 });
            }
        } else for (const [id, who] of Object.entries(f.island?.people ?? {})) {
            if (!who.enabled) continue;
            if (!heads.has(who)) heads.set(who, who.findByName('head') as Entity | null);
            const head = heads.get(who), feet = local(who), size = who.getLocalScale().y;
            person(id, head ? local(head) : add(feet, [0, 1.24 * size, 0]), feet, .21 * size, .28 * size);
        }
        // The bell hangs between the player and the camera at the perches. Its rope, cone and post cut a face in two as well as a
        // person would, so they count as bodies.
        if (f.onLand && f.island && /^(arrive|bell|ask)\./.test(f.tag)) {
            rope ??= f.island.head.root.findByName('Bell cord') as Entity | null;
            if (rope) {
                const [x, , z] = local(rope);
                bodies.push({ id: 'bell', a: [x, .74, z], b: [x, 1.66, z], r: .03 }, { id: 'bell', a: [x, 1.86, z], b: [x, 1.98, z], r: .15 },
                    { id: 'bell', a: [x - .3, 1.36, z], b: [x - .3, 2.1, z], r: .05 });
            }
        }
        return { faces, bodies, seen };
    }

    /** Beside the player's head in the picture, a little farther off than it, and ahead of them while they walk. */
    function beside(f: TasselFrame, head: V3): V3 {
        const eye = f.view.eye, off = unit([head[0] - eye[0], 0, head[2] - eye[2]]), right: V3 = [-off[2], 0, off[0]];
        const pace = length(going), across = dot(going, right);
        if (Math.abs(across) > .55 && Math.sign(across) !== side && sideFor > 1.1) { side = Math.sign(across); sideFor = 0; }
        const at = (s: number): [V3, number] => {
            let p = addScaled(addScaled(add(head, [0, .13, 0]), right, s * (inCabin(head) ? .46 : .64)), off, .26);
            p = add(p, scale(going, Math.min(.36, .6 / Math.max(pace, .01))));
            if (errand) p = add(p, add(scale(right, s * errand.off[0]), add(scale(off, errand.off[2]), [0, errand.off[1], 0])));
            // Nothing solid may stand between it and the player.
            const ray = f.space.world.ray([...head], [...p], SOLID), far = distance(head, p);
            const free = ray.hit ? Math.max(0, ray.fraction * far - .22) : far;
            return [lerp3(head, p, free / far), free];
        };
        const [spot, room] = at(side);
        if (room > .5) return spot;
        const [other, more] = at(-side);
        if (more <= room + .1) return spot;
        if (sideFor > .6) { side = -side; sideFor = 0; }
        return other;
    }

    /** The way on from the player: the way's own points, less those already behind. Another floor counts as far off. */
    function plan(from: V3, to: Way): V3[] {
        const points = [...(to.via ?? []), to.place] as V3[], far = (a: V3, b: V3) => Math.hypot(a[0] - b[0], 3 * (a[1] - b[1]), a[2] - b[2]);
        let first = 0, least = far(from, points[0]!);
        for (let i = 1; i < points.length; i++) {
            const a = points[i - 1]!, d = sub(points[i]!, a), t = clamp(dot(sub(from, a), d) / (dot(d, d) || 1), 0, 1);
            const gap = far(from, addScaled(a, d, t));
            if (t > 0 && gap < least - .05) { least = gap; first = i; }
        }
        return [from, ...points.slice(first)];
    }
    const reach = (path: readonly V3[]) => path.slice(1).reduce((sum, p, i) => sum + distance(path[i]!, p), 0);
    function alongRoute(s: number): V3 {
        for (let i = 1; i < route.length; i++) {
            const long = distance(route[i - 1]!, route[i]!);
            if (s <= long || i === route.length - 1) return lerp3(route[i - 1]!, route[i]!, long ? clamp(s / long, 0, 1) : 1);
            s -= long;
        }
        return route.at(-1)!;
    }
    function nearest(p: V3): [number, number] {
        let best = 0, least = Infinity, before = 0;
        for (let i = 1; i < route.length; i++) {
            const a = route[i - 1]!, d = sub(route[i]!, a), long = length(d);
            const t = long ? clamp(dot(sub(p, a), d) / (long * long), 0, 1) : 0, gap = distance(p, addScaled(a, d, t));
            if (gap < least) { least = gap; best = before + t * long; }
            before += long;
        }
        return [best, least];
    }

    /** Fly on a little, look at the thing, look back, wait, and go on when they follow. */
    function guide(f: TasselFrame, head: V3, to: Way): { goal: V3; look: Sight; waiting: boolean } {
        const target: Sight = { id: to.who, at: to.lookAt }, player: Sight = { id: 'child', at: head };
        let [done, off] = route.length ? nearest(f.at) : [0, 99];
        if (off > 3) {
            route = plan(f.at, to);
            done = 0;
            stop = Math.min(reach(route), 2);
            trip = undefined;
            waited = 0;
        }
        const total = reach(route), there = total - done < 1.25;
        if (fetching > 0) {
            fetching -= f.dt;
            if (fetching <= 0) { stop = Math.min(total, done + 1.9); waited = 0; trip = undefined; friend.react('beckon'); }
            return { goal: beside(f, head), look: player, waiting: true };
        }
        if (stop < total - .05 && stop - done < 1.2) {
            const last = stop;
            stop = Math.min(total, done + 2.35);
            waited = 0;
            // Round the corners of the way, never through them.
            let s = 0;
            trip = route.slice(0, -1).filter((p, i) => (s += i ? distance(route[i - 1]!, p) : 0) > last + .1 && s < stop - .1).map((p) => add(p, [0, 1.3, 0]));
        }
        ahead = stop - done;
        const foot = alongRoute(stop), next = alongRoute(Math.min(total, stop + .4)), from = alongRoute(Math.max(0, stop - .5));
        const on = unit([next[0] - from[0], 0, next[2] - from[2]]), right: V3 = [-on[2], 0, on[0]];
        const goal = add(addScaled(foot, right, .3 * side), [0, stop >= total - .05 ? 1.36 : 1.24, 0]);
        // The picture may hold it short of the place itself. Then it waits where it is.
        const waiting = !!here && (distance(here, goal) < .75 || slow > .5);
        if (waiting) {
            const before = waited;
            waited += f.dt;
            if (there) { if (!arrived) { arrived = true; friend.react('nod'); } }
            else {
                for (const when of [1.5, 4.6]) if (before < when && waited >= when) friend.react('beckon');
                if (waited > 7.2) { fetching = 2.6; waited = 0; }
            }
        }
        const lookAhead = waiting && (waited < .95 || waited % 4.1 > 3.1 || there && waited % 3.4 < 1.5);
        return { goal, look: lookAhead ? target : player, waiting };
    }

    function draw(f: TasselFrame): void {
        if (!friend.entity.enabled) { here = undefined; hit = false; return; }
        clock += f.dt;
        const { scene } = f, changed = f.onLand !== land;
        land = f.onLand;
        const { faces, bodies, seen } = cast(f), head = seen.child!;
        const spoken = f.line ? scene.lines[f.line] : undefined;
        if (f.line !== lineNow) { lineNow = f.line; lineFor = 0; } else lineFor += f.dt;

        // How the player moves, smoothed over about a fifth of a second.
        const step = wasAt && f.dt > 0 && !changed && !f.cut ? sub(f.at, wasAt) : undefined;
        const fast = step && length(step) < .6 ? scale([step[0], 0, step[2]], 1 / f.dt) : undefined;
        going = lerp3(going, fast ?? [0, 0, 0], 1 - Math.exp(-f.dt / .16));
        wasAt = f.at;
        sideFor += f.dt;
        still = length(going) > .25 ? 0 : still + f.dt;

        // Now and then, with nothing going on, it goes to see something and comes back.
        if (errand && (clock > errand.until || still < .2)) errand = undefined;
        if (!errand && still > 1.5 && clock > nextErrand) {
            errand = { off: [rng.range(-.04, .42), rng.range(-.2, .34), rng.range(-.05, .45)], until: clock + rng.range(1.7, 3.4) };
            nextErrand = errand.until + rng.range(2.2, 6.5);
            if (f.loose && rng.float() < .4 && sideFor > 4) { side = -side; sideFor = 0; }
        }

        const [mood, reaction] = ACTS[f.tag] ?? [spoken?.speaker === 'tassel' ? 'happy' : 'calm' as Mood];
        if (f.tag !== tag) { tag = f.tag; if (reaction) friend.react(reaction); }
        if (f.choice !== choice) { choice = f.choice; if (choice) friend.react('nod'); }

        const coming = arrival();
        if (!hit && f.gust >= 1.2 && f.gust < 3) friend.react('startle');
        hit = f.gust >= 1.2;

        const leads = way && (way.space === 'island') === land ? way : null;
        const atMark = !!f.mark && (f.helping || !f.loose && distance(f.at, f.home.position) < .95);
        // A scene's own mark comes before showing the way: there the player isn't walking.
        const led = leads && !coming && !atMark ? guide(f, head, leads) : undefined;
        let goal: V3, keepUp = false;
        if (coming) goal = coming;
        else if (led) goal = led.goal;
        else if (atMark) goal = f.mark!.position;
        else { goal = beside(f, head); keepUp = true; }

        // Legs to fly: round the corners of the way, the mark's own points, or the cabin's doorway.
        if (led) via = trip;
        else if (atMark) { if (f.mark !== markNow) via = f.mark!.via; } else if (markNow || trip) via = undefined;
        markNow = atMark ? f.mark : undefined;
        if (!led) { trip = undefined; if (route.length && !leads) route = []; }
        const doorway = !land && here && !coming && inCabin(here) !== inCabin(goal);
        if (doorway && !via?.length) via = inCabin(here!) ? [[-3, 1.2, -.62], [-1.7, 1.25, -.62]] : [...(here![1] > 1.9 ? [[-1.1, 2.6, -.62] as V3] : []), [-1.7, 1.25, -.62], [-3, 1.2, -.62]];

        // Whoever speaks, what they speak of, then back to the player.
        const sight = (id: string | null | undefined): Sight | undefined => {
            if (!id || id === 'tassel') return undefined;
            const at = seen[id === 'boy' ? 'child' : id] ?? scene.cast[id];
            return Array.isArray(at) && at.length === 3 ? { id, at: at as unknown as V3 } : undefined;
        };
        const player: Sight = { id: 'child', at: head }, subject = sight(spoken?.subject);
        const shown: Sight | undefined = f.points ? { id: 'shown', at: f.points as unknown as V3 } : undefined;
        const others = Object.entries(seen).filter(([id, at]) => id !== 'child' && distance(at, head) < 7).map(([id, at]) => ({ id, at }));
        let look: Sight = player;
        if (led) look = led.look;
        else if (shown) look = lineFor % 3.3 < 1.6 ? shown : player;
        else if (spoken?.speaker === 'tassel') look = subject && lineFor < 1.15 ? subject : sight(spoken.listener) ?? player;
        else if (spoken) look = subject && lineFor > 1.3 && lineFor < 2.6 ? subject : sight(spoken.speaker) ?? player;
        const glances = [player, ...others, ...(subject ? [subject] : []), ...(shown ? [shown] : []), ...(leads ? [{ id: leads.who, at: leads.lookAt as V3 }] : [])];

        const flying = !land && !f.gateOpen, size = camera.camera?.system?.app?.graphicsDevice?.clientRect ?? { width: 0, height: 0 };
        const eyeOf = (view: View): Eye => ({ at: view.eye as V3, forward: unit(sub(view.aim as V3, view.eye as V3)),
            fov: view.fov * Math.PI / 180, aspect: camera.camera!.aspectRatio });
        const shape = size.width + 'x' + size.height;
        if (shape !== framed && size.height > 0) { framed = shape; frame = frameOf(size.width, size.height); }
        const shot = eyeOf(f.destination ?? f.view), facing = (f.yaw ?? f.home.yaw) * Math.PI / 180, sees = (from: V3, to: V3) => !f.space.world.ray([...from], [...to], SOLID).hit;
        const cabin = !land && inCabin(here ?? goal);
        const air = wind(f.dt, cabin ? 'cabin' : land ? 'shore' : f.tag.startsWith('dock') ? 'calm' : 'deck');
        // The helm deck is railed across its front too. With the player up there it stays behind that rail, unless it shows the way
        // down. The rail shuts behind it, so it is never snatched back in.
        const cut = !here || changed || f.cut && distance(here, goal) > .8 && !coming;
        const behind = !land && f.at[1] > 1.95 && f.at[0] < -2.5 && (led || atMark ? goal[0] < -2.2 : true);
        front = !behind ? 0 : cut ? FRONT : Math.max(FRONT, Math.min(front, here![0] + .7) - f.dt * .9);
        const rail = !flying ? undefined : railAt(here ?? goal, front);
        const asleep = mood === 'asleep' && atMark;
        const cue: LivingCue = {
            goal, look, glances, mood: led ? 'leading' : asleep || mood !== 'asleep' ? mood : 'calm',
            ...(keepUp && { drift: going, keepUp }), ...(via && { via }), ...(coming && { carried: true }),
            ...(asleep && { floor: 0 }), ...(shown && { point: shown.at }),
            // A new picture may find it somewhere else. It never jumps while the player is watching.
            cut,
            talking: spoken?.speaker === 'tassel', wind: air, air: clamp(length(air) / 2.6, .12, 1), home: head,
            facing: [Math.sin(facing), 0, Math.cos(facing)], shot, ...(frame && { frame }),
            open: (x) => sees(shot.at, x) && sees(head, x),
            around: { faces, bodies, eye: eyeOf(f.view),
                ...(rail && { rail }), ...(coming && { touch: 'child' }) },
        };
        const pose = friend.live(cue, f.dt), was = here;
        here = pose.p;
        slow = was && distance(was, here) < .006 * Math.max(1, f.dt * 60) ? slow + f.dt : 0;
        if (land) {
            friend.parts.root.setPosition(...pose.p);
            friend.parts.root.setRotation(...pose.q);
        }
    }

    return {
        draw,
        /** Shows the way there, waiting for the player as it goes. Null brings it back to them. Calling it again with the same
         *  way changes nothing, so it may be called every frame. */
        lead(next: Way | null) {
            if (next && way && next.who === way.who && next.space === way.space && distance(next.place, way.place) < .05) { way = next; return; }
            way = next;
            route = [];
            trip = undefined;
            waited = fetching = ahead = 0;
            arrived = false;
        },
        react: (kind: Reaction) => friend.react(kind),
        /** The player has just answered: `name` is the action the game took. */
        answered(name: string) { if (ANSWERS[name]) friend.react(ANSWERS[name]); },
        /** Read only. Null until it has been drawn once. */
        signals(): TasselSignals | null {
            const now = friend.signals(), p = friend.parts.body.getPosition();
            return now && { ...now, drawn: friend.entity.enabled, space: land ? 'island' : 'deck', middle: [p.x, p.y, p.z],
                leading: way && route.length ? { who: way.who, waiting: waited > 0 || fetching > 0, ahead } : null };
        },
    };
}
