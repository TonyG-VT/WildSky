// The caption plan: what the caption card shows for one line at one reading level, screen by
// screen, and when each word lights. Pure: no engine, no DOM, no clock. The reading speaker plays
// a plan on the game clock, and the card draws it.
//
// Recorded lines use the voice builder's word timings. Until a recording is ready, the plan
// estimates a calm speaking pace so the words still light in order.
import type { WordTiming } from '../rh-voice-lookup/words.ts';
import { renderLevel, renderStrip, voiceText, type ShownElement } from '../rh-reading-lines/render.ts';
import { fillSlots } from '../rh-reading-lines/text.ts';
import type { LevelTable, Line, PictureLevel } from '../rh-reading-lines/types.ts';
import type { ReadingLevel } from '../rh-reading-lines/reading-levels.ts';

export type Values = Readonly<Record<string, number>>;

export type TokenKind = 'word' | 'number' | 'symbol';

/** One thing on the card that can light and be tapped: a word, a numeral or a math symbol. */
export interface CaptionToken {
    /** As written, with its punctuation ("aboard!"). */
    readonly text: string;
    /** What saying it means: the word without punctuation ("aboard"), the numeral ("7"), or the symbol ("+"). */
    readonly word: string;
    readonly kind: TokenKind;
    /** Seconds from the line's start when it is said, or null when the voice skips it. */
    readonly start: number | null;
    readonly end: number | null;
}

/** One thing a Picture frame shows, with the word that makes it pulse as the voice says it. */
export type PictureElementView = ShownElement & { readonly on?: string };

/** One Picture frame: what shows together while its screen is said. */
export interface PictureFrameView {
    readonly show: readonly PictureElementView[];
    readonly with?: number;
}

/** One screen of the line: what is on the card at once. */
export interface CaptionScreen {
    /** The words said on this screen. At the Picture level they are said but not shown. */
    readonly tokens: readonly CaptionToken[];
    /** The Picture level's frames for this screen. */
    readonly frames: readonly PictureFrameView[];
    /** Seconds from the line's start. */
    readonly start: number;
    readonly end: number;
}

export interface CaptionPlan {
    readonly line: string;
    readonly speaker: string;
    readonly level: ReadingLevel;
    /** "picture": nothing to read, the frames show with the voice. "text": captions to read. */
    readonly kind: 'picture' | 'text';
    readonly screens: readonly CaptionScreen[];
    /** Seconds the whole line takes. */
    readonly duration: number;
    /** Where the word times came from. */
    readonly timing: 'voice' | 'estimated';
    readonly values: Values;
}

/** The pace a line is estimated at before it has a voice. A calm grown-up talking to a six-year-old. */
export const PACE = {
    leadIn: 0.15,
    wordBase: 0.2,
    perLetter: 0.05,
    wordMin: 0.24,
    wordMax: 0.75,
    afterComma: 0.2,
    afterSentence: 0.5,
    betweenScreens: 0.35,
    tail: 0.35
} as const;

const SYMBOLS = new Set(['+', '−', '-', '=', '☐', '□', '×', '÷', '<', '>']);

/** Splits one caption into tokens, without times. */
export function captionTokens(caption: string): Array<Omit<CaptionToken, 'start' | 'end'>> {
    return caption
        .split(/\s+/)
        .filter((t) => t.length > 0)
        .map((text) => {
            if (SYMBOLS.has(text)) return { text, word: text, kind: 'symbol' as const };
            const word = text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
            if (/^\d+$/.test(word)) return { text, word, kind: 'number' as const };
            return { text, word, kind: 'word' as const };
        });
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
    'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** A whole number from 0 to 999 in words, the way the voice says it ("one hundred twenty"). */
export function numberWords(n: number): string {
    if (!Number.isInteger(n) || n < 0 || n > 999) return String(n);
    if (n < 20) return ONES[n]!;
    if (n < 100) return TENS[Math.floor(n / 10)]! + (n % 10 ? ` ${ONES[n % 10]}` : '');
    const rest = n % 100;
    return `${ONES[Math.floor(n / 100)]} hundred${rest ? ` ${numberWords(rest)}` : ''}`;
}

/** A word as the aligner compares it: lower case, letters and digits only, numerals as words. */
export function sameWordKey(word: string): string {
    const plain = word.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]/gu, '');
    return /^\d+$/.test(plain) ? numberWords(Number(plain)).replace(/\s+/g, '') : plain;
}

