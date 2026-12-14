// The time of day the story sets. Engine-free.
//
// The user (2026-12-07): "Time set by the story / Which can lead to different story lines based on the time of day
// and what needs to be done." The words they approved: "So the game's light gets a time of day the story sets. Each
// part of the game picks its time, and the light changes smoothly between them. Dawn and midday come from the frames
// the user passed. Other times (afternoon, golden hour, dusk) get a proposed look that goes to the user as pictures
// before it is used. ... Which times the story uses is the story's call, not yours."
//
// So:
//   - the day is a line of five times in order: dawn, midday, afternoon, golden hour, dusk (positions 0 to 4);
//   - dawn and midday are exactly the two passed looks (look.ts: DAWN_AIR from the ferry's dawn frame, DAY_AIR from
//     the roost's day frame), and position 0 to 1 is exactly the dawn-to-day glide the ferry's docking already uses;
//   - the user passed all five times for now on 9 December 2026, after round five's review of haze,
//     foliage and blue hour. The story can pick any of those looks. Future proposed times still need a pass.
//   - the story picks a time by name, at once (a cut nobody sees: a place opening behind the loading cover) or as a
//     glide over some seconds of game time. A glide runs along the day line (midday to dusk passes through the
//     afternoon and golden hour, the sun going down its arc), eased in and out, and a glide started during another
//     carries on from wherever the light had got to: the light never jumps from one frame to the next.
//
// The sun's path: dawn's sun (6 degrees up, 72 degrees from +Z toward -X) and midday's (50 up, 45 round) come from
// the passed frames. The afternoon half of the day is the passed morning arc mirrored about midday's bearing
// (45 degrees), so the sun goes on along the way it came up: each later time's height is in its look below, and its
// bearing is the mirror of the morning arc at that height (a test works each out again). Shadows fall 0.84 times as
// long as things are tall at midday, and longer as the sun goes down.
import { Glide } from '../../core/sky/glide.ts';
import { DAWN_AIR, DAY_AIR, mixAir, type AirLight, type AirRecord } from './look.ts';

/** The day's times, in order along the day. */
export const TIME_NAMES = ['dawn', 'midday', 'afternoon', 'golden-hour', 'dusk'] as const;
export type TimeName = (typeof TIME_NAMES)[number];

/** Round five passed for now on 9 December 2026. Future additions to TIME_NAMES still need explicit approval. */
export const PASSED_TIMES: readonly TimeName[] = ['dawn', 'midday', 'afternoon', 'golden-hour', 'dusk'];

/** The times whose look is only proposed, waiting for the user's pass or fail on their pictures. */
export const PROPOSED_TIMES: readonly TimeName[] = TIME_NAMES.filter((n) => !PASSED_TIMES.includes(n));

/** Where a time sits on the day line: dawn 0, midday 1, afternoon 2, golden hour 3, dusk 4. */
export function timePosition(name: TimeName): number {
    const i = TIME_NAMES.indexOf(name);
    if (i < 0) throw new Error(`time of day: no time called "${String(name)}" (the times are ${TIME_NAMES.join(', ')})`);
    return i;
}

/** The last position on the day line (dusk). */
export const LAST_POSITION = TIME_NAMES.length - 1;

/** True for a name the day has. */
export function isTimeName(v: unknown): v is TimeName {
    return typeof v === 'string' && (TIME_NAMES as readonly string[]).includes(v);
}

