// Made from rh-captions@1.0.0's icons.ts with Aetherwild's own class name (aw-icon, not rh-icon).
// Games supply Picture-level drawings as SVG bodies on a 24 by 24 grid.
// A picture without a drawing appears as a plain ring.

const S = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';

/** An icon as an SVG element's markup, or a plain ring for an id with no drawing yet. */
export function iconSvg(id: string, extraClass = '', icons: Readonly<Record<string, string>> = {}): string {
    const body = icons[id] ?? `<circle ${S} cx="12" cy="12" r="6"/>`;
    return `<svg class="aw-icon ${extraClass}" viewBox="0 0 24 24" aria-hidden="true" data-icon="${icons[id] ? id : 'unknown'}">${body}</svg>`;
}