/**
 * Matches the card's tokens to the voice's words, in order: the index in `words` each token was
 * said at, or -1. Tolerant of small differences (a number said as a word, a skipped symbol).
 */
export function alignWords(tokens: ReadonlyArray<{ readonly word: string; readonly kind: TokenKind }>, words: readonly WordTiming[]): number[] {
    const spoken = words.map((w, i) => ({ i, key: sameWordKey(w.word) })).filter((w) => w.key !== '');
    const out: number[] = [];
    let j = 0;
    for (const token of tokens) {
        const key = sameWordKey(token.word);
        if (key === '' || token.kind === 'symbol') { out.push(-1); continue; }
        let found = -1;
        for (let k = j; k < Math.min(spoken.length, j + 4); k++) {
            if (spoken[k]!.key === key) { found = k; break; }
        }
        if (found === -1 && j < spoken.length && token.kind === 'word') found = j;   // said a little differently: keep the order
        if (found === -1) { out.push(-1); continue; }
        out.push(spoken[found]!.i);
        j = found + 1;
    }
    return out;
}

function estimateWord(word: string): number {
    const letters = word.replace(/[^\p{L}\p{N}]/gu, '').length;
    return Math.min(PACE.wordMax, Math.max(PACE.wordMin, PACE.wordBase + PACE.perLetter * letters));
}

