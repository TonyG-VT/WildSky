/** Easing curves: each maps progress 0..1 to 0..1, with ease(0) = 0 and ease(1) = 1. */
export type Easing = (t: number) => number;

export const easings = {
  linear: (t: number) => t,
  quadIn: (t: number) => t * t,
  quadOut: (t: number) => t * (2 - t),
  quadInOut: (t: number) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  cubicIn: (t: number) => t * t * t,
  cubicOut: (t: number) => {
    const u = t - 1;
    return u * u * u + 1;
  },
  cubicInOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  sineIn: (t: number) => 1 - Math.cos((t * Math.PI) / 2),
  sineOut: (t: number) => Math.sin((t * Math.PI) / 2),
  sineInOut: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
} as const satisfies Record<string, Easing>;

export type EasingName = keyof typeof easings;

export function resolveEasing(ease: Easing | EasingName | undefined): Easing {
  if (ease === undefined) return easings.linear;
  if (typeof ease === "function") return ease;
  const found: Easing | undefined = Object.prototype.hasOwnProperty.call(easings, ease) ? easings[ease] : undefined;
  if (found === undefined) throw new RangeError(`unknown easing "${String(ease)}"`);
  return found;
}
