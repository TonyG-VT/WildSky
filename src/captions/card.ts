// The caption card, made from rh-captions@1.0.0 (library/rh-captions/card.ts, Riverheart's src/reading/card.ts
// at b9-10). Changed here: Aetherwild's own class and property names (aw-, not Riverheart's rh-); the imports
// reach the library's unchanged parts; and setBig() for the menu's "Bigger captions", which measures the
// card's parts again at the bigger type. Everything else is the library's.
//
// The caption card: dark ink on a cream card in a thin brass rim, at the bottom of the screen. Each
// word lights up pale as it is said, and any word can be tapped to hear it. At the Picture level the
// card shows the line's pictures, numerals and symbols instead of words, each pulsing as the voice
// gets to it. It draws the reading speaker's state and nothing else.
//
// On each text screen the speaker's name appears in bold, followed by a colon. It stays outside
// the line's words, so it is never highlighted or spoken on tap.
//
// The card shows at most two rows of words. Longer screens appear in parts, each with the
// speaker's name, as the voice reaches the first word of that part (parts.ts).
import './card.css';
import { iconSvg } from './icons.ts';
import { CAPTION_MAX_ROWS, partEnd, partOf } from '../../library/rh-captions/parts.ts';
import { sameWordKey, type CaptionPlan, type PictureElementView } from '../../library/rh-captions/plan.ts';
import type { ReadingSpeaker } from './speaker.ts';
import { captionName } from '../../library/rh-captions/who.ts';

export interface CaptionCard {
    readonly element: HTMLElement;
    /** Hides the card while another screen covers the scene. */
    setHidden(hidden: boolean): void;
    /** The menu's "Bigger captions": bigger type, and the card's parts measured again at it. */
    setBig(big: boolean): void;
    destroy(): void;
}

export interface CaptionCardOptions {
    /** The player's name for their own lines, or null if they picked no name. */
    readonly childName?: () => string | null;
    /** The display name for each speaker id. */
    readonly names?: Readonly<Record<string, string>>;
    /** The SVG body for each picture id, drawn on a 24 by 24 grid. */
    readonly icons?: Readonly<Record<string, string>>;
}

const MAX_GROUP = 20;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

/** One Picture-level element as the card draws it. Other views can reuse it. */
export function pictureElement(e: PictureElementView, icons: Readonly<Record<string, string>> = {}): HTMLElement {
    const on = e.on === undefined ? '' : sameWordKey(e.on);
    let node: HTMLElement;
    if ('numeral' in e) {
        node = el('span', 'aw-pic aw-pic-num', String(e.numeral));
        node.dataset['say'] = String(e.numeral);
    } else if ('group' in e) {
        node = el('span', 'aw-pic aw-pic-group');
        const n = typeof e.count === 'number' ? Math.max(0, Math.min(MAX_GROUP, e.count)) : 0;
        if (e.state) node.dataset['state'] = e.state;
        node.innerHTML = Array.from({ length: n }, () => iconSvg(e.group, '', icons)).join('');
        if (typeof e.count === 'number') node.dataset['say'] = String(e.count);
    } else if ('countRun' in e) {
        node = el('span', 'aw-pic aw-pic-run');
        for (const v of e.countRun) {
            const n = el('span', 'aw-pic-num aw-pic-run-num', String(v));
            n.dataset['say'] = String(v);
            node.appendChild(n);
        }
        if (e.icon) node.insertAdjacentHTML('afterbegin', iconSvg(e.icon, '', icons));
    } else if ('symbol' in e) {
        node = el('span', 'aw-pic aw-pic-sym', e.symbol);
    } else {
        node = el('span', 'aw-pic aw-pic-icon');
        if (e.state) node.dataset['state'] = e.state;
        node.innerHTML = iconSvg(e.icon, '', icons);
    }
    if (on) node.dataset['on'] = on;
    return node;
}

