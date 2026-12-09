// Highwind Haven's light and air, read from the two style frames the user passed (look/style-frame-ferry-dawn.png
// and look/style-frame-roost-day.png in ~/ai-runs/aetherwild-demo/), as numbers the drawing uses. Engine-free.
//
// How the numbers were read (the look-and-light skill, steps 1 and 2): each colour below is the mean of one region
// of a frame, measured with the skill's regions.mjs (the region is named beside it, in the frame's own 1920 x 1080
// pixels), then turned back into scene light by undoing the sRGB curve and the camera's tone curve (Khronos PBR
// Neutral, the curve the game draws with). So a sky drawn with these colours shows the painting's own colours where
// the painting was measured, and every other number (haze, clouds, shade) was tuned until the game's pictures
// measured like the frames (the notes say which, with the numbers).
//
// Two times of day, as the game has them: dawn (0, the ferry's arrival) and day (1, everywhere else), glided
// between on the game clock. The sun's places are the sky's own (src/core/sky/palette.ts): dawn low ahead and to
// the right of the ferry's bow, day the studio's measured day light (aw-env-sky@1.0.0: 50 degrees up, 45 from +Z
// toward -X), so dawn turning to day is mostly the sun rising.
import type { Daylight } from '../../core/sky/daylight.ts';
import { clamp, clamp01, directionFrom, lerp, mixRgb, slerp, type Rgb, type V3 } from '../../core/sky/vec.ts';

// ------------------------------------------------------------------------------------- the tone curve

/** sRGB's own curve, display value to linear (exact, the piecewise one the engine's gammaCorrectOutput undoes). */
export function srgbToLinear(v: number): number {
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}
export function linearToSrgb(v: number): number {
    const c = Math.max(0, v);
    return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/** Khronos PBR Neutral, exactly as PlayCanvas 2.24 draws it (tonemappingNeutralPS), at exposure 1. */
export function toneMapNeutral(c: Rgb): Rgb {
    const startCompression = 0.8 - 0.04;
    const desaturation = 0.15;
    const x = Math.min(c[0], c[1], c[2]);
    const offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
    let r = c[0] - offset, g = c[1] - offset, b = c[2] - offset;
    const peak = Math.max(r, g, b);
    if (peak < startCompression) return [r, g, b];
    const d = 1 - startCompression;
    const newPeak = 1 - (d * d) / (peak + d - startCompression);
    r *= newPeak / peak; g *= newPeak / peak; b *= newPeak / peak;
    const k = 1 - 1 / (desaturation * (peak - newPeak) + 1);
    return [r + (newPeak - r) * k, g + (newPeak - g) * k, b + (newPeak - b) * k];
}

/** What a scene colour shows as on screen: tone curve, then sRGB (0..1 per channel). */
export function sceneToDisplay(c: Rgb): Rgb {
    const t = toneMapNeutral(c);
    return [linearToSrgb(t[0]), linearToSrgb(t[1]), linearToSrgb(t[2])];
}

/** A colour written as #rrggbb, 0..1 per channel. */
export function hex(h: string): Rgb {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h);
    if (!m) throw new Error(`look: ${h} is not a #rrggbb colour`);
    return [parseInt(m[1]!, 16) / 255, parseInt(m[2]!, 16) / 255, parseInt(m[3]!, 16) / 255];
}

/**
 * The scene light that shows as `display` (a #rrggbb colour as measured in a frame) through the tone curve: the
 * curve undone by a few Newton steps on all three channels at once (it isn't separable once it compresses). Exact to
 * about 1/1000 of a channel for any colour the curve can show.
 */
