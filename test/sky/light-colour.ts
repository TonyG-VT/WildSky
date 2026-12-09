// Light colours read the way a photographer reads them, for the look tests: a colour's correlated colour temperature
// in kelvin (McCamy's fit on CIE 1931 xy, from linear sRGB) and mired (a million over kelvin), the scale on which equal
// steps look like equal shifts. The targets these tests hold come from real skies measured the same way (Poly Haven's
// captures and the course's stills, 2026-12-08: aetherwild-world/time3/NOTES.md, "Targets per time").
// McCamy's fit is good from about 2000 K to 25000 K; test anything bluer (a clear zenith) by its channels instead.
import type { Rgb } from '../../src/core/sky/vec.ts';

const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** a display colour ('#rrggbb') as its channels, 0 to 1 */
export function channels(display: string): Rgb {
    const n = (i: number): number => parseInt(display.slice(i, i + 2), 16) / 255;
    return [n(1), n(3), n(5)];
}

/** the correlated colour temperature of a display colour ('#rrggbb') or a linear light colour (a sun), in kelvin */
export function kelvin(c: string | Rgb): number {
    const [r, g, b] = typeof c === 'string' ? channels(c).map(toLinear) : c;
    const X = 0.4124 * r! + 0.3576 * g! + 0.1805 * b!;
    const Y = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    const Z = 0.0193 * r! + 0.1192 * g! + 0.9505 * b!;
    const x = X / (X + Y + Z), y = Y / (X + Y + Z);
    const n = (x - 0.332) / (0.1858 - y);
    return 449 * n ** 3 + 3525 * n ** 2 + 6823.3 * n + 5520.33;
}

/** mired: a million over kelvin. A warm light and a cool one 100 mired apart read clearly as two colours of light */
export const mired = (k: number): number => 1e6 / k;

/** the grey, in percent of the screen's range, that pure black is drawn at under a grade contrast below 1. The
 *  engine's grade is mix(0.5, colour, contrast) on the light before the tone map (PlayCanvas 2.24.0), so black becomes
 *  an even veil of 0.5 x (1 - contrast); the neutral tone map's toe turns a smallest channel x under 0.08 into 6.25 x
 *  squared; and the screen's curve (sRGB) makes that a grey: 0.95 gives 4.97%, 0.945 5.83%, 0.94 6.68%, 0.92 9.99%.
 *  The darks rule fails a picture with any pixel under 5% grey, so a look's contrast decides how far its black clears
 *  that */
export function blackAsDrawn(contrast: number): number {
    const veil = 0.5 * (1 - contrast);
    const lin = veil < 0.08 ? 6.25 * veil * veil : veil - 0.04;
    const srgb = lin <= 0.0031308 ? 12.92 * lin : 1.055 * lin ** (1 / 2.4) - 0.055;
    return srgb * 100;
}