/** A Picture level's frames, side by side. */
export function pictureStrip(
    frames: ReadonlyArray<{ readonly show: readonly PictureElementView[] }>,
    icons: Readonly<Record<string, string>> = {}
): HTMLElement {
    const strip = el('div', 'aw-caption-strip');
    for (const frame of frames) {
        const f = el('div', 'aw-frame');
        for (const e of frame.show) f.appendChild(pictureElement(e, icons));
        strip.appendChild(f);
    }
    return strip;
}

function drawScreen(
    body: HTMLElement, plan: CaptionPlan, screen: number, who: string | null, icons: Readonly<Record<string, string>> = {}
): void {
    body.replaceChildren();
    const s = plan.screens[screen];
    if (!s) return;
    if (plan.kind === 'picture') {
        body.appendChild(pictureStrip(s.frames, icons));
        return;
    }
    const text = el('p', 'aw-caption-text');
    if (who) {
        text.appendChild(el('b', 'aw-caption-who', `${who}:`));
        text.appendChild(document.createTextNode(' '));
    }
    s.tokens.forEach((token, i) => {
        if (i > 0) text.appendChild(document.createTextNode(' '));
        const w = el('span', `aw-w aw-w-${token.kind}`, token.text);
        w.dataset['s'] = String(screen);
        w.dataset['i'] = String(i);
        text.appendChild(w);
    });
    body.appendChild(text);
}

/**
 * Where each part of the drawn screen starts, as word numbers ([0] when the screen fits the rows). It lays
 * the words out one part at a time and reads which row each word lands on, so it holds at any window size,
 * reading level and name. Leaves the words of the last part laid out: the caller shows the part it wants.
 */
function measureParts(body: HTMLElement): number[] {
    const text = body.querySelector<HTMLElement>('.aw-caption-text');
    const words = text ? Array.from(text.querySelectorAll<HTMLElement>('.aw-w')) : [];
    const starts = [0];
    if (!text || words.length < 2) return starts;
    const rowHeight = parseFloat(getComputedStyle(text).lineHeight);
    if (!(rowHeight > 0)) return starts;
    const who = text.querySelector<HTMLElement>('.aw-caption-who');
    const said = words.map((w) => w.textContent ?? '');
    for (let from = 0; from < words.length;) {
        words.forEach((w, i) => { w.hidden = i < from; });
        const top = (who ?? words[from]!).offsetTop;
        let over = -1;
        for (let i = from; i < words.length; i++) {
            if (Math.round((words[i]!.offsetTop - top) / rowHeight) >= CAPTION_MAX_ROWS) { over = i; break; }
        }
        // (over === from: the card is too narrow for one word after the name; nothing to split)
        if (over <= from) break;
        from = partEnd(said, from, over);
        starts.push(from);
    }
    return starts;
}

/** A silent first screen for painting under a cover. Reuse the real layout without
 * subscribing to speech, announcing the line, or attaching the live card's controls. */
export function previewCard(source: HTMLElement, plan: CaptionPlan, names: Readonly<Record<string, string>>): HTMLElement {
    const card = source.cloneNode(false) as HTMLElement;
    card.removeAttribute('aria-live');
    card.setAttribute('aria-hidden', 'true');
    card.inert = true;
    card.dataset.shown = 'false';
    card.dataset.level = plan.level;
    card.dataset.kind = plan.kind;
    card.dataset.speaker = plan.speaker;
    const rim = el('div', 'aw-caption-rim');
    const body = el('div', 'aw-caption-body');
    drawScreen(body, plan, 0, captionName(plan.speaker, null, names));
    rim.append(body);
    card.append(rim);
    return card;
}

/** Measure only after the preview is in the document. */
export function fitPreview(card: HTMLElement): void {
    const body = card.querySelector<HTMLElement>('.aw-caption-body')!;
    const end = measureParts(body)[1] ?? Infinity;
    body.querySelectorAll<HTMLElement>('.aw-w').forEach((word, i) => { word.hidden = i >= end; });
}

