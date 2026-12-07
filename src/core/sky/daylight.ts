// Dawn that turns to day: the one control for the time of day, and the light it gives. Engine-free.
//
// The control is one number, the time of day: 0 is dawn, 1 is day. Everything the sky draws and lights follows
// from it: the sun's place and colour, the light map's strength, the sky's colours, the air, the clouds.
//
// It moves only on the game clock (game milliseconds handed in, never read here), so a paused game holds the
// light still, a bot at 16 times speed sees the same light at the same game time, and a picture taken at one game
// time is the same picture every run. It glides, never snaps (look-and-light, pitfall: "Light that snaps in one
// cut"): a glide eases in and out with no jolt at either end.
//
// "Dawn that turns to day as the ferry docks" (the job's words): `dockingDaylight` maps how far the ferry has come
// in to dock (0 setting off, 1 tied up) onto the time of day, so the light reaches day exactly as the ferry docks,
// however fast or slow the docking runs. Which ferry and which docking is the arrival's (place.ferry-motion).
import { Glide } from './glide.ts';
import { DAWN, DAY, type DaylightRecord } from './palette.ts';
import { clamp01, directionFrom, lerp, mixRgb, slerp, smoother, type Rgb, type V3 } from './vec.ts';

/** The light at one time of day, everything resolved. */
export interface Daylight {
    /** The time of day it was made for: 0 dawn, 1 day. */
    readonly t: number;
    /** Unit vector toward the sun. */
    readonly toSun: V3;
    readonly sunColour: Rgb;
    readonly sunIntensity: number;
    readonly envIntensity: number;
    readonly zenith: Rgb;
    readonly horizon: Rgb;
    readonly below: Rgb;
    readonly horizonGlow: Rgb;
    readonly sunGlow: Rgb;
    readonly sunGlowPower: number;
    readonly sunDisc: Rgb;
    readonly haze: Rgb;
    readonly hazeDensity: number;
    readonly cloudLit: Rgb;
    readonly cloudShade: Rgb;
    readonly wisp: Rgb;
    readonly islandGrey: Rgb;
}

/**
 * The light at time of day `t` (0 dawn, 1 day), between two records. Colours and levels are mixed in linear
 * light; the sun turns along the sky the short way (a spherical turn, so it keeps its height smooth and never
 * cuts through the ground). The ends are exactly the records.
 */
export function daylightAt(t: number, dawn: DaylightRecord = DAWN, day: DaylightRecord = DAY): Daylight {
    const u = clamp01(t);
    const from = directionFrom(dawn.sunElevationDeg, dawn.sunAzimuthDeg);
    const to = directionFrom(day.sunElevationDeg, day.sunAzimuthDeg);
    const toSun = u <= 0 ? from : u >= 1 ? to : slerp(from, to, u);
    const m = (a: Rgb, b: Rgb): Rgb => (u <= 0 ? a : u >= 1 ? b : mixRgb(a, b, u));
    const n = (a: number, b: number): number => (u <= 0 ? a : u >= 1 ? b : lerp(a, b, u));
    return {
        t: u,
        toSun,
        sunColour: m(dawn.sunColour, day.sunColour),
        sunIntensity: n(dawn.sunIntensity, day.sunIntensity),
        envIntensity: n(dawn.envIntensity, day.envIntensity),
        zenith: m(dawn.zenith, day.zenith),
        horizon: m(dawn.horizon, day.horizon),
        below: m(dawn.below, day.below),
        horizonGlow: m(dawn.horizonGlow, day.horizonGlow),
        sunGlow: m(dawn.sunGlow, day.sunGlow),
        // the glow tightens as the sun climbs: mixed in log space, so it changes evenly
        sunGlowPower: Math.exp(n(Math.log(dawn.sunGlowPower), Math.log(day.sunGlowPower))),
        sunDisc: m(dawn.sunDisc, day.sunDisc),
        haze: m(dawn.haze, day.haze),
        hazeDensity: n(dawn.hazeDensity, day.hazeDensity),
        cloudLit: m(dawn.cloudLit, day.cloudLit),
        cloudShade: m(dawn.cloudShade, day.cloudShade),
        wisp: m(dawn.wisp, day.wisp),
        islandGrey: m(dawn.islandGrey, day.islandGrey)
    };
}

/** How the time of day follows the docking. */
export interface DockingDaylightOptions {
    /** Dawn holds for this share of the way in, so the arrival opens at dawn (default 0.08). */
    readonly holdDawn?: number;
    /** Day is reached at this share of the way in (default 1: exactly as the ferry ties up). */
    readonly dayAt?: number;
}

/**
 * The time of day for a ferry that has come `progress` of the way in to dock (0 setting off, 1 tied up): dawn
 * held at first, then turning to day smoothly, reaching day as the ferry docks. Never goes back for a progress
 * that only goes forward; the ends have no jolt.
 */
export function dockingDaylight(progress: number, options: DockingDaylightOptions = {}): number {
    const hold = options.holdDawn ?? 0.08;
    const dayAt = options.dayAt ?? 1;
    if (!(dayAt > hold)) throw new Error(`docking daylight: day must come after dawn (holdDawn ${hold}, dayAt ${dayAt})`);
    return smoother((clamp01(progress) - hold) / (dayAt - hold));
}

/**
 * The time of day as a control on the game clock (0 dawn, 1 day): set it, or glide it to a new value over some
 * seconds of game time. Pure: every answer is a function of the game time handed in. Starts at day, the light
 * every place but the arrival has.
 */
export class TimeOfDay extends Glide {
    constructor(initial = 1) {
        super(initial);
    }
}