export function displayToScene(display: string | Rgb): Rgb {
    // a display colour near white undoes into a huge scene light (the curve flattens toward 1: #f4f8fe needs about
    // 6), which then outweighs everything it is mixed with (haze, bloom, the sky's light). Every channel is held
    // under DISPLAY_MOST first: whites then show a hair darker than painted (0.94 of full), but stay sane in the scene.
    const raw = typeof display === 'string' ? hex(display) : display;
    const target: Rgb = [Math.min(raw[0], DISPLAY_MOST), Math.min(raw[1], DISPLAY_MOST), Math.min(raw[2], DISPLAY_MOST)];
    const want: Rgb = [srgbToLinear(target[0]), srgbToLinear(target[1]), srgbToLinear(target[2])];
    // start from the curve's flat part (output = input - 0.04), then correct
    let x: [number, number, number] = [want[0] + 0.04, want[1] + 0.04, want[2] + 0.04];
    for (let it = 0; it < 40; it++) {
        const y = toneMapNeutral(x);
        const err: [number, number, number] = [want[0] - y[0], want[1] - y[1], want[2] - y[2]];
        if (Math.max(Math.abs(err[0]), Math.abs(err[1]), Math.abs(err[2])) < 1e-6) break;
        // the curve's slope, numerically, one channel at a time (its cross terms are small): a damped step
        const h = 1e-4;
        const step: [number, number, number] = [0, 0, 0];
        for (let i = 0; i < 3; i++) {
            const xp: [number, number, number] = [x[0], x[1], x[2]];
            xp[i] += h;
            const yp = toneMapNeutral(xp);
            const slope = Math.max(0.02, (yp[i]! - y[i]!) / h);
            step[i] = err[i]! / slope;
        }
        x = [Math.max(0, x[0] + step[0] * 0.8), Math.max(0, x[1] + step[1] * 0.8), Math.max(0, x[2] + step[2] * 0.8)];
    }
    return x;
}

/** The brightest a display channel is taken as, when a painted colour is undone into scene light. */
export const DISPLAY_MOST = 0.94;

/** Rec. 709 gray of a display colour, in % (the studio's "gray"). */
export function grayPercent(display: Rgb): number {
    return (0.2126 * display[0] + 0.7152 * display[1] + 0.0722 * display[2]) * 100;
}

// --------------------------------------------------------------------------------------- the records

/** Leaf reflections and fixture light, where the time of day changes them. */
export interface DayMaterialLight {
    /** How strongly the leaves catch the low sun, with up to 55% extra direct light at 1. */
    readonly leafSun?: number;
    /** Extra light from windows and lanterns, as a fraction of their authored emission. */
    readonly windowGlow?: number;
    /** Output of the named town fixtures. The dusk setting supplies 52 W per post and 26 W per porch. */
    readonly practicalGlow?: number;
}