/** Mounts the card on the page (default: the body). It follows the speaker from then on. */
export function mountCaptionCard(speaker: ReadingSpeaker, root: HTMLElement = document.body, options: CaptionCardOptions = {}): CaptionCard {
    const card = el('section', 'aw-caption');
    card.setAttribute('aria-live', 'polite');
    card.dataset['shown'] = 'false';
    card.dataset['big'] = 'false';
    const rim = el('div', 'aw-caption-rim');
    const body = el('div', 'aw-caption-body');
    rim.appendChild(body);
    card.appendChild(rim);
    root.appendChild(card);

    let drawnPlan: CaptionPlan | null = null;
    let drawnScreen = -1;
    let hidden = false;
    // The drawn screen's parts (where each starts), the part showing, and the word that has to be in view:
    // the one being said, or the last one said.
    let parts: number[] = [0];
    let part = -1;
    let inView = 0;

    const showPart = (next: number) => {
        part = next;
        const from = parts[part] ?? 0, to = parts[part + 1] ?? Infinity;
        body.querySelectorAll<HTMLElement>('.aw-w').forEach((w, i) => { w.hidden = i < from || i >= to; });
        card.dataset['part'] = String(part);
        card.dataset['parts'] = String(parts.length);
    };

    const redraw = () => {
        const st = speaker.state();
        const plan = st.plan;
        const show = !!plan && !hidden && st.screen >= 0;
        card.dataset['shown'] = String(show);
        if (!plan) { drawnPlan = null; drawnScreen = -1; return; }
        if (plan !== drawnPlan || st.screen !== drawnScreen) {
            // the level first: it sets the size of the type, which the parts are measured at
            card.dataset['level'] = plan.level;
            card.dataset['kind'] = plan.kind;
            card.dataset['line'] = plan.line;
            card.dataset['speaker'] = plan.speaker;
            drawScreen(body, plan, st.screen, captionName(plan.speaker, options.childName?.() ?? null, options.names), options.icons);
            drawnPlan = plan;
            drawnScreen = st.screen;
            parts = plan.kind === 'picture' ? [0] : measureParts(body);
            inView = 0;
            part = -1;
        }
        if (st.token >= 0) inView = st.token;
        if (partOf(parts, inView) !== part) showPart(partOf(parts, inView));
        card.dataset['playing'] = String(st.playing);
        for (const w of body.querySelectorAll<HTMLElement>('.aw-w')) w.classList.toggle('lit', Number(w.dataset['i']) === st.token);
        const said = st.token >= 0 ? plan.screens[st.screen]?.tokens[st.token] : undefined;
        const key = said ? sameWordKey(said.word) : '';
        for (const p of body.querySelectorAll<HTMLElement>('[data-on]')) p.classList.toggle('pulse', key !== '' && p.dataset['on'] === key);
    };

    const onClick = (event: MouseEvent) => {
        const target = event.target as HTMLElement | null;
        const word = target?.closest<HTMLElement>('.aw-w');
        if (word) {
            speaker.tap(Number(word.dataset['s']), Number(word.dataset['i']));
            return;
        }
        const pic = target?.closest<HTMLElement>('[data-say]');
        if (pic?.dataset['say']) speaker.sayWord(pic.dataset['say']);
    };
    card.addEventListener('click', onClick);
    // The rows change with the window's size: the screen on the card is cut into parts again.
    const onResize = () => {
        if (!drawnPlan || drawnPlan.kind === 'picture') return;
        parts = measureParts(body);
        showPart(partOf(parts, inView));
    };
    window.addEventListener('resize', onResize);
    const stop = speaker.subscribe(redraw);
    redraw();

    return {
        element: card,
        setHidden(next) {
            if (hidden === next) return;
            hidden = next;
            redraw();
        },
        setBig(big) {
            if ((card.dataset['big'] === 'true') === big) return;
            card.dataset['big'] = String(big);
            onResize();
        },
        destroy() {
            stop();
            card.removeEventListener('click', onClick);
            window.removeEventListener('resize', onResize);
            card.remove();
        }
    };
}
