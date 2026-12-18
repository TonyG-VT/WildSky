import { expect, it } from 'vitest';
import { routeAt, ROUTE_LENGTH } from '../../engine-tests/greybox/src/ferry.mjs';
import { cloudOnCourse, FALLS_AIM, HAVEN_AIM, MILL_AIM, namedPlace, windAhead } from '../../src/game/stretch-landmarks.ts';
import { frameShare, type Point } from '../../src/game/stretch-signals.ts';
import { approachSwing, flight } from '../../src/parts/ferry/flight.ts';
import type { V3 } from '../../src/core/sky/vec.ts';

const flat = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

it('puts Gale\'s cloud on the way to Haven, with the island behind it', () => {
    const ship: V3 = [192, 6.5, -13];
    const cloud = cloudOnCourse(ship);
    const along = flat(ship, cloud) + flat(cloud, HAVEN_AIM);
    expect(along).toBeCloseTo(flat(ship, HAVEN_AIM), 4);
    expect(flat(ship, cloud)).toBeGreaterThan(40);
    expect(flat(ship, cloud)).toBeLessThan(flat(ship, HAVEN_AIM));
    expect(cloud[1]).toBeGreaterThan(14);
});

it('drifts to the side before the mill and stays ahead through the horn without switching off', () => {
    const aboard = (haven: number, holdBack: number, dock = -1): V3 => {
        const { position } = flight({ time: 180, gust: -1, reveal: 16, haven, mill: -1, dock }, holdBack);
        return [position[0], position[1], position[2]];
    };
    const offset = (ship: V3, cloud: V3) => {
        const dx = HAVEN_AIM[0] - ship[0], dz = HAVEN_AIM[2] - ship[2];
        return (dz * (cloud[0] - ship[0]) - dx * (cloud[2] - ship[2])) / flat(ship, HAVEN_AIM);
    };
    const falls = aboard(6, 68);
    const midway = offset(falls, cloudOnCourse(falls));
    expect(midway).toBeGreaterThan(0);
    for (const ship of [aboard(10, 68), aboard(13, 68), aboard(13, 32), aboard(13, 32, 11)]) {
        const cloud = cloudOnCourse(ship);
        expect(offset(ship, cloud)).toBeGreaterThan(midway);
        expect(offset(ship, cloud)).toBeGreaterThan(40);
        expect(flat(ship, cloud)).toBeLessThan(flat(ship, HAVEN_AIM));
        // The stage retires clouds that the ferry has overtaken.
        expect(flat(ship, HAVEN_AIM)).toBeGreaterThan(flat(cloud, HAVEN_AIM) + 20);
        expect(namedPlace('approachCloud', ship)).toEqual(cloud);
    }
});

it('puts the gust ahead of the bow, not at the sheet point that rides on the ship', () => {
    const ship: V3 = [420, 8, -40];
    const bow: V3 = [1, 0, 0];
    const wind = windAhead(ship, bow);
    expect(namedPlace('bigWind', ship, bow)).toEqual(wind);
    expect(Math.hypot(wind[0] - ship[0], wind[2] - ship[2])).toBeGreaterThan(18);
    expect(Math.hypot(wind[0] - ship[0], wind[2] - ship[2])).toBeLessThan(26);
    expect(wind[1]).toBeGreaterThan(ship[1]);
    const look = {
        eye: [ship[0] - 4, ship[1] + 2, ship[2]] as Point,
        aim: [ship[0] + 10, ship[1] + 2, ship[2]] as Point,
        fov: 60,
    };
    const gust: Point = [wind[0], wind[1], wind[2]];
    expect(frameShare(look, gust, 8)).toBeGreaterThanOrEqual(0.5);
});

it('keeps the falls, the mill and the island in the world when the ship moves', () => {
    const near: V3 = [100, 3, 9];
    const far: V3 = [500, 24, -270];
    expect(namedPlace('approachFalls', near)).toEqual(FALLS_AIM);
    expect(namedPlace('approachFalls', far)).toEqual(FALLS_AIM);
    expect(FALLS_AIM[2]).toBeLessThan(-60);
    expect(namedPlace('approachMill', near)).toEqual(MILL_AIM);
    expect(namedPlace('approachMill', far)).toEqual(MILL_AIM);
    expect(MILL_AIM[0]).toBeLessThan(-70);
    expect(namedPlace('approachHaven', near)).toEqual(HAVEN_AIM);
    expect(namedPlace('horn', near)).toBeNull();
    expect(namedPlace('windmill', null)).toEqual(MILL_AIM);
});

it('swings north of the pier line while the landmarks are ahead, and meets the berth', () => {
    expect(approachSwing(68)).toEqual({ x: 0, z: 0, yaw: 0 });
    expect(approachSwing(0)).toEqual({ x: 0, z: 0, yaw: 0 });
    const mid = approachSwing(200);
    expect(mid.z).toBeLessThan(-80);
    expect(mid.x).toBeLessThan(-20);

    const ride = { time: 12000, gust: -1, reveal: 12000, haven: 12000, mill: -1, dock: -1 };
    const held = flight(ride, 68);
    const onLine = routeAt(ROUTE_LENGTH - 68).p;
    expect(Math.abs(held.position[0] - onLine[0])).toBeLessThan(0.2);
    expect(Math.abs(held.position[2] - onLine[2])).toBeLessThan(0.2);

    const dock = flight({ ...ride, dock: 11 });
    expect(dock.position[0]).toBeCloseTo(32.5, 4);
    expect(dock.position[1]).toBeCloseTo(1.027, 4);
    expect(dock.position[2]).toBeCloseTo(8.85, 4);
    expect(dock.rotation[1]).toBeCloseTo(-1, 5);
});