/** One time of day's light and air, as set down (colours as measured, or as scene light where marked). */
export interface AirRecord extends DayMaterialLight {
    readonly name: string;
    /** The sun: degrees above the horizon, and from +Z toward -X. Its light: linear colour and strength. */
    readonly sunElevationDeg: number;
    readonly sunAzimuthDeg: number;
    readonly sunColour: Rgb;
    readonly sunIntensity: number;
    /** How strongly the sky's own light (baked from the sky drawn here) lights everything, 1 as baked. */
    readonly envIntensity: number;
    /** How much of the sky's colour its light keeps (1 all of it, 0 grey): the painted shade is a soft cool grey,
     *  not the sky's own saturated blue. */
    readonly envSaturation: number;
    /** The sky you see, display colours from the frame: straight up, the upper sky, the low sky away from the sun,
     *  the horizon toward the sun, a pink belt low on the side away from the sun (and how strong), and where the
     *  cloud sea meets the sky. */
    readonly zenith: string;
    readonly upper: string;
    readonly horizon: string;
    readonly horizonSun: string;
    readonly belt: string;
    readonly beltStrength: number;
    readonly below: string;
    /** How high the horizon's colour reaches up the sky: the upper sky has taken over by this sine of the height above
     *  the horizon (a smooth step from the horizon). Absent is HORIZON_BAND, the band the passed dawn and midday were
     *  drawn with; a thin band keeps the horizon's colour to a strip under a bluer sky. */
    readonly horizonBand?: number;
    /** Where the zenith's colour has taken over the sky: the top of a smooth step that starts at a sine of 0.2 of the
     *  height above the horizon. Absent is ZENITH_BAND, the step the passed dawn and midday were drawn with; a lower
     *  one brings the zenith's colour down the sky, so the sky above a low sun's warm horizon turns blue sooner. */
    readonly zenithBand?: number;
    /** Glows round the sun, in scene light: a tight one and a wide halo, each with its cosine power. */
    readonly sunGlow: Rgb;
    readonly sunGlowPower: number;
    readonly sunHalo: Rgb;
    readonly sunHaloPower: number;
    /** The sun's disc on the sky, scene light (the glow unit: 1.0 about a white wall in full sun). */
    readonly sunDisc: Rgb;
    /** The air (look-and-light 5.1: the game's own haze, the engine's fog off). Its density per metre at `hazeBase`
     *  (the cloud sea's tops), thinning by e every `hazeFalloff` metres up, never under `hazeFloor`; nothing within
     *  `hazeStart` metres (fading in over `hazeFade`); at most `hazeMost`. Toward the sun it takes `hazeSun`. */
    readonly hazeDensity: number;
    readonly hazeFalloff: number;
    readonly hazeBase: number;
    readonly hazeFloor: number;
    readonly hazeStart: number;
    readonly hazeFade: number;
    readonly hazeMost: number;
    readonly hazeSun: string;
    readonly hazeSunStrength: number;
    readonly hazeSunPower: number;
    /** The cloud sea, display colours: sunlit tops, the shade on their far sides, the deep hollows, the bright rim
     *  where the sun shines through their edges. */
    readonly cloudLit: string;
    readonly cloudShade: string;
    readonly cloudDeep: string;
    readonly cloudRim: string;
    /** The light the cloud sea throws back up onto what hangs over it (undersides), scene light. */
    readonly bounce: Rgb;
    /** The clouds in the sky above (the frames' cumulus), display colours, how much sky they cover, how high. */
    readonly skyCloudLit: string;
    readonly skyCloudShade: string;
    readonly skyCloudCover: number;
    readonly skyCloudHeight: number;
    /** The far islands' cloud wisps (display). */
    readonly wisp: string;
    /** The picture's finish (the camera frame): exposure, saturation, contrast, how much the brightest glow blooms. */
    readonly exposure: number;
    readonly saturation: number;
    readonly contrast: number;
    readonly bloom: number;
    /** How much of the sky's own light the water's body takes (light scattered inside it), on top of the sun: for a
     *  sun too low to light deep water (dusk), so it reads by the sky as a painter shows it, not as a dark hole.
     *  Absent is 0: the passed dawn and midday don't set it, so their water is as the look job left it. */
    readonly waterSky?: number;
    /** The sunset line (src/world/sky/sun-line.ts): the world height (metres, the island's frame) below which the
     *  sun's light is gone, behind the far cloud bank as it sinks, and the soft half-width of the step (metres). Absent
     *  is no line (NO_SUN_LINE: far below the island), as for the passed dawn and midday. */
    readonly sunLine?: number;
    readonly sunLineSoft?: number;
    /** How much the sunset line follows the ground (0 to 1): its height is measured from the world's level (0) or
     *  from the ground under each point (1), so at 1 the sun's last light stays on what stands high above its own
     *  ground (the roofs, the tower, the windmill on its hill, the trees' crowns) and leaves the ground itself in
     *  shade, on the hill as in the town. The ground is a height map the world gives the sky (sun-line.ts,
     *  SunLine.setGround); off the map it is 0, so far away the line is level. Absent is 0: a level line. */
    readonly sunLineGround?: number;
}

/**
 * Dawn: the ferry's arrival (style-frame-ferry-dawn.png). Regions: zenith 840,4,240,60 (#91b3e0, 68.6% gray);
 * sky_up_left 360,72,120,48 (#99b9e6); sky_low_mid 864,276,72,48 (#c6cde3, the pale low sky between the islands);
 * sky_sun_side 1344,384,72,36 (#e0b087, the horizon beside the sun); dawn_pinkcloud_sky 0,300,60,50 (#d9bfc3, the pink
 * band on the far side); cloud_low 672,624,72,36 (#e1c2b9, the cloud sea toward the horizon); dawn_sea_lowleft
 * 0,610,110,50 (#bfaab0) and dawn_sea_shade 300,470,60,30 (#c0aeb1, the sea's shade); far_island 1032,348,48,48
 * (#ae9b9a, 62% gray: a far island deep in mauve haze).
 */