// ---------------------------------------------------------------------------------- the afternoon and evening looks
//
// The first looks (7 December 2026) were, on the real world, too close to each other
// and to midday. The second ones (8 December) put a colour over the whole picture (golden hour a gold sky and amber
// shade, dusk a violet sky and violet shade), and the user said: "The times a day aren't up to par. Sure, you can
// tell them apart, but now not in a good way." "You need to look up real-world examples to see what light looks
// like, or look in the course if it's available. That just looks like you threw a purple and yellow filter over top."
// The subsequent revisions use the changes in outdoor light at each hour, measured from six
// photographed skies (Poly Haven's, in the studio's library as ph-hdri-*) and the course's stills
// (aetherwild-world/time3/NOTES.md has the measures and the targets):
//   - the sun's colour and strength change with its height, and only what the sun reaches takes its colour;
//   - the sky stays blue overhead at every hour, so the shade it lights stays cool: the sun's light and the sky's
//     light are 100 mired or more apart (that far apart, a warm light and a cool one read as two colours of light);
//   - the sky's warm colours sit low and toward the sun, and the far haze takes the sky's colour in its own
//     direction, so the distance goes pale and cool away from the sun and warm toward it;
//   - clouds are lit by the sun on one side and by the sky on the other;
//   - the grade stays out of it: saturation 1, no bloom, and a contrast just under 1 that only keeps the deepest
//     shade off black (below).
// What tells the times apart is then what tells them apart outdoors: how long the shadows are and which way they
// fall, how warm the sunlit side is beside the blue of the shade, how much of the low sky glows toward the sun, and
// how bright the picture is. The words the user approved for each time (7 December 2026) still name its character:
// the afternoon "clearly warmer than midday, with longer shadows and a paler, golden-tinted sky" (the gold of a real
// afternoon sky is low and toward the sun, so that is where it is: straw and cream there, a paler blue elsewhere);
// golden hour "a strong, rich gold over everything, with long shadows across the cobbles" (the gold is on everything
// the sun reaches and in the low sky toward it; the shade stays blue-grey); dusk "clearly darker. The sun's last
// orange-red light touches only the high points: the tower top, the roofs and the windmill. Everything below is in
// cool blue-violet shade, under a deep violet sky." (the shade is a lavender blue and the sky a slate blue with a
// rose band away from the sun: a violet sky over violet shade is what read as a purple filter).
//
// Contrast below one lifts the toe of the tone curve. The darks check measures the final JPEGs on both tiers,
// including the edges between bright windows and dark frames. No pixel may fall below 5% grey and at most
// 2% of any sixteenth of a frame may fall below 10%. The grade stays neutral at all three evening endpoints.
// Dawn and midday stay exactly the passed looks (test/sky/passed-looks.json).

/** The 21-degree afternoon sun casts a 2.61 m shadow from a one-metre post. Its cream glow is
 * concentrated low in the sunward sky. At 500 m, level air mixes 7.5% sky into the view. */
export const AFTERNOON_AIR: AirRecord = {
    name: 'afternoon',
    sunElevationDeg: 21,
    sunAzimuthDeg: 24.6,
    sunColour: [1.0, 0.799, 0.496],
    sunIntensity: 2.32,
    envIntensity: 1.055,
    envSaturation: 0.62,
    zenith: '#427fca',
    upper: '#70a7dc',
    horizon: '#b2cadf',
    horizonSun: '#f5dfbd',
    belt: '#b2cadf',
    beltStrength: 0,
    below: '#adbed3',
    horizonBand: 0.27,
    sunGlow: [0.39, 0.32, 0.22],
    sunGlowPower: 152,
    sunHalo: [0.11, 0.11, 0.1],
    sunHaloPower: 23,
    sunDisc: [9.0, 8.0, 6.2],
    hazeDensity: 0.00048,
    hazeFalloff: 110,
    hazeBase: -150,
    hazeFloor: 3.4e-05,
    hazeStart: 35,
    hazeFade: 90,
    hazeMost: 0.74,
    hazeSun: '#f3dab2',
    hazeSunStrength: 0.28,
    hazeSunPower: 8,
    cloudLit: '#f8e5c9',
    cloudShade: '#a4b6d2',
    cloudDeep: '#8498ba',
    cloudRim: '#fff0d6',
    bounce: [0.74, 0.745, 0.76],
    skyCloudLit: '#faead4',
    skyCloudShade: '#aab8ce',
    skyCloudCover: 0.4,
    skyCloudHeight: 880,
    wisp: '#ece8e4',
    exposure: 0.84,
    saturation: 1.0,
    contrast: 0.94,
    // A neutral grade with enough room for JPEG edges in deep shade on both tiers.
    bloom: 0,
    zenithBand: 0.57
};

/** A low golden sun lights the sides of plaster, roofs and leaves which face it. The cool sky
 * lights the shade and the warm band is concentrated toward the sun. */
