// The sky's colours and light levels, in one place, so the look can replace them in one place.
//
// PLACEHOLDERS. The job's words: "Grey and placeholder colours until the look is approved." No Aetherwild look
// has been approved in the engine yet (the style lock, look check 2, does that: docs/demo-checklist.md). So every
// colour here is a stand-in, kept grey or near grey, warm only enough that dawn reads as dawn, and the lighting
// job that builds the style lock swaps these numbers for the approved ones without touching the sky's code.
//
// Two things here are not placeholders:
// - The day's sun and its light map are the studio's one measured neutral light, the library's aw-env-sky@1.0.0
//   (day-sky.json): the sun 50 degrees up, 45 degrees from +Z toward -X, linear colour (1.0, 0.929466, 0.805694),
//   strength 1.7036 in PlayCanvas (E / pi), Khronos PBR Neutral at exposure 1. The drop-in spec (rule 41) says
//   every piece's in-engine pictures use that light until a look is approved, so the sky's day is exactly it.
// - The glow unit: every glow is scene light before tone mapping, with 1.0 about a white wall in full sun
//   (the look-and-light skill, step 3.6), so the glow budget below can be checked by a test.
//
// Colours are linear light, Rec. 709 primaries, as the engine's lighting works in; the engine side hands
// PlayCanvas lights their colour with the 1/2.2 power PlayCanvas expects (aw-env-sky's README, "PlayCanvas").
import type { Rgb } from './vec.ts';

/** True while these are stand-ins. The style lock sets it false when it puts in the approved numbers. */
export const PLACEHOLDER = true;

export interface DaylightRecord {
    readonly name: string;
    /** The sun: degrees above the horizon, and degrees from +Z toward -X (aw-env-sky's way of naming it). */
    readonly sunElevationDeg: number;
    readonly sunAzimuthDeg: number;
    /** The sun's light: linear colour, and PlayCanvas intensity (a white matte surface facing it shows this much). */
    readonly sunColour: Rgb;
    readonly sunIntensity: number;
    /** How strongly the day sky's light map lights everything (the engine's skyboxIntensity: 1 is as measured). */
    readonly envIntensity: number;
    /** The sky you see: straight up, at the horizon, and below the horizon (where the cloud sea meets it: the air's
     *  colour, so the sea's far edge and the sky meet with no seam). */
    readonly zenith: Rgb;
    readonly horizon: Rgb;
    readonly below: Rgb;
    /** A warm band along the horizon on the sun's side (strong at dawn, gone by day), and its colour. */
    readonly horizonGlow: Rgb;
    /** The glow round the sun on the sky (colour) and how tight it is (a cosine power: bigger is tighter). */
    readonly sunGlow: Rgb;
    readonly sunGlowPower: number;
    /** The sun's disc on the sky, in the glow unit. */
    readonly sunDisc: Rgb;
    /** The air between here and far things: its colour and its density (the engine's EXP2 fog, per metre). */
    readonly haze: Rgb;
    readonly hazeDensity: number;
    /** The cloud sea: sunlit tops and shaded hollows. */
    readonly cloudLit: Rgb;
    readonly cloudShade: Rgb;
    /** The cloud wisps round far islands. */
    readonly wisp: Rgb;
    /** The far islands' stand-in grey (lit by the sun and the light map like everything else). */
    readonly islandGrey: Rgb;
}

/**
 * Day: the studio's measured neutral day light (aw-env-sky@1.0.0) for the sun and the light map; the visible
 * sky, the air and the clouds are placeholder greys and grey-blues.
 */