export const DAWN_AIR: AirRecord = {
    name: 'dawn',
    sunElevationDeg: 6,
    sunAzimuthDeg: 72,
    sunColour: [1.0, 0.68, 0.44],
    // measured on the grey box's grey cards (albedo 0.35, floating in open air as the ferry is), against the frame:
    // a face toward the low sun 72% (warm), shade 46 to 51%, an underside over the cloud sea 68%
    sunIntensity: 1.05,
    envIntensity: 0.66,
    envSaturation: 0.3,
    zenith: '#91b3e0',
    upper: '#99b9e6',
    horizon: '#c9cde2',
    horizonSun: '#f0c08f',
    belt: '#dcbfc4',
    beltStrength: 0.75,
    below: '#dcc0bb',
    sunGlow: [1.1, 0.62, 0.32],
    sunGlowPower: 22,
    sunHalo: [0.32, 0.18, 0.1],
    sunHaloPower: 3.5,
    sunDisc: [9.0, 7.4, 5.6],
    hazeDensity: 0.0016,
    hazeFalloff: 110,
    hazeBase: -150,
    hazeFloor: 0.00012,
    hazeStart: 35,
    hazeFade: 90,
    hazeMost: 0.9,
    hazeSun: '#f6c99c',
    hazeSunStrength: 0.4,
    hazeSunPower: 5,
    cloudLit: '#f6d6c2',
    cloudShade: '#a898ab',
    cloudDeep: '#8a8098',
    cloudRim: '#ffe6c4',
    bounce: [0.5, 0.42, 0.42],
    skyCloudLit: '#f2d0c6',
    skyCloudShade: '#b5a3b5',
    skyCloudCover: 0.3,
    skyCloudHeight: 720,
    wisp: '#dcc6c8',
    exposure: 1.0,
    saturation: 1.06,
    contrast: 1.0,
    bloom: 0.035
};

/**
 * Day: the roost and the rest of the island (style-frame-roost-day.png). Regions: day_zenith 780,12,60,36
 * (#599cee) and day_sky_top_right 1500,0,120,30 (#5599ec); day_sky_mid 1180,136,80,30 (#81befd); day_horizon_band
 * 1250,160,60,15 (#92c5f9); day_cumulus 600,48,72,36 (#bdd3f9 mean, 94.7% at its brightest twentieth); day_sea_lit
 * 1080,190,60,25 (#b9d6fc); day_sea_shade 1020,215,60,25 (#a7c9f8); day_cloudsea_far 1500,232,100,30 (#a3c5f4);
 * day_far_island 880,150,60,40 (#81a7d4) and day_island_underside 1680,225,40,30 (#92bcef: the underside melting
 * into blue air toward the cloud sea).
 */
export const DAY_AIR: AirRecord = {
    name: 'day',
    sunElevationDeg: 50,
    sunAzimuthDeg: 45,
    sunColour: [1.0, 0.929466, 0.805694],
    // measured on the grey cards (albedo 0.35) against the frame's deck: flat in the sun 57.7% (the frame's lit deck
    // 58.6%), flat in shade 39.9% (its soft deck shade 42.7%), a sun-facing wall 57%, an underside lit from the
    // cloud sea 61%. A strong fill and a gentle sun: the painted shade sits at about half the sunlit light
    sunIntensity: 0.57,
    envIntensity: 0.77,
    envSaturation: 0.25,
    zenith: '#5799ec',
    upper: '#81befd',
    horizon: '#97c8f8',
    horizonSun: '#a9d1f8',
    belt: '#97c8f8',
    beltStrength: 0,
    below: '#a6c8f4',
    sunGlow: [0.5, 0.48, 0.44],
    sunGlowPower: 56,
    sunHalo: [0.1, 0.11, 0.12],
    sunHaloPower: 5,
    sunDisc: [9.0, 8.6, 7.8],
    hazeDensity: 0.0016,
    hazeFalloff: 110,
    hazeBase: -150,
    hazeFloor: 0.0001,
    hazeStart: 35,
    hazeFade: 90,
    hazeMost: 0.88,
    hazeSun: '#e8eef6',
    hazeSunStrength: 0.25,
    hazeSunPower: 8,
    cloudLit: '#f4f8fe',
    cloudShade: '#97b9e6',
    cloudDeep: '#7d9fd0',
    cloudRim: '#ffffff',
    bounce: [0.58, 0.64, 0.74],
    skyCloudLit: '#f7faff',
    skyCloudShade: '#a6c0e6',
    skyCloudCover: 0.42,
    skyCloudHeight: 900,
    wisp: '#dde8f6',
    exposure: 1.0,
    saturation: 1.05,
    contrast: 1.02,
    bloom: 0.025
};

// ------------------------------------------------------------------------------------ the sunset line

/** The sunset line when a time sets none: far below the island (its rock's lowest tip is about 110 m down), with a
 *  soft half-width (metres). src/world/sky/sun-line.ts draws it. */
export const NO_SUN_LINE: readonly [number, number] = [-1000, 30];