export const GOLDEN_HOUR_AIR: AirRecord = {
    name: 'golden-hour',
    sunElevationDeg: 10.0,
    sunAzimuthDeg: 19.7,
    sunColour: [1, 0.667, 0.068],
    sunIntensity: 6.8,
    envIntensity: 1.075,
    envSaturation: 0.77,
    zenith: '#416db5',
    upper: '#7297ca',
    horizon: '#c2c7cd',
    horizonSun: '#f8bc62',
    belt: '#a3b7cf',
    beltStrength: 0.8,
    below: '#adb9c9',
    sunGlow: [1.52, 0.95, 0.37],
    sunGlowPower: 22,
    sunHalo: [0.32, 0.23, 0.09],
    sunHaloPower: 11,
    sunDisc: [9.0, 7.2, 4.0],
    hazeDensity: 0.00054,
    hazeFalloff: 110,
    hazeBase: -150,
    hazeFloor: 4.1e-05,
    hazeStart: 35,
    hazeFade: 90,
    hazeMost: 0.74,
    hazeSun: '#f8c684',
    hazeSunStrength: 0.32,
    hazeSunPower: 5,
    cloudLit: '#fed095',
    cloudShade: '#7794ba',
    cloudDeep: '#6682a6',
    cloudRim: '#ffda9c',
    bounce: [0.75, 0.68, 0.63],
    skyCloudLit: '#fed19a',
    skyCloudShade: '#859dc1',
    skyCloudCover: 0.32,
    skyCloudHeight: 760,
    wisp: '#d4d0d3',
    horizonBand: 0.245,
    zenithBand: 0.52,
    exposure: 0.75,
    saturation: 1.0,
    contrast: 0.932,
    bloom: 0,
    waterSky: 0.3,
    // Parked below the lowest island until the glide to dusk raises it.
    sunLine: -186,
    sunLineSoft: 30,
    leafSun: 1.0
};

/** Blue hour. The last direct sun reaches roof ridges and the tower. Streets and low foliage
 * receive the blue skylight. Windows and lanterns provide their own light in the square. */
export const DUSK_AIR: AirRecord = {
    name: 'dusk',
    sunElevationDeg: 2.5,
    sunAzimuthDeg: 16.8,
    sunColour: [1, 0.295, 0.068],
    sunIntensity: 1.55,
    envIntensity: 0.95,
    envSaturation: 0.65,
    zenith: '#345f9f',
    upper: '#567baa',
    horizon: '#8199b8',
    horizonSun: '#f7a457',
    belt: '#bc9ba8',
    beltStrength: 0.34,
    below: '#7188a6',
    sunGlow: [1.05, 0.55, 0.19],
    sunGlowPower: 22,
    sunHalo: [0.23, 0.14, 0.058],
    sunHaloPower: 9,
    sunDisc: [9.0, 4.6, 2.0],
    hazeDensity: 0.00082,
    hazeFalloff: 110,
    hazeBase: -150,
    hazeFloor: 6.1e-05,
    hazeStart: 35,
    hazeFade: 90,
    hazeMost: 0.79,
    hazeSun: '#f4b06a',
    hazeSunStrength: 0.28,
    hazeSunPower: 6,
    cloudLit: '#f4b872',
    cloudShade: '#55749e',
    cloudDeep: '#415e86',
    cloudRim: '#ffc47c',
    bounce: [0.28, 0.41, 0.63],
    skyCloudLit: '#f5b678',
    skyCloudShade: '#6c84a8',
    skyCloudCover: 0.36,
    skyCloudHeight: 700,
    wisp: '#a0abc3',
    exposure: 0.52,
    saturation: 1.0,
    contrast: 0.916,
    bloom: 0,
    waterSky: 0.6,
    // Relative to local ground. Full sun above 7 m, shade below 5 m.
    sunLine: 6,
    sunLineSoft: 1.0,
    sunLineGround: 1,
    zenithBand: 0.48,
    horizonBand: 0.26,
    windowGlow: 1.35,
    practicalGlow: 0.26
};

/** One look for each time of the day. */
export type DayRecords = Readonly<Record<TimeName, AirRecord>>;

/** The day's looks: the two passed and the three proposed. */
export const DAY_RECORDS: DayRecords = {
    dawn: DAWN_AIR,
    midday: DAY_AIR,
    afternoon: AFTERNOON_AIR,
    'golden-hour': GOLDEN_HOUR_AIR,
    dusk: DUSK_AIR
};

/**
 * The light and air at position `p` on the day line (0 dawn, 1 midday, 2 afternoon, 3 golden hour, 4 dusk): between
 * two neighbouring times, mixed as look.ts mixes dawn into day, except that after midday the sun's strength goes by
 * its share of itself (a picture brightens by the ratio, not the difference), so a step toward a sun several times as
 * strong is as gentle at its weak end as at its strong end. At a whole position it is exactly that time's look; from
 * 0 to 1 it is exactly airAt (the passed dawn-to-day glide).
 */