export const DAY: DaylightRecord = {
    name: 'day',
    sunElevationDeg: 50,
    sunAzimuthDeg: 45,
    sunColour: [1.0, 0.929466, 0.805694],
    sunIntensity: 1.7036,
    envIntensity: 1.0,
    zenith: [0.24, 0.34, 0.52],
    horizon: [0.70, 0.74, 0.78],
    below: [0.70, 0.74, 0.78],
    horizonGlow: [0.0, 0.0, 0.0],
    sunGlow: [0.55, 0.53, 0.48],
    sunGlowPower: 48,
    sunDisc: [9.0, 8.6, 7.8],
    haze: [0.70, 0.74, 0.78],
    hazeDensity: 0.00032,
    cloudLit: [0.92, 0.92, 0.91],
    cloudShade: [0.52, 0.56, 0.62],
    wisp: [0.86, 0.87, 0.88],
    islandGrey: [0.42, 0.42, 0.42]
};

/**
 * Dawn: placeholder. The sun low and a little to the right of the ferry's bow as the ride opens (the opening shot's
 * guide, look/frames3/sheet-in/A1-from-behind-Gale.jpg, has the sun low ahead and to the right of the bow; the
 * world-greybox lane's draft route sets off heading about bearing 237, south-west, so the sun sits at bearing 252),
 * near enough the day sun's bearing that dawn turning to day is mostly the sun rising, not swinging round the sky
 * (look-and-light, pitfall: a big swing makes every glide swing with it). Warm greys, darker than day.
 */
export const DAWN: DaylightRecord = {
    name: 'dawn',
    sunElevationDeg: 6,
    sunAzimuthDeg: 72,
    sunColour: [1.0, 0.70, 0.46],
    sunIntensity: 1.25,
    envIntensity: 0.55,
    zenith: [0.16, 0.18, 0.24],
    horizon: [0.66, 0.57, 0.52],
    below: [0.62, 0.56, 0.54],
    horizonGlow: [0.55, 0.36, 0.22],
    sunGlow: [0.95, 0.70, 0.48],
    sunGlowPower: 14,
    sunDisc: [8.0, 6.4, 4.6],
    haze: [0.62, 0.56, 0.54],
    hazeDensity: 0.00042,
    cloudLit: [1.0, 0.86, 0.74],
    cloudShade: [0.50, 0.48, 0.55],
    wisp: [0.80, 0.74, 0.72],
    islandGrey: [0.42, 0.42, 0.42]
};

/** The threads' glow, in the glow unit (scene light before tone mapping; 1.0 about a white wall in full sun). */
export interface ThreadGlow {
    /** A healthy, taut thread: its bright core and its soft halo. */
    readonly tautCore: Rgb;
    readonly tautHalo: Rgb;
    /** A drifted, slack thread: dark, its light gone out. */
    readonly slackCore: Rgb;
    readonly slackHalo: Rgb;
    /** The beads of light gliding along a taut thread. */
    readonly bead: Rgb;
    /** Line widths in screen pixels at 1080 high (so a thread a kilometre off is still a fine line) and the
     *  core's real width in metres (close up it is a rope of light this thick). */
    readonly corePx: number;
    readonly haloPx: number;
    readonly beadPx: number;
    readonly coreMetres: number;
}

/** Placeholder: a pale near-white for taut threads and beads, a dim grey for slack ones. */
export const THREAD_GLOW: ThreadGlow = {
    tautCore: [2.6, 2.45, 2.2],
    tautHalo: [0.12, 0.115, 0.1],
    slackCore: [0.16, 0.16, 0.17],
    slackHalo: [0.0, 0.0, 0.0],
    bead: [5.5, 5.2, 4.7],
    corePx: 1.3,
    haloPx: 6,
    beadPx: 7,
    coreMetres: 0.12
};

/**
 * The glow budget, highest first: what must read first is brightest. The sun's disc, then the beads, then a taut
 * thread's core; its halo stays under the cloud tops, so threads read as lines of light, not smears. A slack
 * thread gives no light at all: it is drawn dark over the sky. Checked by test/sky/model.test.ts.
 */
export const GLOW_RANKS: readonly string[] = ['sunDisc', 'bead', 'tautCore', 'cloudLit', 'tautHalo'];