// ------------------------------------------------------------------------------------------ the horizon band

/** How high the horizon's colour reaches when a time sets none: the sine of the height above the horizon by which the
 *  upper sky has taken over (src/world/sky/air.ts, awSky), the band the passed dawn and midday were drawn with. */
export const HORIZON_BAND = 0.3;

/** Where the zenith's colour has taken over when a time sets none: the sine of the height above the horizon at the top
 *  of the zenith's smooth step from 0.2 (src/world/sky/air.ts, awSky), the step the passed dawn and midday were drawn
 *  with. */
export const ZENITH_BAND = 0.95;

/** The sun's share at world height `y` under a sunset line (0 below, 1 above, a smooth step `soft` metres either
 *  side), the height measured from `share` (0 to 1, look-record sunLineGround) of the ground's height `ground` under
 *  the point: the shader's awSunLine, line for line (src/world/sky/sun-line.ts). */
export function sunLineShare(line: number, soft: number, y: number, ground = 0, share = 0): number {
    const a = line - soft, b = line + soft;
    const h = y - share * ground;
    const t = Math.min(1, Math.max(0, (h - a) / Math.max(1e-6, b - a)));
    return t * t * (3 - 2 * t);
}

// ----------------------------------------------------------------------- the light at a time of day

/** Everything the drawing needs at one time of day: the sky's Daylight (as the sky's parts read it) and more. */
export interface AirLight extends Daylight, DayMaterialLight {
    readonly envSaturation: number;
    readonly upper: Rgb;
    readonly horizonSun: Rgb;
    readonly belt: Rgb;
    readonly beltStrength: number;
    readonly sunHalo: Rgb;
    readonly sunHaloPower: number;
    /** The air's density at its base height (per metre, the floor not counted). */
    readonly hazeAtBase: number;
    readonly hazeFalloff: number;
    readonly hazeBase: number;
    readonly hazeFloor: number;
    readonly hazeStart: number;
    readonly hazeFade: number;
    readonly hazeMost: number;
    readonly hazeSun: Rgb;
    readonly hazeSunStrength: number;
    readonly hazeSunPower: number;
    readonly cloudDeep: Rgb;
    readonly cloudRim: Rgb;
    readonly bounce: Rgb;
    readonly skyCloudLit: Rgb;
    readonly skyCloudShade: Rgb;
    readonly skyCloudCover: number;
    readonly skyCloudHeight: number;
    readonly exposure: number;
    readonly saturation: number;
    readonly contrast: number;
    readonly bloom: number;
    /** The sky's light the water's body takes (look-record waterSky), 0 for none. */
    readonly waterSky: number;
    /** The sunset line's height and soft half-width (metres; look-record sunLine, NO_SUN_LINE when absent). */
    readonly sunLine: number;
    readonly sunLineSoft: number;
    /** How much the line follows the ground (look-record sunLineGround, 0 when absent: a level line). */
    readonly sunLineGround: number;
    /** How high the horizon's colour reaches up the sky (look-record horizonBand, HORIZON_BAND when absent). */
    readonly horizonBand: number;
    /** Where the zenith's colour has taken over the sky (look-record zenithBand, ZENITH_BAND when absent). */
    readonly zenithBand: number;
}

/** A record with its display colours turned into scene light (worked out once per record). */
interface Resolved {
    readonly r: AirRecord;
    readonly zenith: Rgb; readonly upper: Rgb; readonly horizon: Rgb; readonly horizonSun: Rgb; readonly belt: Rgb;
    readonly below: Rgb; readonly hazeSun: Rgb; readonly cloudLit: Rgb; readonly cloudShade: Rgb; readonly cloudDeep: Rgb;
    readonly cloudRim: Rgb; readonly skyCloudLit: Rgb; readonly skyCloudShade: Rgb; readonly wisp: Rgb;
}

const resolved = new WeakMap<AirRecord, Resolved>();
function resolve(r: AirRecord): Resolved {
    let v = resolved.get(r);
    if (!v) {
        const s = (h: string): Rgb => displayToScene(h);
        v = {
            r, zenith: s(r.zenith), upper: s(r.upper), horizon: s(r.horizon), horizonSun: s(r.horizonSun), belt: s(r.belt),
            below: s(r.below), hazeSun: s(r.hazeSun), cloudLit: s(r.cloudLit), cloudShade: s(r.cloudShade), cloudDeep: s(r.cloudDeep),
            cloudRim: s(r.cloudRim), skyCloudLit: s(r.skyCloudLit), skyCloudShade: s(r.skyCloudShade), wisp: s(r.wisp)
        };
        resolved.set(r, v);
    }
    return v;
}

