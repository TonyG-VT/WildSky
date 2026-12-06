// Made from rh-captions@1.0.0's palette.ts with Aetherwild's own property names (--aw-, not --rh-).
// The card uses dark ink on cream with a thin brass rim. A pale highlight marks the spoken word.
// The CSS reads these custom properties, and a test checks that the contrast is at least 7 to 1.
export const CARD_COLOURS = {
    cream: '#F8F1DF',
    creamShade: '#F1E6CB',
    ink: '#2A2019',
    inkSoft: '#5A4A3A',
    brassDark: '#8C6A35',
    brassLight: '#DCBD7E',
    brassMid: '#AD8547',
    /** The pale light behind the word being said. */
    lit: '#FFFFFF',
    litGlow: '#BFD9EE'
} as const;

/** The type: the Mac's own system face with its one-storey "a" switched on (cv07). */
export const CARD_FONT = {
    family: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    features: '"cv07" 1'
} as const;

function channel(hex: string, i: number): number {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance of a #RRGGBB colour. */
export function luminance(hex: string): number {
    return 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
}

/** WCAG contrast ratio between two #RRGGBB colours. */
export function contrast(a: string, b: string): number {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
}

/** Puts the card's colours and type on an element as CSS custom properties. */
export function applyCardTheme(el: HTMLElement): void {
    const s = el.style;
    s.setProperty('--aw-cream', CARD_COLOURS.cream);
    s.setProperty('--aw-cream-shade', CARD_COLOURS.creamShade);
    s.setProperty('--aw-ink', CARD_COLOURS.ink);
    s.setProperty('--aw-ink-soft', CARD_COLOURS.inkSoft);
    s.setProperty('--aw-brass-dark', CARD_COLOURS.brassDark);
    s.setProperty('--aw-brass-light', CARD_COLOURS.brassLight);
    s.setProperty('--aw-brass-mid', CARD_COLOURS.brassMid);
    s.setProperty('--aw-lit', CARD_COLOURS.lit);
    s.setProperty('--aw-lit-glow', CARD_COLOURS.litGlow);
    s.setProperty('--aw-font', CARD_FONT.family);
    s.setProperty('--aw-font-features', CARD_FONT.features);
}
