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
//   - the afternoon and golden hour are passed too: the user passed their pictures on 7 December 2026 ("Pass" to each);
//   - dusk is a PROPOSED look (below): the story can't pick it until the user passes it; only a page made for
//     pictures may show it (`proposed: true`);
//   - the story picks a time by name, at once (a cut nobody sees: a place opening behind the loading cover) or as a
//     glide over some seconds of game time. A glide runs along the day line (midday to dusk passes through the
//     afternoon and golden hour, the sun going down its arc), eased in and out, and a glide started during another
//     carries on from wherever the light had got to: the light never jumps from one frame to the next.
//
// The sun's path: dawn's sun (6 degrees up, 72 degrees from +Z toward -X) and midday's (50 up, 45 round) come from the
// passed frames. The afternoon half of the day is the passed morning arc mirrored about midday's bearing (45 degrees),
// so the sun goes on along the way it came up: the afternoon 30 degrees up at 29.5 round, golden hour 7 up at 18.5,
// dusk 2.5 up at 16.8 (the mirror of the morning arc at those heights: the time job's NOTES.md shows the sums).
import { Glide } from '../../core/sky/glide.ts';
import { DAWN_AIR, DAY_AIR, mixAir, type AirLight, type AirRecord } from './look.ts';

/** The day's times, in order along the day. */
export const TIME_NAMES = ['dawn', 'midday', 'afternoon', 'golden-hour', 'dusk'] as const;
export type TimeName = (typeof TIME_NAMES)[number];

/** The times whose look the user passed: dawn and midday (the style frames), the afternoon and golden hour (their
 *  pictures, 7 December 2026: "Pass" to each). The only ones the story may pick for now. */
export const PASSED_TIMES: readonly TimeName[] = ['dawn', 'midday', 'afternoon', 'golden-hour'];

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

// ---------------------------------------------------------------------------------- the proposed looks
//
// Each was a proposal for the user, built from the two passed frames' palette and the light of that hour (how each
// part was reasoned is beside it). None is used by the story until the user passes it: the afternoon and golden hour
// are passed (7 December 2026); dusk is still a proposal.

/**
 * PASSED (the user, 7 December 2026, on its pictures: "Pass"). The afternoon: the sun 30 degrees up, half way down the mirror of the morning's arc. Midday's light and
 * air, warmer and a little lower: the sun's colour from the same air-mass rule that turns midday's sun into dawn's
 * (fitted to the two passed suns: green and blue fall off by e every 24.6 and 12.7 air masses; 2.0 air masses at 30
 * degrees), a touch warmer for the hour; the sky's blues a shade paler toward the horizon and cream toward the sun;
 * the clouds' lit sides warm white; slightly more haze.
 */
export const AFTERNOON_AIR: AirRecord = {
    name: 'afternoon',
    sunElevationDeg: 30,
    sunAzimuthDeg: 29.5,
    // on the grey cards: flat in the sun 52.1% (midday 56.9%: the sun is lower), flat in shade 38.2% (38.3%), a wall
    // toward the sun 61.1% and a little warm (#9d9c98; midday 56.6%, #8c9195), a wall away 43.9%
    sunColour: [1.0, 0.85, 0.66],
    sunIntensity: 0.64,
    envIntensity: 0.76,
    envSaturation: 0.26,
    zenith: '#5b9aea',
    upper: '#8cc0f2',
    horizon: '#aecdf0',
    horizonSun: '#ead5b0',
    belt: '#aecdf0',
    beltStrength: 0,
    below: '#b0c9ec',
    sunGlow: [0.62, 0.53, 0.4],
    sunGlowPower: 36,
    sunHalo: [0.15, 0.12, 0.09],
    sunHaloPower: 4.5,
    sunDisc: [9.0, 8.2, 7.0],
    hazeDensity: 0.0017,
    hazeFalloff: 110,
    hazeBase: -150,
    hazeFloor: 0.00011,
    hazeStart: 35,
    hazeFade: 90,
    hazeMost: 0.88,
    hazeSun: '#f2ddbd',
    hazeSunStrength: 0.38,
    hazeSunPower: 5,
    cloudLit: '#fdf2e2',
    cloudShade: '#9fb6dc',
    cloudDeep: '#8399c8',
    cloudRim: '#fff1d8',
    bounce: [0.6, 0.62, 0.68],
    skyCloudLit: '#fdf0dd',
    skyCloudShade: '#aabcdc',
    skyCloudCover: 0.4,
    skyCloudHeight: 880,
    wisp: '#e4e4ee',
    exposure: 1.0,
    saturation: 1.07,
    contrast: 1.03,
    bloom: 0.028
};

/**
 * PASSED (the user, 7 December 2026, on its pictures: "Pass"). Golden hour: the sun 7 degrees up, low over the cloud sea on the far side of the sky from dawn's. The
 * passed dawn frame's warm low light, turned to evening: a deeper gold-orange sun (evening air holds more haze than
 * morning air), the horizon toward the sun gold, the sky away from it soft lavender with a fainter pink belt than
 * dawn's, cloud tops lit gold-peach with mauve shade, the air golden toward the sun.
 */