/**
 * The light and air at time of day `t` (0 dawn, 1 day). Colours mix in scene light; the sun turns the short way
 * (a spherical turn); the haze's density mixes in log space, so it changes evenly. The ends are exactly the records.
 */
export function airAt(t: number, dawn: AirRecord = DAWN_AIR, day: AirRecord = DAY_AIR): AirLight {
    const u = clamp01(t);
    return mixAir(dawn, day, u, u);
}

/**
 * The light and air a share `u` (0 to 1) of the way from record `first` to record `second`, labelled with the time
 * `t` it stands for (the sky's light bake reads it to know when the light has moved: src/world/sky/env.ts). Colours
 * mix in scene light; the sun turns the short way (a spherical turn); densities and glow powers mix in log space,
 * so they change evenly. At u = 0 it is exactly `first`, at u = 1 exactly `second` (every value taken as it is).
 * airAt (dawn to day) and the story's times of day (src/world/sky/times.ts) are both made with it.
 */
export function mixAir(first: AirRecord, second: AirRecord, share: number, t: number = share): AirLight {
    const u = clamp01(share);
    const dawn = first, day = second;
    const a = resolve(dawn), b = resolve(day);
    const from = directionFrom(dawn.sunElevationDeg, dawn.sunAzimuthDeg);
    const to = directionFrom(day.sunElevationDeg, day.sunAzimuthDeg);
    const toSun = u <= 0 ? from : u >= 1 ? to : slerp(from, to, u);
    const m = (x: Rgb, y: Rgb): Rgb => (u <= 0 ? x : u >= 1 ? y : mixRgb(x, y, u));
    const n = (x: number, y: number): number => (u <= 0 ? x : u >= 1 ? y : lerp(x, y, u));
    const leafSun = n(dawn.leafSun ?? 0, day.leafSun ?? 0);
    const practicalGlow = n(dawn.practicalGlow ?? 0, day.practicalGlow ?? 0);
    const windowGlow = n(dawn.windowGlow ?? 0, day.windowGlow ?? 0);
    const g = (x: number, y: number): number => (u <= 0 ? x : u >= 1 ? y : Math.exp(lerp(Math.log(x), Math.log(y), u)));
    // the sunset line rises fastest while it is low, in the empty air under the islands where it shades nothing, and
    // slows as it nears the higher of its two heights (a cubic ease toward that end), so the ground and what stands on
    // it pass into its shade over a long stretch of the glide. Mixed evenly, the line climbed from golden hour's parked
    // -186 m to dusk's 6 m with the island's ground in its last 3%, and a whole flat stretch of ground went from sun to
    // shade in a fifth of a second: on the hill, the picture's mean grey fell 0.43% a frame (time2 films, 2026-12-08)
    const rise = (x: number, y: number): number => {
        if (u <= 0) return x;
        if (u >= 1) return y;
        const lo = Math.min(x, y), hi = Math.max(x, y);
        return hi - (hi - lo) * (1 - (x <= y ? u : 1 - u)) ** 3;
    };
    return {
        t,
        toSun,
        ...(leafSun > 0 ? { leafSun } : {}),
        ...(practicalGlow > 0 ? { practicalGlow } : {}),
        ...(windowGlow > 0 ? { windowGlow } : {}),
        sunColour: m(dawn.sunColour, day.sunColour),
        sunIntensity: n(dawn.sunIntensity, day.sunIntensity),
        envIntensity: n(dawn.envIntensity, day.envIntensity),
        envSaturation: n(dawn.envSaturation, day.envSaturation),
        zenith: m(a.zenith, b.zenith),
        upper: m(a.upper, b.upper),
        horizon: m(a.horizon, b.horizon),
        horizonSun: m(a.horizonSun, b.horizonSun),
        belt: m(a.belt, b.belt),
        beltStrength: n(dawn.beltStrength, day.beltStrength),
        below: m(a.below, b.below),
        horizonGlow: [0, 0, 0],
        sunGlow: m(dawn.sunGlow, day.sunGlow),
        sunGlowPower: g(dawn.sunGlowPower, day.sunGlowPower),
        sunHalo: m(dawn.sunHalo, day.sunHalo),
        sunHaloPower: g(dawn.sunHaloPower, day.sunHaloPower),
        sunDisc: m(dawn.sunDisc, day.sunDisc),
        // the engine's own fog is off (the haze is the game's, src/world/sky/air.ts); these two stay for the sky's
        // parts that still read them: the air's colour low down, and its density at the town's level
        haze: m(a.horizon, b.horizon),
        hazeDensity: g(densityAt(dawn, 0), densityAt(day, 0)),
        hazeAtBase: g(dawn.hazeDensity, day.hazeDensity),
        hazeFalloff: n(dawn.hazeFalloff, day.hazeFalloff),
        hazeBase: n(dawn.hazeBase, day.hazeBase),
        hazeFloor: g(dawn.hazeFloor, day.hazeFloor),
        hazeStart: n(dawn.hazeStart, day.hazeStart),
        hazeFade: n(dawn.hazeFade, day.hazeFade),
        hazeMost: n(dawn.hazeMost, day.hazeMost),
        hazeSun: m(a.hazeSun, b.hazeSun),
        hazeSunStrength: n(dawn.hazeSunStrength, day.hazeSunStrength),
        hazeSunPower: g(dawn.hazeSunPower, day.hazeSunPower),
        cloudLit: m(a.cloudLit, b.cloudLit),
        cloudShade: m(a.cloudShade, b.cloudShade),
        cloudDeep: m(a.cloudDeep, b.cloudDeep),
        cloudRim: m(a.cloudRim, b.cloudRim),
        bounce: m(dawn.bounce, day.bounce),
        skyCloudLit: m(a.skyCloudLit, b.skyCloudLit),
        skyCloudShade: m(a.skyCloudShade, b.skyCloudShade),
        skyCloudCover: n(dawn.skyCloudCover, day.skyCloudCover),
        skyCloudHeight: n(dawn.skyCloudHeight, day.skyCloudHeight),
        wisp: m(a.wisp, b.wisp),
        islandGrey: [0.42, 0.42, 0.42],
        exposure: n(dawn.exposure, day.exposure),
        saturation: n(dawn.saturation, day.saturation),
        contrast: n(dawn.contrast, day.contrast),
        bloom: n(dawn.bloom, day.bloom),
        waterSky: n(dawn.waterSky ?? 0, day.waterSky ?? 0),
        sunLine: rise(dawn.sunLine ?? NO_SUN_LINE[0], day.sunLine ?? NO_SUN_LINE[0]),
        sunLineSoft: n(dawn.sunLineSoft ?? NO_SUN_LINE[1], day.sunLineSoft ?? NO_SUN_LINE[1]),
        sunLineGround: n(dawn.sunLineGround ?? 0, day.sunLineGround ?? 0),
        horizonBand: n(dawn.horizonBand ?? HORIZON_BAND, day.horizonBand ?? HORIZON_BAND),
        zenithBand: n(dawn.zenithBand ?? ZENITH_BAND, day.zenithBand ?? ZENITH_BAND)
    };
}

