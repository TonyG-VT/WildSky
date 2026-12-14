import type { MillState } from './lesson.ts';

// World metres, Y up. The interaction points follow the same pivots as the models.

export type Point = [number, number, number];
export const ROPE_TOP: Point = [-93.74, 18, -50.25];
export const ROPE_FOOT: Point = [-95.4, 12.1, -50.25];
export const STOP = -97.94;
export const CAGE = -94.88;
export const RISE = 5.69;
export const ASH = '#eeba7a';
export const OAK = '#784222';
export const RED = '#d74324';
export const YARN = '#f9ce64';
export const Z = -49.7;
export const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const ease = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function slot(s: MillState): Point {
    return s.bar || s.phase==='frame' ? [-93.25, s.job > 5 ? 18.57 : 18.38 + Math.min(2,s.job-1)*.32, -48.4] : [-91.65, 19.03, -48.6];
}

export function brakeTime(s: MillState) {
    return ['hatch','brake','scan','recount','result','sumOffer','release','clock','payoff','done'].includes(s.phase);
}

// One drum and one gated loading floor serve every trip. A return retraces
// exactly the same poses, closing before the cage leaves the top landing.
export function travel(s: MillState, fraction: number) {
    const worker = s.phase === 'workers';
    const lowering = s.phase === 'lower';
    const moving = worker || lowering || s.phase === 'hoist';
    const up = !moving && s.cargo && s.phase !== 'basket' && s.phase !== 'send';
    const f = worker ? clamp((Math.min(fraction, 1-fraction)-.10)/.29)
        : lowering ? 1 - fraction : s.phase === 'hoist' ? fraction : Number(up);
    const rise = RISE * ease(f / .78);
    const gate = ease((f - .78) / .12);
    const shift = ease((f - .90) / .10);
    return { rise, gate, shift, worker, moving };
}

// The four inner braces are a quarter turn apart. A second, staggered
// pickup catches the outer three between them, once each per revolution.
export const ROTOR_PASS = [0,4,1,5,2,6,3] as const;
export function sensorAngle(passed: number, fraction: number) {
    const angle = (n: number) => n === 0 ? 0 : Math.min(360, 45*(n+1));
    return mix(angle(passed), angle(passed+1), clamp(fraction));
}