function pauseAfter(text: string): number {
    if (/[.!?]["')\]]*$/.test(text)) return PACE.afterSentence;
    if (/[,:]["')\]]*$/.test(text)) return PACE.afterComma;
    return 0.04;
}

interface Draft {
    readonly tokens: Array<Omit<CaptionToken, 'start' | 'end'>>;
    readonly frames: readonly PictureFrameView[];
}

/** A Picture level's strip with numbers filled in, each element keeping the word it pulses on. */
export function pictureFrames(line: Line, level: string, values: Values): PictureFrameView[] {
    const entry = line.levels?.[level];
    const shown = renderStrip(line, level, values);
    if (!entry || !('strip' in entry) || !shown) return [];
    const raw = (entry as PictureLevel).strip;
    return shown.map((frame, i) => ({
        ...(frame.with === undefined ? {} : { with: frame.with }),
        show: frame.show.map((element, j) => {
            const on = raw[i]?.show[j]?.on;
            return on === undefined ? element : { ...element, on: fillSlots(on, values) };
        })
    }));
}

/** Times every token at an estimated pace; returns the screens and the line's length. */
function estimate(drafts: readonly Draft[]): { screens: CaptionScreen[]; duration: number } {
    let t = PACE.leadIn;
    const screens: CaptionScreen[] = [];
    drafts.forEach((draft, s) => {
        const start = s === 0 ? 0 : t;
        if (s > 0) t += PACE.betweenScreens;
        const tokens = draft.tokens.map((token) => {
            if (token.kind === 'symbol' || token.word === '') return { ...token, start: null, end: null };
            const from = t;
            const to = t + estimateWord(token.word === token.text ? token.word : token.text);
            t = to + pauseAfter(token.text);
            return { ...token, start: from, end: to };
        });
        if (tokens.length === 0) t += 1.2;   // a screen with nothing said still shows for a moment
        screens.push({ tokens, frames: draft.frames, start, end: t });
    });
    const duration = t + PACE.tail;
    if (screens.length > 0) {
        const last = screens[screens.length - 1]!;
        screens[screens.length - 1] = { ...last, end: duration };
    }
    for (let s = 0; s + 1 < screens.length; s++) screens[s] = { ...screens[s]!, end: screens[s + 1]!.start };
    return { screens, duration };
}

/** Times every token from the voice's words. */
function fromVoice(drafts: readonly Draft[], words: readonly WordTiming[], durationSeconds: number): { screens: CaptionScreen[]; duration: number } {
    const flat = drafts.flatMap((d) => d.tokens);
    const map = alignWords(flat, words);
    let n = 0;
    const timed = drafts.map((draft) => draft.tokens.map((token) => {
        const w = map[n++] ?? -1;
        const hit = w >= 0 ? words[w] : undefined;
        return hit ? { ...token, start: hit.wordStart, end: hit.wordEnd } : { ...token, start: null, end: null };
    }));
    const duration = Math.max(durationSeconds, 0.1);
    // A screen starts as its first word is said (the first screen at 0) and ends as the next starts.
    const firstSaid = timed.map((tokens) => tokens.find((t) => t.start !== null)?.start ?? null);
    const starts: number[] = [];
    for (let s = 0; s < drafts.length; s++) {
        const prev = s === 0 ? 0 : starts[s - 1]!;
        const own = firstSaid[s];
        starts.push(s === 0 ? 0 : Math.max(prev, own === null || own === undefined ? prev : Math.max(0, own - 0.15)));
    }
    const screens = drafts.map((draft, s) => ({
        tokens: timed[s]!,
        frames: draft.frames,
        start: starts[s]!,
        end: s + 1 < drafts.length ? starts[s + 1]! : duration
    }));
    return { screens, duration };
}

/** The level whose recording a level plays: a picture level plays its voiceFrom level. */
export function voicedLevel(level: ReadingLevel, table: LevelTable): ReadingLevel {
    const rule = table.levels.find((l) => l.id === level);
    return (rule?.kind === 'picture' && rule.voiceFrom ? rule.voiceFrom : level) as ReadingLevel;
}

/**
 * Plans one line at one level, with its numbers filled in. `voice` is the clip's word timings and
 * length when the line has a voice at this level; leave it out to estimate.
 */
export function planCaption(
    line: Line,
    level: ReadingLevel,
    table: LevelTable,
    values: Values,
    voice?: { readonly words: readonly WordTiming[]; readonly duration: number } | null
): CaptionPlan {
    const rule = table.levels.find((l) => l.id === level);
    const picture = rule?.kind === 'picture';
    const said = voiceText(line, level, table, values) ?? renderLevel(line, level, values) ?? [];
    const strip = picture ? pictureFrames(line, level, values) : [];
    const drafts: Draft[] = said.map((caption, s) => ({
        tokens: captionTokens(caption),
        frames: picture ? strip.filter((f) => (f.with ?? 1) === s + 1) : []
    }));
    if (drafts.length === 0 && picture && strip.length > 0) drafts.push({ tokens: [], frames: strip });
    const timed = voice && voice.words.length > 0 ? fromVoice(drafts, voice.words, voice.duration) : estimate(drafts);
    return {
        line: line.id,
        speaker: line.speaker,
        level,
        kind: picture ? 'picture' : 'text',
        screens: timed.screens,
        duration: timed.duration,
        timing: voice && voice.words.length > 0 ? 'voice' : 'estimated',
        values
    };
}

/** Where a plan is at a moment: which screen shows, and which token is being said (-1 in a pause). */
export function positionAt(plan: CaptionPlan, seconds: number, leadSeconds = 0.05): { screen: number; token: number } {
    const { screens } = plan;
    if (screens.length === 0) return { screen: -1, token: -1 };
    let screen = 0;
    for (let s = 0; s < screens.length; s++) if (seconds >= screens[s]!.start) screen = s;
    const t = seconds + leadSeconds;
    const tokens = screens[screen]!.tokens;
    let token = -1;
    for (let i = 0; i < tokens.length; i++) {
        const k = tokens[i]!;
        if (k.start !== null && k.end !== null && t >= k.start && t < Math.max(k.end, k.start + 0.12)) token = i;
    }
    return { screen, token };
}