// -------------------------------------------------------------------------------------- the haze, on the CPU

/** The air's density at height y (per metre), for a record. */
function densityAt(r: Pick<AirRecord, 'hazeDensity' | 'hazeFalloff' | 'hazeBase' | 'hazeFloor'>, y: number): number {
    return r.hazeDensity * Math.exp(-(y - r.hazeBase) / r.hazeFalloff) + r.hazeFloor;
}

/** The haze's settings at one moment, as the shader takes them. */
export interface HazeSettings {
    /** Density at the base height (per metre, not counting the floor), metres per e, the base height, the floor. */
    readonly density: number;
    readonly falloff: number;
    readonly base: number;
    readonly floor: number;
    readonly start: number;
    readonly fade: number;
    readonly most: number;
}

/** The haze settings for a light (what air.ts hands the shader). */
export function hazeOf(l: AirLight): HazeSettings {
    return { density: l.hazeAtBase, falloff: l.hazeFalloff, base: l.hazeBase, floor: l.hazeFloor, start: l.hazeStart, fade: l.hazeFade, most: l.hazeMost };
}

/**
 * How much air lies between an eye and a point, 0 (none) to `most`: the shader's awHazeAmount, line for line.
 * The density thins exponentially with height; its integral along the straight line from the eye to the point is
 * exact (with the usual limit when both are at one height). Nothing within `start` metres; it fades in over `fade`.
 */
