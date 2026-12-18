import { Entity, GraphNode, Vec3 } from 'playcanvas';
import { expect, it } from 'vitest';
import blocking from '../../content/story/blocking.json';
import { group } from '../../src/game/morning/props.ts';
import { pierCrowd, pierPeoplePresent } from '../../src/game/stretch-crowd.ts';
import { flight } from '../../src/parts/ferry/flight.ts';

function stage() {
    const root = new Entity();
    const draw = pierCrowd(root, (parent, name, _kind, _coat, x, y, z) => group(parent, name, x, y, z));
    const crowd = root.findByName('Shore greeting')!;
    return { crowd, people: crowd.children, draw };
}

it('keeps the horn people from the call through the town, and hides them before it', () => {
    expect(pierPeoplePresent('ferry', 'approach')).toBe(false);
    expect(pierPeoplePresent('ferry', 'early-horn')).toBe(false);
    expect(pierPeoplePresent('ferry', 'horn')).toBe(true);
    expect(pierPeoplePresent('ferry', 'dock')).toBe(true);
    expect(pierPeoplePresent('way-in', 'gap')).toBe(true);
    expect(pierPeoplePresent('town', 'orin')).toBe(true);
    expect(pierPeoplePresent('roost', 'bell')).toBe(true);
    expect(pierPeoplePresent('pick', 'title')).toBe(false);
});

it('raises the dock hands on Shore and keeps waving through Proud, including on reload', () => {
    const { people, draw } = stage();
    const hands = people.map(p => p.findByName('Elbow')!.findByName('hand')!);
    expect(hands).toHaveLength(3);
    draw(true, 'Blow', 3, 1);
    for (const hand of hands) expect(hand.getPosition().y).toBeLessThan(2);
    draw(true, 'Shore', 4, .8);
    const raised = hands.map(h => h.getPosition().clone());
    for (const hand of raised) expect(hand.y).toBeGreaterThan(2.26);
    draw(true, 'Proud', 4, 0);
    hands.forEach((h, i) => expect(h.getPosition().equals(raised[i])).toBe(true));
    const restored = stage();
    restored.draw(true, 'Proud', 4, 0);
    restored.people.forEach((p, i) =>
        expect(p.findByName('Elbow')!.findByName('hand')!.getPosition().equals(raised[i])).toBe(true));
    const positions = Array.from({length: 30}, (_, frame) => {
        draw(true, 'Proud', 4 + frame / 30, frame / 30);
        return hands.map(h => h.getPosition().z);
    });
    hands.forEach((_, i) => {
        const path = positions.map(p => p[i]);
        expect(Math.max(...path) - Math.min(...path)).toBeGreaterThan(.14);
    });
});

it('keeps the people above 3% of picture height and 120 px apart in the 1.43 insert', () => {
    const { draw, people } = stage();
    const shot = blocking['ferry.horn'].shots.hornShoreView;
    const close = shot.byLine['1.43'].insert;
    const camera = new GraphNode(), deck = new GraphNode();
    for (const time of [18, 21, 22, 25]) {
        const ride = flight({ time, gust: 6, reveal: 20, haven: 16, mill: 7, dock: -1 });
        deck.setPosition(new Vec3(ride.position));
        const [x, y, z, w] = ride.rotation;
        deck.setRotation(x, y, z, w);
        const world = (at: number[]) => deck.getWorldTransform().transformPoint(new Vec3(at));
        for (const frame of [shot, shot.byBeat.Proud, close]) {
            draw(true, frame === shot ? 'Shore' : 'Proud', time, 1);
            camera.setPosition(world(frame.eye));
            camera.lookAt(world(frame.aim));
            const focal = 540 / Math.tan(frame.fov * Math.PI / 360);
            const x = people.map(person => {
                const ray = person.getPosition().clone().sub(camera.getPosition());
                const scale = focal / ray.dot(camera.forward);
                expect(scale * 1.43 * camera.up.y).toBeGreaterThan(1080 * .03);
                const offset = scale * ray.dot(camera.right);
                expect(Math.abs(offset)).toBeLessThan(960);
                return offset;
            });
            if (frame === close) {
                expect(x[0] - x[1]).toBeGreaterThanOrEqual(120);
                expect(x[1] - x[2]).toBeGreaterThanOrEqual(120);
            }
        }
    }
});
