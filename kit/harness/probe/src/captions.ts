// The caption search (DESIGN.md §9.5, captions; gap 56) and the page's visible text (§5.7, the recovery).
// A caption is an element whose text, with white space collapsed, equals the caption text of a variant in
// kit-data lines, searched in the document and in every shadow root the page made (closed ones included:
// the probe keeps them from attachShadow, §5.3). Where an element and one inside it both match, the inner
// one is the caption.

import { TEXT_CUT_CHARS } from './consts.ts';
import { captionTable, collapse } from './kit.ts';
import type { KitData } from './types.ts';
import { cut, round3 } from './util.ts';
import type { Page } from './wrap.ts';

export interface CaptionFound {
  line: string;
  variant: number;
  text: string;
  style: Record<string, string>;
  rect: [number, number, number, number];
  text_w: number;
  lines: number;
  on_top: boolean;
  visible: boolean;
}

/** The computed style properties §9.5 checks. */
export const STYLE_KEYS = [
  'color',
  'font-weight',
  'font-size',
  'line-height',
  'font-family',
  'text-align',
  'background-color',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'box-shadow',
  'outline-style',
  'outline-width',
  'animation-name',
  'animation-duration',
  'transition-property',
  'transition-duration',
  'opacity',
  'display',
  'visibility',
  'white-space',
  'position',
  'z-index',
] as const;

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'TITLE', 'HEAD', 'META', 'LINK']);

function roots(page: Page): (Document | ShadowRoot)[] {
  const out: (Document | ShadowRoot)[] = [document];
  for (const r of page.shadowRoots) if (r.root) out.push(r.root);
  return out;
}

/** The innermost element at a point, through every shadow root, open or closed. */
export function deepElementFromPoint(page: Page, x: number, y: number): Element | null {
  let el = document.elementFromPoint(x, y);
  for (let depth = 0; el && depth < 32; depth++) {
    const host = el;
    const root = (host as Element & { shadowRoot: ShadowRoot | null }).shadowRoot ?? page.shadowRoots.find((r) => r.host === host)?.root ?? null;
    if (!root || typeof root.elementFromPoint !== 'function') break;
    const inner = root.elementFromPoint(x, y);
    if (!inner || inner === host) break;
    el = inner;
  }
  return el;
}

/**
 * Runs `fn` with `el` taking pointer events. elementFromPoint passes over an element whose pointer-events
 * is none, as a caption laid over the canvas often is so that taps reach the canvas, so for the moment of
 * the check the caption takes them (pointer-events: auto !important on the element itself), and its own
 * style comes back as it was before the function returns, with no frame drawn in between (DESIGN.md,
 * Changes during build, probe unit).
 */
function asHitTarget<T>(el: Element, fn: () => T): T {
  const st = (el as Partial<ElementCSSInlineStyle>).style;
  if (!st || typeof st.setProperty !== 'function') return fn();
  let hadAttr = true;
  let old = '';
  let prio = '';
  try {
    hadAttr = el.hasAttribute('style');
    old = st.getPropertyValue('pointer-events');
    prio = st.getPropertyPriority('pointer-events');
    st.setProperty('pointer-events', 'auto', 'important');
  } catch {
    return fn();
  }
  try {
    return fn();
  } finally {
    try {
      if (old) st.setProperty('pointer-events', old, prio);
      else st.removeProperty('pointer-events');
      if (!hadAttr && !el.getAttribute('style')) el.removeAttribute('style');
    } catch {
      /* hostile */
    }
  }
}

/** Whether `inner` is `outer` or inside it, crossing shadow boundaries upward. */
function within(inner: Node | null, outer: Element): boolean {
  let n: Node | null = inner;
  for (let depth = 0; n && depth < 4096; depth++) {
    if (n === outer) return true;
    const parent: Node | null = n.parentNode;
    n = parent instanceof ShadowRoot ? parent.host : parent;
  }
  return false;
}

