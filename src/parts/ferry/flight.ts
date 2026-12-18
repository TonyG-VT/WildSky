import { ferryRot, routeAt, ROUTE_LENGTH } from '../../../engine-tests/greybox/src/ferry.mjs';
import { lerp, smooth, smoother } from '../../core/sky/vec.ts';
import { DOCK_TIME, type Ride } from './story.ts';

// 12 hornDockAhead. Account for the bow beyond the route origin, then
// return to the established 32 m hold while the player goes to the horn.
export const hornDistance = (afterCall: number) => lerp(68,32,smooth(afterCall/5));

// One swing to the north of the pier line while Haven's landmarks are
// still ahead, then back on that line before the horn (80 m out). The
// berth itself never moves: a full loop would miss the dock.
export function approachSwing(metresLeft: number): { x: number; z: number; yaw: number } {
    if (metresLeft <= 80 || metresLeft >= 320) return { x: 0, z: 0, yaw: 0 };
    const t = (metresLeft - 80) / 240;
    const w = Math.sin(Math.PI * t);
    return { x: -36 * w, z: -100 * w, yaw: -32 * w };
}

// The world route is measured in metres along the curve. Ease toward each
// holding point so neither a long look round nor a quick answer can dock us.
export function flight({ time, gust, reveal, haven, mill, dock }: Pick<Ride, 'time' | 'gust' | 'reveal' | 'haven' | 'mill' | 'dock'>, holdBack = 32) {
    const closing = smooth(dock / (DOCK_TIME - 1.6));
    const cruise = (ROUTE_LENGTH - 245) * (1 - Math.exp(-time / 60));
    const clouds = lerp(cruise, ROUTE_LENGTH - 165, smoother(reveal / 15));
    const approach = lerp(clouds, ROUTE_LENGTH - holdBack, smoother(haven / 13));
    const distance = lerp(approach, ROUTE_LENGTH, closing);
    const progress = distance / ROUTE_LENGTH;
    const { p, heading } = routeAt(distance);
    const swing = approachSwing(ROUTE_LENGTH - distance);
    p[0] += swing.x;
    p[2] += swing.z;
    const yaw = lerp(heading, -90, smooth((distance - ROUTE_LENGTH + 18) / 18)) + swing.yaw;
    const hit = smooth(gust / 0.48) * (1 - smooth((gust - 0.48) / 2.35));
    const rock = smooth(mill / 0.8) * (1 - smooth((mill - 0.8) / 2.1));
    const sea = 1 - closing;
    // The gust has to read from the deck: 6° of roll looked level. The
    // peak is as the warning lands (gust 0.48) and it eases off over the
    // next two seconds. People parented to the ship tip with it.
    const roll = 0.95 * sea * Math.sin(time * 0.92) + 18 * hit - 2 * rock;
    const pitch = 0.39 * sea * Math.sin(time * 1.11 + 1) + 6 * hit;
    const side = (yaw - 90) * Math.PI / 180;
    p[0] += 0.4 * hit * Math.sin(side);
    p[1] += 0.09 * sea * Math.sin(time * 1.37) - hit * 0.28;
    p[2] += 0.4 * hit * Math.cos(side);
    return { position: p, rotation: ferryRot(yaw, roll, pitch), progress, roll, pitch, gate: smooth((dock - DOCK_TIME + 1.5) / 1.1) };
}