export function hazeAmount(h: HazeSettings, eye: V3, point: V3): number {
    const dx = point[0] - eye[0], dy = point[1] - eye[1], dz = point[2] - eye[2];
    const dist = Math.hypot(dx, dy, dz);
    const k = 1 / h.falloff;
    const e0 = Math.exp(-(eye[1] - h.base) * k);
    const x = dy * k;
    // the mean of exp(-(y - base)/falloff) along the line
    const mean = Math.abs(x) < 1e-3 ? e0 * (1 - 0.5 * x) : (e0 * (1 - Math.exp(-x))) / x;
    const near = clamp((dist - h.start) / Math.max(1e-3, h.fade), 0, 1);
    const fadeIn = near * near * (3 - 2 * near);
    const tau = dist * (h.density * mean + h.floor) * fadeIn;
    return Math.min(h.most, 1 - Math.exp(-tau));
}

/**
 * A linear light strength as PlayCanvas takes a light's intensity: the engine raises an intensity under 1 to the power
 * 2.2 before using it (PlayCanvas 2.24.0, Light._updateLinearColor: "intensity >= 1 ? intensity :
 * Math.pow(intensity, 2.2)"), so a strength under 1 is handed over as its 2.2th root. Found by the grey cards: a sun
 * of 0.58 lit them like 0.30 (2026-12-07).
 */
export function engineIntensity(linear: number): number {
    const m = Math.max(0, linear);
    return m >= 1 ? m : Math.pow(m, 1 / 2.2);
}

// --------------------------------------------------------------------------------------------- checks

/** What a look must keep, checked by test/sky/look.test.ts (the look-and-light skill's light budget, step 3.6). */
export function checkAir(l: AirLight): string[] {
    const faults: string[] = [];
    const lum = (c: Rgb): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    for (const [name, c] of Object.entries({ sunColour: l.sunColour, zenith: l.zenith, horizon: l.horizon, below: l.below, cloudLit: l.cloudLit, cloudShade: l.cloudShade, bounce: l.bounce })) {
        if (c.some((v) => !Number.isFinite(v) || v < 0)) faults.push(`${name} is not a real colour`);
    }
    // the sun's disc is the brightest thing in the sky, the cloud tops brighter than their shade
    if (!(lum(l.sunDisc) > lum(l.cloudLit) * 3)) faults.push('the sun\'s disc must outshine the cloud tops at least three times');
    if (!(lum(l.cloudLit) > lum(l.cloudShade))) faults.push('cloud tops must be brighter than their shade');
    if (!(lum(l.cloudShade) > lum(l.cloudDeep))) faults.push('cloud shade must be brighter than the deep hollows');
    // nothing near black in the air: every sky and cloud colour shows above 35% gray
    for (const [name, c] of Object.entries({ zenith: l.zenith, horizon: l.horizon, below: l.below, cloudDeep: l.cloudDeep })) {
        const g = grayPercent(sceneToDisplay(c));
        if (g < 35) faults.push(`${name} shows at ${g.toFixed(1)}% gray, under 35%`);
    }
    if (!(l.hazeMost > 0 && l.hazeMost < 1)) faults.push('the haze must never cover a thing entirely');
    if (!(l.hazeStart >= 10)) faults.push('the near view must stay clear: the haze starts at 10 m or more');
    // the horizon's colour reaches some way up the sky, and no higher than straight up
    if (!(Number.isFinite(l.horizonBand) && l.horizonBand > 0.01 && l.horizonBand <= 1)) {
        faults.push('the horizon band must reach above 0.01 and no higher than 1 (a sine of the height above the horizon)');
    }
    // the zenith's colour takes over some way above where its step starts (a sine of 0.2), and no higher than straight up
    if (!(Number.isFinite(l.zenithBand) && l.zenithBand >= 0.3 && l.zenithBand <= 1)) {
        faults.push('the zenith band must end at 0.3 or higher and no higher than 1 (a sine of the height above the horizon)');
    }
    // the sunset line follows none, some or all of the ground's height, never more and never against it
    if (!(Number.isFinite(l.sunLineGround) && l.sunLineGround >= 0 && l.sunLineGround <= 1)) {
        faults.push('the sunset line must follow between none and all of the ground (sunLineGround 0 to 1)');
    }
    return faults;
}
