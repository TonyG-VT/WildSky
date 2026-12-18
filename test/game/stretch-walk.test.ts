import { expect, it } from 'vitest';
import blocking from '../../content/story/blocking.json';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import type { Point3 } from '../../src/core/child-pose.ts';
import { length, sub } from '../../src/core/sky/vec.ts';
import { atHelm, followMark, markWalk, type Mark } from '../../src/game/stretch-walk.ts';
import { deckWalk } from '../../src/parts/ferry/walk-board.mjs';

const horn = blocking['ferry.horn'];
const help = horn.help['1.42'];
const approach = blocking['ferry.approach'].marks;
const walkRate = 1.2;

it('places Rafi at each cut for the call to Mara, then walks her down the marked hill', () => {
    const { Welcome, Tell, Send, Down } = blocking['town.mara'].marks;
    const route = markWalk('rafi');
    for (const [tag, from, to] of [['mara.Tell', Welcome, Tell], ['mara.Send', Tell, Send]] as const) {
        const origin = from.rafi.position as Point3;
        const mark = to.rafi as Mark;
        expect(length(sub(origin, mark.position))).toBeGreaterThan(2);
        route.approach(tag, origin, mark);
        // No in-between pose means the stage draws the new mark on the first frame.
        expect(route.step(1 / 60)).toBeUndefined();
        expect(route.active).toBe(false);
    }
    route.approach('mara.Down', Send.rafi.position as Point3, Down.rafi as Mark);
    expect(route.active).toBe(true);
    expect(route.step(1 / 60)?.speed).toBeGreaterThan(0);
});

it('takes Gale down the stairs, the child out through the gate and Rafi round the hill stones', () => {
    const { Gate } = blocking['way-in.gap'].marks;
    const { Send, Down } = blocking['town.mara'].marks;
    const trips: ['child'|'gale'|'rafi', Point3, Mark, number][] = [
        ['child',[30.4,1.027,10.05],Gate.child as Mark,2],
        ['gale',[35.95,3.127,8.85],Gate.gale as Mark,8],
        ['rafi',Send.rafi.position as Point3,Down.rafi as Mark,9]
    ];
    for (const [actor,start,end,count] of trips) {
        const route = markWalk(actor);
        expect(end.via).toHaveLength(count);
        route.go(start,end);
        let last = start;
        for (const point of [...end.via!,end.position]) {
            const leg = length(sub(point,last));
            const pose = route.step(leg / (actor === 'child' ? walkRate : 1))!;
            expect(pose.position).toEqual(point);
            last = point;
        }
        expect(route.active).toBe(false);
    }
});

it('visits each corner on the move from the bow to the helm, then turns to the mark', () => {
    const from = approach.Out.child as Mark;
    const to = approach.Falls.child as Mark;
    const child = markWalk('child');
    child.go(from.position, to);
    let at = from.position, elapsed = 0;
    for (const point of [...to.via!, to.position]) {
        const seconds = length(sub(point, at)) / walkRate;
        const pose = child.step(seconds)!;
        elapsed += seconds;
        expect(pose.position).toEqual(point);
        if (point === to.position) expect(pose.yaw).toBe(to.yaw);
        at = point;
    }
    expect(elapsed).toBeCloseTo(11.50, 2);
    expect(child.active).toBe(false);
});

it('carries surplus time into the next segment and does not change the data', () => {
    const tassel = markWalk('tassel');
    const from = blocking['ferry.gust'].marks.Knock.tassel as Mark;
    const to = blocking['ferry.gust'].marks.Level.tassel as Mark;
    const original = structuredClone(to);
    tassel.go(from.position, to);
    expect(tassel.step(.65)!.position[1]).toBeLessThan(to.via![0][1]);
    const arrival = tassel.step(1.13)!;
    expect(arrival.position).toEqual(to.position);
    expect(arrival.yaw).toBe(to.yaw);
    expect(to).toEqual(original);
});

it.each([help, help.alt.deck])('stages the turn round the wheel and reverses the same help route', ({ marks }) => {
    const gale = markWalk('gale');
    const home = horn.marks.Go.gale as Mark;
    const stair = marks.gale as Mark;
    gale.go(home.position, stair);
    expect(gale.step(.95)!.position).toEqual(stair.via![0]);
    const pose = gale.step(.41)!;
    expect(pose.position).toEqual(stair.position);
    expect(pose.yaw).toBe(stair.yaw);
    gale.go(pose.position, home, stair);
    expect(gale.step(length(sub(stair.position, stair.via![0])))!.position).toEqual(stair.via![0]);
    expect(gale.step(.95)!.position).toEqual(home.position);
});

it('does not send a player who walked down the steps back up to the helm', () => {
    const child = markWalk('child');
    const ready = horn.marks.Ready.child as Mark;
    child.join([.3,0,1.94], horn.marks.Go.child as Mark, ready);
    const arriving = child.step(.4)!;
    expect(arriving.position[0]).toBeGreaterThan(.3);
    expect(arriving.position[1]).toBe(0);
    expect(child.step(.3)!.position).toEqual(ready.position);
});