export const GOLDEN_HOUR_AIR: AirRecord = {
    name: 'golden-hour',
    sunElevationDeg: 7,
    sunAzimuthDeg: 18.5,
    // tuned on the grey cards (albedo 0.35, lifted into open air) toward a warm low light: a wall toward the sun
    // 79.3% and gold (#ebc59e; the passed dawn's 69.6%, #c4aea2), a wall away 46.2% grey-violet, flat ground 51.4 to
    // 52.3% (the sun only grazes it), an underside over the cloud sea 67.8%
    sunColour: [1.0, 0.62, 0.28],
    sunIntensity: 1.9,
    envIntensity: 0.64,
    envSaturation: 0.28,
    zenith: '#82a8dc',
    upper: '#a3bde0',
    horizon: '#cdc8d8',
    horizonSun: '#f6b46a',
    belt: '#dcbac4',
    beltStrength: 0.45,
    below: '#dcbcae',
    sunGlow: [1.25, 0.66, 0.28],
    sunGlowPower: 18,
    sunHalo: [0.4, 0.2, 0.08],
    sunHaloPower: 3.2,
    sunDisc: [9.0, 6.9, 4.4],
    hazeDensity: 0.0018,
    hazeFalloff: 110,
    hazeBase: -150,
    hazeFloor: 0.00013,
    hazeStart: 35,
    hazeFade: 90,
    hazeMost: 0.9,
    hazeSun: '#f6bb7e',
    hazeSunStrength: 0.55,
    hazeSunPower: 4.5,
    cloudLit: '#f9d3a6',
    cloudShade: '#a993ad',
    cloudDeep: '#8b7d9e',
    cloudRim: '#ffdca6',
    bounce: [0.56, 0.46, 0.42],
    skyCloudLit: '#f7cfa4',
    skyCloudShade: '#b29fb8',
    skyCloudCover: 0.32,
    skyCloudHeight: 760,
    wisp: '#e3c7bd',
    exposure: 1.0,
    saturation: 1.1,
    contrast: 1.04,
    bloom: 0.04,
    // deep water under a sun 7 degrees up takes a little of the sky's light inside it (the darks rule: the spring's
    // basin under the flume, eye-m5, had 1.2% of a box near black without it)
    waterSky: 0.3
};

/**
 * PROPOSED. Dusk: the sun 2.5 degrees up, about to touch the cloud sea. The last light: an orange-red sun that lights only
 * what faces it (the ground takes it at a graze), the horizon toward it orange, a lilac sky going blue-violet
 * overhead, the pink belt strong on the far side, the cloud sea violet with salmon-lit tops; a strong sky light so
 * nothing in the island's shade goes near black (the darks rule holds at every time of day).
 */
export const DUSK_AIR: AirRecord = {
    name: 'dusk',
    sunElevationDeg: 2.5,
    sunAzimuthDeg: 16.8,
    // tuned on the grey cards (lifted into open air): a wall toward the sun 74.7% and orange (#f5b390), a wall away
    // 44.6% violet-grey, flat ground 44.5 to 48.6% (lilac: the sky's light), an underside over the cloud sea 62.5%
    sunColour: [1.0, 0.42, 0.16],
    sunIntensity: 2.5,
    envIntensity: 0.74,
    envSaturation: 0.2,
    zenith: '#6d7fc4',
    upper: '#9aa0d0',
    horizon: '#b6a6cf',
    horizonSun: '#f7a052',
    belt: '#e2a9bb',
    beltStrength: 0.8,
    below: '#b9a2be',
    sunGlow: [1.6, 0.66, 0.2],
    sunGlowPower: 11,
    sunHalo: [0.5, 0.22, 0.08],
    sunHaloPower: 2.8,
    sunDisc: [9.0, 5.6, 2.8],
    hazeDensity: 0.002,
    hazeFalloff: 110,
    hazeBase: -150,
    hazeFloor: 0.00015,
    hazeStart: 35,
    hazeFade: 90,
    hazeMost: 0.9,
    hazeSun: '#f5a565',
    hazeSunStrength: 0.6,
    hazeSunPower: 3.6,
    cloudLit: '#f2b89e',
    cloudShade: '#9389b4',
    cloudDeep: '#7a719e',
    cloudRim: '#ffc796',
    bounce: [0.5, 0.43, 0.5],
    skyCloudLit: '#f3ad92',
    skyCloudShade: '#9089b2',
    skyCloudCover: 0.36,
    skyCloudHeight: 700,
    wisp: '#d2b5c6',
    exposure: 1.0,
    saturation: 1.12,
    contrast: 1.05,
    bloom: 0.05,
    // the sun is too low to light deep water: it takes the sky's light inside it, so it reads blue under a lilac sky
    // instead of a dark hole (the spring's basin under the flume, eye-m5, had 47% of a box near black without it)
    waterSky: 0.6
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
 * two neighbouring times, mixed as look.ts mixes dawn into day. At a whole position it is exactly that time's look;
 * from 0 to 1 it is exactly airAt (the passed dawn-to-day glide).
 */
export function airOnDay(p: number, records: DayRecords = DAY_RECORDS): AirLight {
    const q = Number.isFinite(p) ? Math.min(LAST_POSITION, Math.max(0, p)) : 0;
    const i = Math.min(LAST_POSITION - 1, Math.floor(q));
    const u = q - i;
    return mixAir(records[TIME_NAMES[i]!], records[TIME_NAMES[i + 1]!], u, q);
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
