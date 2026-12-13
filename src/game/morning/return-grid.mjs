// A column can contain both a deck and a floor below it. Keep centimetre
// heights, with a sparse tail for the few columns that have multiple levels.
import { GreyNav, ISLAND_BOUNDS, RUN } from '../../../engine-tests/greybox/src/route.mjs';

export const CELL = 0.4;
const { minX, minZ, maxX, maxZ } = ISLAND_BOUNDS;
const width = Math.ceil((maxX - minX) / CELL);
const size = width * Math.ceil((maxZ - minZ) / CELL);
const EMPTY = -32768;

export function packLevels(nodes) {
    const main = new Int16Array(size).fill(EMPTY), extra = [];
    for (const { i, j, y, back } of nodes) {
        if (!back) continue;
        const k = j * width + i, h = Math.round(y * 100);
        if (main[k] === EMPTY) main[k] = h;
        else extra.push(i, j, h);
    }
    const result = new Int16Array(size + extra.length);
    result.set(main);
    result.set(extra, size);
    return result;
}

export function onRoute(grid, [x, y, z], reach, rise, clear) {
    const u = (x - minX) / CELL - 0.5, v = (z - minZ) / CELL - 0.5;
    const r = reach / CELL;
    const matches = (i, j, h) => h !== EMPTY && Math.abs(y - h / 100) <= rise &&
        (u - i) ** 2 + (v - j) ** 2 <= r * r &&
        (!clear || clear(minX + (i + 0.5) * CELL, h / 100, minZ + (j + 0.5) * CELL));
    for (let j = Math.max(0, Math.ceil(v - r)); j <= v + r && j * width < size; j++) {
        for (let i = Math.max(0, Math.ceil(u - r)); i <= u + r && i < width; i++) {
            if (matches(i, j, grid[j * width + i])) return true;
        }
    }
    for (let k = size; k < grid.length; k += 3) {
        if (matches(grid[k], grid[k + 1], grid[k + 2])) return true;
    }
    return false;
}

// A stair edge may be missing from the grid. Look no farther than a
// running jump, within climbing height, without looking through walls.
export function nearbyExit(child, world) {
    const { height, jumpHeight, gravity, mantleMax } = child.o;
    const range = 2 * RUN * Math.sqrt(2 * jumpHeight / gravity);
    const [x, y, z] = child.pos;
    return onRoute(world.returnGrid, child.pos, range, mantleMax, (u, h, v) => {
        const lift = Math.max(y, h) + height / 2;
        return !world.ray([x, lift, z], [u, lift, v], child.mask).hit;
    });
}

// A player may jump down a staircase inside a multi-storey building.
// Check the actual takeoff, including treads too fine for the outdoor grid.
export function canJumpBack(child, world, [u, h, v]) {
    const [x, y, z] = child.pos;
    const { radius, height, stepUp, jumpHeight, gravity, maxSlope } = child.o;
    const distance = Math.hypot(x - u, z - v);
    const apex = Math.sqrt(2 * jumpHeight / gravity);
    if (distance > RUN * 2 * apex) return false;
    if (h - y <= jumpHeight && distance <= RUN * (apex + Math.sqrt(2 * (jumpHeight + y - h) / gravity))) {
        const lift = h + height / 2;
        if (!world.ray([x, lift, z], [u, lift, v], child.mask).hit) return true;
    }
    const steps = Math.ceil(distance / (radius / 2));
    let floor = y;
    for (let i = 1; i <= steps; i++) {
        const a = x + (u - x) * i / steps, b = z + (v - z) * i / steps;
        const hit = world.ray([a, floor + stepUp, b], [a, floor - stepUp, b], child.mask);
        if (!hit.hit || child.tiltHere(hit.normal) > maxSlope) return false;
        floor = hit.point[1];
    }
    return Math.abs(floor - h) <= stepUp;
}

// Standalone controller worlds don't load morning assets. For a fall
// beyond jumping height, route from the landing to the last trusted floor.
export function routeToSafe(child, world, position) {
    // An explicitly authored base floor in a standalone course can sit
    // under its starting platform. Island meshes share tags across floors.
    if (!world.ids && world.tagOf(child.groundId) === 'ground') return true;
    const nav = new GreyNav(world, { bounds: ISLAND_BOUNDS, mask: child.mask, cell: CELL });
    const point = ([x, y, z]) => ({ x, y, z });
    return nav.findPath(point(child.pos), point(position))?.reachedGoal ?? false;
}
