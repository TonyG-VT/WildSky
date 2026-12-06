// Small DOM helpers for the screens. No timers: anything that waits uses the game clock or a CSS
// transition. Made from Riverheart's src/ui/dom.ts (build/b9-10).

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

/** Shows or hides a screen that fades with CSS (data-shown on the element). */
export function setShown(node: HTMLElement, shown: boolean): void {
    if (node.dataset['shown'] === String(shown)) return;
    node.dataset['shown'] = String(shown);
    node.setAttribute('aria-hidden', String(!shown));
    if (shown) node.removeAttribute('inert'); else node.setAttribute('inert', '');
}

const SVG = 'http://www.w3.org/2000/svg';
/** A picture drawn on a 48 by 48 grid, for a button. */
export function picture(paths: string, className: string): SVGSVGElement {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 48 48');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', className);
    svg.innerHTML = paths;
    return svg;
}
