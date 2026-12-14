// The small map's sums, with no page and no engine, so the unit tests can run them on their own.
// World frame: metres, +x east, +z south, north is -z. facing and view are degrees from Math.atan2(dx, dz)
// (0 = +z, 90 = +x). The picture turns so the chosen up-direction points up; the child stays in the middle.

const DEG = Math.PI / 180;

/** Degrees folded into (-180, 180]. 180 and -180 both come out -180. A non-number comes out 0. */
export function wrapDegrees(deg: number): number {
    if (!Number.isFinite(deg)) return 0;
    return ((((deg + 180) % 360) + 360) % 360) - 180;
}

/** The picture's turn when that way of looking is up. North-up is 0. A non-number is not a turn. */
export function viewTarget(mode: 'view' | 'north', view: number): number {
    if (mode !== 'view') return 0;
    if (!Number.isFinite(view)) return Number.NaN;
    return wrapDegrees(view - 180);
}

/**
 * One step of the picture's turn. The follow eases on game time with no overshoot.
 * A cut, a first frame, or an ease of 0 snaps. A step of 0 holds the turn it already has.
 * A non-number target holds too, so one bad sample cannot poison the turn.
 */
export function stepMapTurn(turn: number, target: number, ms: number, easeMs: number, cut: boolean, started: boolean): number {
    const held = Number.isFinite(turn) ? turn : 0;
    if (!Number.isFinite(target)) return held;
    if (!started || cut || !(easeMs > 0)) return wrapDegrees(target);
    if (!(ms > 0)) return held;
    return wrapDegrees(held + wrapDegrees(target - held) * (1 - Math.exp(-ms / easeMs)));
}

/**
 * Whether this one physics step snaps the map.
 * A respawn snaps even when the child only dropped. A step of more than 2 m snaps too.
 * A long frame of ordinary running is split into short steps, so it eases.
 */
export function mapStepCuts(travel: number, respawned: boolean): boolean {
    return respawned || travel > 2;
}

/** The child's arrow, degrees clockwise from up, on the turned picture. A non-number comes out 0. */
export function arrowHeading(facing: number, turn: number): number {
    if (!Number.isFinite(facing) || !Number.isFinite(turn)) return 0;
    return wrapDegrees(180 - facing + turn);
}

/** The brass rim's width in CSS pixels (small-map.css draws the same 4 px). */
export const MAP_RIM_PX = 4;
/** The star's box as a share of the window (small-map.css draws the same 0.19). */
export const MAP_STAR_BOX = 0.19;
/** How far the star's outline reaches from its middle, as a share of its box (the 24-unit view box). */
export const MAP_STAR_REACH = 11.6 / 24;
/**
 * A place past the window is drawn at half size. Its middle sits just inside the gold point
 * (a fixed gap), and it grows to full size as the place comes in off the brass.
 */
export const MAP_PINNED_STAR_SCALE = 0.5;
/** The gold point's shape, in the 100-unit rim drawing (small-map.ts): tip past the edge, base inside it, stroke. */
export const MAP_TOWARD_PAST = 4.6;
export const MAP_TOWARD_BASE = 2.6;
export const MAP_TOWARD_STROKE = 1.1;
/** Clear CSS pixels between the pinned star's outline and the gold point's inner edge. */
export const MAP_PIN_GAP_PX = 3;

/** CSS pixels from the window's middle to the middle of the brass. */
export function pinRadius(size: number): number {
    return size / 2 - MAP_RIM_PX / 2;
}

/** How far the star's outline reaches from its middle, in CSS pixels, at this scale. */
export function starReachPx(size: number, starScale: number): number {
    return size * MAP_STAR_BOX * starScale * MAP_STAR_REACH;
}

/** Where a pinned star's middle sits: inside the gold point by MAP_PIN_GAP_PX, at half size. */
export function pinnedStarRadius(size: number): number {
    const towardInner = (MAP_TOWARD_BASE + MAP_TOWARD_STROKE / 2) / 100 * size;
    return size / 2 - towardInner - MAP_PIN_GAP_PX - starReachPx(size, MAP_PINNED_STAR_SCALE);
}

/** The true spot, in CSS pixels from the middle, where a full-size star's outline meets the brass. */
export function fullStarRadius(size: number): number {
    return pinRadius(size) - starReachPx(size, 1);
}

/** How far the star's outline passes the window. The ramp keeps it inside, so this is 0. */
export function starPastEdge(size: number): number {
    const pinnedOuter = pinnedStarRadius(size) + starReachPx(size, MAP_PINNED_STAR_SCALE) - size / 2;
    const grownOuter = fullStarRadius(size) + starReachPx(size, 1) - size / 2;
    return Math.max(0, pinnedOuter, grownOuter);
}

/** How far the gold point's tip, stroke included, passes the window. */
export function pointerPastEdge(size: number): number {
    return (MAP_TOWARD_PAST + MAP_TOWARD_STROKE / 2) / 100 * size;
}

interface DrawnStar {
    readonly radius: number;
    readonly scale: number;
    readonly pinned: boolean;
}

/**
 * The star's drawn distance from the middle, its size, and whether it is still on the rim.
 * At the brass and beyond it is half size, held inside the gold point. It grows to full size
 * across the band where a full star would still hang on the brass, and tracks the place after that.
 */
export function drawnStar(size: number, away: number): DrawnStar {
    const edge = pinRadius(size);
    const held = pinnedStarRadius(size);
    const fitted = fullStarRadius(size);
    if (!(away < edge)) return { radius: held, scale: MAP_PINNED_STAR_SCALE, pinned: true };
    if (!(away > fitted)) return { radius: away, scale: 1, pinned: false };
    const t = (edge - away) / (edge - fitted);
    return {
        radius: held + (fitted - held) * t,
        scale: MAP_PINNED_STAR_SCALE + (1 - MAP_PINNED_STAR_SCALE) * t,
        pinned: false,
    };
}

export interface MapPlaceSpot {
    readonly x: number;
    readonly y: number;
    readonly pinned: boolean;
    readonly bearing: number;
    /** 1 on the map, MAP_PINNED_STAR_SCALE on the rim, and the sizes in between while it grows in. */
    readonly scale: number;
}

/**
 * Where the star's middle goes, in element pixels. A place past the brass is held just inside the
 * gold point, at half size, and grows smoothly onto its true spot. Non-numbers give nothing.
 */
export function placeSpot(
    size: number,
    scale: number,
    turn: number,
    childX: number,
    childZ: number,
    placeX: number,
    placeZ: number,
): MapPlaceSpot | null {
    if (![size, scale, turn, childX, childZ, placeX, placeZ].every(Number.isFinite)) return null;
    if (!(size > 0) || !(scale > 0)) return null;
    const cos = Math.cos(turn * DEG), sin = Math.sin(turn * DEG);
    const dx = (placeX - childX) * scale, dz = (placeZ - childZ) * scale;
    let qx = dx * cos - dz * sin, qy = dx * sin + dz * cos;
    const away = Math.hypot(qx, qy);
    const bearing = away > 1e-6 ? wrapDegrees(Math.atan2(qx, -qy) / DEG) : 0;
    const drawn = drawnStar(size, away);
    if (away > 1e-6) {
        const k = drawn.radius / away;
        qx *= k;
        qy *= k;
    }
    return { x: size / 2 + qx, y: size / 2 + qy, pinned: drawn.pinned, bearing, scale: drawn.scale };
}