export function airOnDay(p: number, records: DayRecords = DAY_RECORDS): AirLight {
    const q = Number.isFinite(p) ? Math.min(LAST_POSITION, Math.max(0, p)) : 0;
    const i = Math.min(LAST_POSITION - 1, Math.floor(q));
    const u = q - i;
    const a = records[TIME_NAMES[i]!], b = records[TIME_NAMES[i + 1]!];
    const l = mixAir(a, b, u, q);
    if (i === 0 || u <= 0 || u >= 1 || !(a.sunIntensity > 0 && b.sunIntensity > 0)) return l;
    return { ...l, sunIntensity: a.sunIntensity * (b.sunIntensity / a.sunIntensity) ** u };
}

/** The time a position is nearest to. */
export function nearestTime(p: number): TimeName {
    const q = Math.min(LAST_POSITION, Math.max(0, Number.isFinite(p) ? p : 0));
    return TIME_NAMES[Math.round(q)]!;
}

// ------------------------------------------------------------------------------- the story's control

/** What the story's time of day is doing, for the test hooks and the grown-ups' checks. */
export interface StoryTimeState {
    /** Where the light is on the day line now (0 dawn ... 4 dusk). */
    readonly position: number;
    /** The time it is at or nearest to. */
    readonly name: TimeName;
    /** Where it is heading (the end of a glide, or where it is). */
    readonly target: TimeName | null;
    readonly targetPosition: number;
    readonly gliding: boolean;
    /** True while the ferry's docking drives the light (dawn turning to day as the ferry ties up). */
    readonly followingDocking: boolean;
}

/**
 * The story's time of day: a position on the day line that glides on the game clock. Pure: every answer is a
 * function of the game time handed in. Refuses a time the user hasn't passed unless made with `proposed: true` (a
 * page that takes pictures of the proposals for the user).
 */
export class StoryTime {
    private readonly glide: Glide;
    private target: TimeName | null;
    /** The times this control may go to. */
    readonly allowed: readonly TimeName[];

    constructor(initial: number | TimeName = 'midday', options: { readonly proposed?: boolean } = {}) {
        this.allowed = options.proposed ? TIME_NAMES : PASSED_TIMES;
        const p = typeof initial === 'number' ? initial : this.positionOf(initial);
        this.glide = new Glide(p, 0, LAST_POSITION);
        this.target = typeof initial === 'number' ? null : initial;
    }

    private positionOf(name: TimeName): number {
        const p = timePosition(name);
        if (!this.allowed.includes(name)) {
            throw new Error(`time of day: "${name}" is only proposed (its pictures are waiting for the user's pass); until then the story can pick ${PASSED_TIMES.slice(0, -1).join(', ')} or ${PASSED_TIMES[PASSED_TIMES.length - 1]}`);
        }
        return p;
    }

    /** The position at game time `nowMs`. */
    positionAt(nowMs: number): number {
        return this.glide.valueAt(nowMs);
    }

    /** Puts the light at a time at once (a cut nobody sees: a place opening behind the cover, a game loading). */
    set(name: TimeName): void {
        this.glide.set(this.positionOf(name));
        this.target = name;
    }

    /** Puts the light at a position at once (the docking's 0 to 1, a saved game). */
    setPosition(p: number): void {
        this.glide.set(Math.min(LAST_POSITION, Math.max(0, p)));
        this.target = null;
    }

    /**
     * Glides the light to a time over `seconds` of game time, along the day line, from wherever it is at `nowMs`
     * (eased in and out; a glide started during another carries on from where that one had got to).
     */
    glideTo(name: TimeName, seconds: number, nowMs: number): void {
        const p = this.positionOf(name);
        if (!(seconds >= 0)) throw new Error(`time of day: a glide takes 0 seconds or more, got ${seconds}`);
        this.glide.glideTo(p, seconds, nowMs);
        this.target = name;
    }

    /** Glides to a position (the dawn-to-day number the sky has always taken, 0 to 1). */
    glideToPosition(p: number, seconds: number, nowMs: number): void {
        this.glide.glideTo(Math.min(LAST_POSITION, Math.max(0, p)), Math.max(0, seconds), nowMs);
        this.target = null;
    }

    state(nowMs: number, followingDocking = false, dockingPosition = 0): StoryTimeState {
        const position = followingDocking ? dockingPosition : this.positionAt(nowMs);
        return {
            position,
            name: nearestTime(position),
            target: followingDocking ? 'midday' : this.target,
            targetPosition: followingDocking ? 1 : this.glide.target(),
            gliding: followingDocking ? position < 1 : this.glide.gliding(nowMs),
            followingDocking
        };
    }
}