function opacityChain(el: Element): number {
  let o = 1;
  let n: Element | null = el;
  for (let depth = 0; n && depth < 4096; depth++) {
    const v = parseFloat(getComputedStyle(n).opacity);
    if (Number.isFinite(v)) o *= v;
    const parent: Node | null = n.parentNode;
    n = parent instanceof ShadowRoot ? parent.host : parent instanceof Element ? parent : null;
  }
  return o;
}

export function makeCaptionSearch(kit: KitData, page: Page): () => CaptionFound[] {
  const table = captionTable(kit);
  let minLen = Infinity;
  let maxLen = 0;
  for (const k of table.keys()) {
    minLen = Math.min(minLen, k.length);
    maxLen = Math.max(maxLen, k.length);
  }
  return function find(): CaptionFound[] {
    if (!table.size) return [];
    const matches: { el: Element; line: string; variant: number; text: string }[] = [];
    for (const root of roots(page)) {
      let all: NodeListOf<Element>;
      try {
        all = root.querySelectorAll('*');
      } catch {
        continue;
      }
      for (const el of all) {
        if (SKIP.has(el.tagName)) continue;
        const raw = el.textContent;
        if (!raw || raw.length < minLen || raw.length > maxLen * 4 + 256) continue;
        const text = collapse(raw);
        const hit = table.get(text);
        if (hit) matches.push({ el, line: hit.line, variant: hit.variant, text });
      }
    }
    // the innermost match: drop any that has another match inside it
    const inner = matches.filter((m) => !matches.some((o) => o !== m && o.el !== m.el && within(o.el, m.el)));
    const out: CaptionFound[] = [];
    for (const m of inner) {
      const el = m.el;
      const cs = getComputedStyle(el);
      const style: Record<string, string> = {};
      for (const k of STYLE_KEYS) style[k] = cut(cs.getPropertyValue(k), 300);
      const r = el.getBoundingClientRect();
      let textW = 0;
      let lineCount = 0;
      try {
        const range = document.createRange();
        range.selectNodeContents(el);
        textW = range.getBoundingClientRect().width;
        const tops = [...range.getClientRects()].filter((q) => q.width > 0 && q.height > 0).map((q) => q.top).sort((a, b) => a - b);
        for (let i = 0; i < tops.length; i++) if (i === 0 || tops[i] - tops[i - 1] > 4) lineCount++;
      } catch {
        /* no range on this node */
      }
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const hitEl = r.width > 0 && r.height > 0 ? asHitTarget(el, () => deepElementFromPoint(page, cx, cy)) : null;
      const onTop = !!hitEl && within(hitEl, el);
      const displayed = el.getClientRects().length > 0 && (typeof (el as HTMLElement).checkVisibility !== 'function' || (el as HTMLElement).checkVisibility());
      const visible =
        displayed &&
        cs.visibility === 'visible' &&
        opacityChain(el) === 1 &&
        r.width > 0 &&
        r.height > 0 &&
        r.left >= 0 &&
        r.top >= 0 &&
        r.right <= window.innerWidth &&
        r.bottom <= window.innerHeight;
      out.push({
        line: m.line,
        variant: m.variant,
        text: cut(m.text, 500),
        style,
        rect: [round3(r.left), round3(r.top), round3(r.width), round3(r.height)],
        text_w: round3(textW),
        lines: lineCount,
        on_top: onTop,
        visible,
      });
    }
    return out;
  };
}

/**
 * The page's visible text (§5.7): document.body.innerText, plus the text inside the shadow roots the page
 * made, with every caption's text taken out (§9.5), white space collapsed, cut to 2 KB.
 */
export function visibleText(kit: KitData | null, page: Page): string {
  let text = '';
  try {
    text = document.body ? document.body.innerText : '';
  } catch {
    text = '';
  }
  for (const r of page.shadowRoots) {
    try {
      for (const child of r.root.children) if (child instanceof HTMLElement) text += `\n${child.innerText}`;
    } catch {
      /* hostile */
    }
  }
  let flat = collapse(text);
  if (kit) {
    const captions = [...captionTable(kit).keys()].sort((a, b) => b.length - a.length);
    for (const c of captions) if (c) flat = flat.split(c).join(' ');
    flat = collapse(flat);
  }
  return cut(flat, TEXT_CUT_CHARS);
}