it('finishes the last leg to the knob when Pull is pressed before the turn', () => {
    const path = markWalk('child');
    const from: Point3 = [.04,0,1.83];
    path.join(from,horn.marks.Go.child as Mark,horn.marks.Ready.child as Mark);
    let at = from;
    let yaw = 77;
    const press = {
        place(p: Point3, heading: number) { at = p; yaw = heading; },
        step() {
            return { skip:true, steering:false, frame:{ child:{ jumping:false } }, yaw, position:at };
        }
    } as unknown as Parameters<typeof followMark>[0];
    for (let i=0; i<150 && path.active; i++) followMark(press,path,1/60,false,174);
    expect(at).toEqual(horn.marks.Pull.child.position);
    expect(path.active).toBe(false);
});

it('uses the live follow view once per guided step and still resets it on an actual arrival', async () => {
    const { walk } = deckWalk(await loadAmmo());
    const idle = { walk: 0, turn: 0, run: false, jump: false, held: false, lookYaw: 0, lookPitch: 0, distanceIndex: 0 };
    const from = approach.Out.child as Mark;
    walk.place(from.position, from.yaw);
    const live = walk.step(1/60, idle);
    const [x, y, z] = from.position;
    walk.place([x - walkRate/60, y, z], from.yaw + 174/60, false, true);
    const staged = walk.step(0, idle);
    expect(staged.drawn[0]).toBeCloseTo(x - walkRate/60);
    expect(staged.camera).toEqual(live.camera);
    const arrival = approach.Falls.child as Mark;
    walk.place(arrival.position, arrival.yaw);
    expect(walk.step(0, idle).camera.pos).not.toEqual(live.camera.pos);
});

it('drives the deck gait, then hands the same frame to real input and never resumes', async () => {
    const { walk } = deckWalk(await loadAmmo());
    const idle = { walk: 0, turn: 0, run: false, jump: false, held: false, lookYaw: 0, lookPitch: 0, distanceIndex: 0 };
    const steering = { ...idle, walk: 1 };
    let sample = idle;
    let placements = 0;
    const real = {
        place(at: Point3, yaw: number, keepInput?: boolean) {
            expect(keepInput).toBe(true);
            placements++;
            walk.place(at, yaw, false, keepInput);
        },
        step(dt: number) {
            const frame = walk.step(dt, sample);
            const moving = sample !== idle;
            return { frame, position: frame.drawn, yaw: frame.child.facing, skip: moving, steering: moving, looking: false,
                mode: frame.child.mode, jump: false, speed: 0, moving, interact: false,
                eye: frame.camera.pos, aim: frame.camera.look };
        }
    };
    const route = markWalk('child');
    const from = approach.Out.child as Mark;
    const to = approach.Falls.child as Mark;
    walk.place(from.position, from.yaw);
    route.go(from.position, to);
    const first = followMark(real, route, 1/60, false, 174);
    expect(first.steering).toBe(false);
    expect(first.speed).toBeCloseTo(walkRate);
    expect(first.frame.child.velocity[0]).toBeLessThan(0);
    sample = steering;
    expect(followMark(real, route, 1/60, false, 174).steering).toBe(true);
    expect(route.active).toBe(false);
    sample = idle;
    followMark(real, route, 1/60, false, 174);
    expect(placements).toBe(1);

    // Restart on a fresh beat and follow every leg up the real stairs.
    walk.place(from.position, from.yaw);
    route.go(from.position, to);
    let final = first, onStairs = false;
    for (let n = 0; route.active && n < 13 * 60; n++) {
        final = followMark(real, route, 1/60, false, 174);
        onStairs ||= final.frame.child.onStairs;
        expect(final.frame.child.grounded, 'airborne at ' + final.position).toBe(true);
    }
    expect(route.active).toBe(false);
    expect(onStairs).toBe(true);
    expect(length(sub(final.position, to.position))).toBeLessThan(.01);
    expect(final.yaw).toBeCloseTo(to.yaw);
});

it('counts both decks and the stairs when the player reaches Gale', () => {
    const gather = blocking['ferry.loom'].marks.Gather;
    const gale = gather.gale.position as Point3;
    // Real arrival followed by one more frame with W down. Both are
    // already in the horizontal radius, still below the helm.
    expect(atHelm([-1.74, 1.42, 1.80], gale)).toBe(true);
    expect(atHelm([-1.77, 1.44, 1.80], gale)).toBe(true);
    expect(atHelm([-3.11,0,.39], gale)).toBe(true);
    expect(atHelm([-2.9, 2.1, 1.78], gale)).toBe(true);
    expect(atHelm(gather.child.position as Point3, gale)).toBe(true);
    expect(atHelm([0, 2.1, 0], gale)).toBe(false);
});
