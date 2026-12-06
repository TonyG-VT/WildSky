// The reading speaker, made from rh-captions@1.0.0 (library/rh-captions/speaker.ts). Changed here: the imports
// reach the library's unchanged parts. Each new request takes the card, stops the previous recording,
// and ignores any older recording that is still loading.
//
// The reading speaker says a line on the game clock at the child's reading level. Its state
// identifies the screen and word to draw. The card draws that state in a browser and callers
// can also read it in Node.
//
// A game supplies recordings through VoiceSource. Without a recording the line plays
// silently and its words light at an estimated pace.
import { ClockCancelledError, type ClipHandle, type GameClock } from '../../library/rh-game-clock/index.ts';
import type { NewEvent, SayOptions, Speaker } from '../../library/rh-captions/speaker-types.ts';
import type { ReadingLevel } from '../../library/rh-reading-lines/reading-levels.ts';
import type { LineLibrary } from '../../library/rh-captions/library.ts';
import type { Line } from '../../library/rh-reading-lines/types.ts';
import { planCaption, positionAt, sameWordKey, voicedLevel, type CaptionPlan, type Values } from '../../library/rh-captions/plan.ts';
import { SILENT_VOICE, type LineVoice, type VoiceSource } from '../../library/rh-captions/voice.ts';

export interface ReadingState {
    /** The line on the card, or null when the card is empty. */
    readonly plan: CaptionPlan | null;
    /** The screen showing. */
    readonly screen: number;
    /** The token being said on that screen, or -1. */
    readonly token: number;
    /** True while the line is being said. */
    readonly playing: boolean;
    /** Goes up by one on every change, so a view knows when to redraw. */
    readonly version: number;
}

export interface ReadingSpeakerOptions {
    readonly clock: GameClock;
    readonly library: LineLibrary;
    readonly voice?: VoiceSource;
    /** Called once for each line id the library doesn't have. */
    readonly onMissing?: (lineId: string) => void;
    readonly onError?: (message: string) => void;
    /** Game ms a line that isn't written yet holds its turn (default 600). */
    readonly missingMs?: number;
    /**
     * Game ms a line with a task's numbers, or one that ends with a question mark, stays on the card once it
     * has been said (default 1500), so the eye can finish it; then the card empties. A newer line takes the
     * card at once, and a tapped word starts the wait again. Any other line doesn't wait: its card empties as
     * the line ends.
     */
    readonly holdMs?: number;
}

/** A line as it starts being said: who says it, the words on the card, and how long it takes. */
export interface SaidLine {
    readonly line: string;
    /** The line's speaker id. */
    readonly speaker: string;
    readonly level: ReadingLevel;
    /** The words as the card shows them at this level, screens joined. */
    readonly text: string;
    /** How long the line takes, in seconds of game time. */
    readonly seconds: number;
    /** "voice": a recording says it. "estimated": no recording yet, so nothing is heard; the words light at a speaking pace. */
    readonly timing: 'voice' | 'estimated';
}

export interface ReadingSpeaker extends Speaker {
    state(): ReadingState;
    /** Calls back on every change of state. Returns a function that stops it. */
    subscribe(listener: () => void): () => void;
    /** The most recently shown line and its numbers, for another reading view. */
    current(): { readonly line: Line; readonly values: Values } | null;
    /** Shows the line on the card again at another level, at once (the reading-level switch). */
    relevel(level: ReadingLevel): void;
    /** Empties the card and forgets the current line, for example when a chapter changes. */
    clear(): void;
    /** Says one token of the card again (tap-to-hear). Returns the word said, or null. */
    tap(screen: number, token: number): string | null;
    /** Says a word on its own (a picture's numeral, a voiced choice). Returns true if anything could say it. */
    sayWord(word: string): boolean;
    /** Where word taps are logged: the game's event log, once the game exists. */
    setLog(log: ((event: NewEvent) => void) | null): void;
    /**
     * Called when a line starts, with its speaker, words and duration. A game can use the
     * estimated duration to animate a speaker whose line has no recording yet.
     * Returns a function that stops the calls.
     */
    onLine(listener: (said: SaidLine) => void): () => void;
}

const EMPTY: ReadingState = { plan: null, screen: -1, token: -1, playing: false, version: 0 };

/**
 * How long a said line that carries a task's numbers, or that asks a question, stays on the card by default
 * (game ms): long enough to finish reading it, not to linger into what comes next. Every other line goes as
 * it ends.
 */
export const CAPTION_HOLD_MS = 1500;

/** The end of a question: a question mark, with nothing after it but a closing quote or bracket. */
const QUESTION_END = /\?["'\u201d\u2019)\]]*$/;

/**
 * True when the last words the line says at the level on the card end with a question mark ("Who's that?").
 * A child may have to read a question to answer it, so it keeps its hold and its words to tap.
 */
function endsWithQuestion(plan: CaptionPlan): boolean {
    for (let s = plan.screens.length - 1; s >= 0; s--) {
        const tokens = plan.screens[s]!.tokens;
        if (tokens.length > 0) return QUESTION_END.test(tokens[tokens.length - 1]!.text.trim());
    }
    return false;
}

export function createReadingSpeaker(options: ReadingSpeakerOptions): ReadingSpeaker {
    const { clock, library } = options;
    const source = options.voice ?? SILENT_VOICE;
    const table = library.table;
    const missingMs = options.missingMs ?? 600;
    const holdMs = options.holdMs ?? CAPTION_HOLD_MS;
    const listeners = new Set<() => void>();
    const lineListeners = new Set<(said: SaidLine) => void>();
    const missing = new Set<string>();
    let state: ReadingState = EMPTY;
    let shown: { line: Line; values: Values; voice: LineVoice | null } | null = null;
    let turn = 0;              // the newest say(); an older one no longer drives the card
    let livePlan: CaptionPlan | null = null;   // the plan whose times light the words (null once relevelled)
    let log: ((event: NewEvent) => void) | null = null;
    let tapClip: ClipHandle | null = null;
    let lineClip: ClipHandle | null = null;
    // Game ms when the line on the card was last said in full, or a word on it was last tapped: the card
    // empties holdMs later unless a newer line has taken it. Null while nothing waits to go.
    let saidAt: number | null = null;

    const set = (patch: Partial<Omit<ReadingState, 'version'>>) => {
        const next = { ...state, ...patch };
        if (next.plan === state.plan && next.screen === state.screen && next.token === state.token && next.playing === state.playing) return;
        state = { ...next, version: state.version + 1 };
        for (const listener of [...listeners]) {
            try { listener(); } catch (err) { options.onError?.(`caption: ${err instanceof Error ? err.message : String(err)}`); }
        }
    };

    const report = (what: string, err: unknown) => options.onError?.(`${what}: ${err instanceof Error ? err.message : String(err)}`);

    async function say(lineId: string, sayOptions: SayOptions): Promise<void> {
        const { level, signal } = sayOptions;
        const label = `say.${lineId}`;
        const mine = ++turn;
        resetCard();
        if (mine !== turn) return;
        const line = library.get(lineId);
        if (!line) {
            if (!missing.has(lineId)) { missing.add(lineId); options.onMissing?.(lineId); }
            await clock.wait(missingMs, { label, ...(signal ? { signal } : {}) });
            return;
        }
        // If the caller supplies no numbers, use the item's example so its slots still show values.
        const values: Values = sayOptions.values ?? line.item?.example ?? {};

        let voice: LineVoice | null = null;
        try {
            voice = await source.line(lineId, voicedLevel(level, table), values);
        } catch (err) {
            report(`voice for ${lineId}`, err);
        }
        if (signal?.aborted) throw new ClockCancelledError('aborted', label);
        // A newer line was asked for (or the card was cleared) while this one's recording was being read:
        // the newer one has the card and the voice, so this one is dropped, never shown or played after it.
        if (mine !== turn) return;

        const plan = planCaption(line, level, table, values, voice);
        shown = { line, values, voice };
        livePlan = plan;
        const startedAt = clock.now;
        set({ plan, screen: 0, token: -1, playing: true });
        if (lineListeners.size > 0) {
            const said: SaidLine = {
                line: lineId, speaker: line.speaker, level: plan.level, seconds: plan.duration, timing: plan.timing,
                text: plan.screens.map((s) => s.tokens.map((t) => t.text).join(' ')).join(' ')
            };
            for (const listener of [...lineListeners]) {
                try { listener(said); } catch (err) { report(`line listener for ${lineId}`, err); }
            }
        }
        // A card or line listener may have cleared it or requested another line.
        if (mine !== turn) return;

        const follow = () => {
            if (mine !== turn || livePlan !== plan) return;
            const at = positionAt(plan, (clock.now - startedAt) / 1000);
            set({ screen: Math.max(0, at.screen), token: at.token });
        };
        const stops = [clock.on('tick', follow), clock.on('seeked', follow), clock.on('rewound', follow)];
        let clip: ClipHandle | null = null;
        const onAbort = () => clip?.cancel();
        try {
            if (voice) {
                const v = voice;
                clip = clock.clip({
                    duration: Math.max(1, plan.duration * 1000),
                    play(offset, rate) {
                        v.play(offset, rate);
                        // A voice listener can clear the card inside play(), before the mixer returns its handle.
                        if (mine !== turn) v.stop();
                    },
                    stop: () => v.stop()
                }, { label });
                lineClip = clip;
                signal?.addEventListener('abort', onAbort);
                if (signal?.aborted) onAbort();
                await clip.done;
            } else {
                await clock.wait(Math.max(1, plan.duration * 1000), { label, ...(signal ? { signal } : {}) });
            }
        } catch (err) {
            // Superseded requests finish normally, just like a superseded recording that was still loading.
            if (mine === turn || signal?.aborted || !(err instanceof ClockCancelledError) || err.reason !== 'cancelled') throw err;
        } finally {
            signal?.removeEventListener('abort', onAbort);
            for (const stop of stops) stop();
            if (mine === turn) {
                const card = state.plan;
                const last = card ? Math.max(0, card.screens.length - 1) : -1;
                if (signal?.aborted) {
                    set({ playing: false, token: -1 });
                    clear();
                } else if (line.item || endsWithQuestion(card ?? plan)) {
                    // A line that carries a task's numbers, or that ends with a question mark, stays on the
                    // card a moment after it is said, so the eye can finish it and tap its words; then the
                    // card empties (fadeWhenHeld). No question goes sooner than it is read.
                    set({ playing: false, token: -1, screen: last });
                    saidAt = clock.now;
                } else {
                    // Any other line's caption is up only while its speaker talks: the card empties as the line
                    // ends (the card's own short fade), so it is never up over the next picture. `turn` and
                    // `shown` stay, as in fadeWhenHeld.
                    saidAt = null;
                    set({ plan: null, screen: -1, token: -1, playing: false });
                }
            }
        }
    }

    function clear(): void {
        turn++;
        resetCard();
    }

    function resetCard(): void {
        lineClip?.cancel({ forever: true });
        lineClip = null;
        tapClip?.cancel({ forever: true });
        tapClip = null;
        shown = null;
        livePlan = null;
        saidAt = null;
        set({ plan: null, screen: -1, token: -1, playing: false });
    }

    // A held task or question clears after holdMs of idle game time. A pending line can still take
    // its turn, and current() can still return the line that was shown.
    function fadeWhenHeld(): void {
        if (saidAt === null) return;
        if (!state.plan || state.playing || tapClip) return;
        if (clock.now < saidAt) { saidAt = clock.now; return; }      // the clock went back: wait again from here
        if (clock.now - saidAt < holdMs) return;
        saidAt = null;
        set({ plan: null, screen: -1, token: -1, playing: false });
    }
    clock.on('tick', fadeWhenHeld);
    clock.on('seeked', fadeWhenHeld);

    function playSlice(voice: LineVoice, from: number, to: number, screen: number, token: number): void {
        tapClip?.cancel();
        const start = Math.max(0, from - 0.03);
        const clip = clock.clip({
            duration: Math.max(80, (to - start) * 1000 + 80),
            play: (o, r) => voice.play(start * 1000 + o, r),
            stop: () => voice.stop()
        }, { label: 'say.word' });
        tapClip = clip;
        set({ screen, token });
        const settle = () => {
            if (tapClip !== clip) return;
            tapClip = null;
            if (state.playing) return;
            set({ token: -1 });
            if (state.plan) saidAt = clock.now;
        };
        clip.done.then(settle, settle);
    }

    function logTap(word: string): void {
        const plan = state.plan;
        try {
            log?.({ kind: 'reading', what: 'word-tap', word, ...(plan ? { line: plan.line, level: plan.level } : {}) });
        } catch (err) {
            report('word tap', err);
        }
    }

    const speaker: ReadingSpeaker = {
        say,
        state: () => state,
        subscribe(listener) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        current: () => (shown ? { line: shown.line, values: shown.values } : null),
        relevel(level) {
            if (!shown || !state.plan || state.plan.level === level) return;
            const plan = planCaption(shown.line, level, table, shown.values);
            livePlan = null;   // the voice playing now was timed for the old level's words
            set({ plan, screen: Math.min(Math.max(0, state.screen), plan.screens.length - 1), token: -1 });
        },
        clear,
        tap(screen, token) {
            const plan = state.plan;
            const k = plan?.screens[screen]?.tokens[token];
            if (!plan || !k || state.playing) return null;
            const voice = shown?.voice ?? null;
            if (voice && plan === livePlan && plan.timing === 'voice' && k.start !== null && k.end !== null) {
                playSlice(voice, k.start, k.end, screen, token);
            } else if (source.word) {
                source.word(k.word);
            } else {
                return null;
            }
            saidAt = clock.now;
            logTap(k.word);
            return k.word;
        },
        sayWord(word) {
            const plan = state.plan;
            const key = sameWordKey(word);
            const voice = shown?.voice ?? null;
            if (plan && !state.playing && voice && plan === livePlan && plan.timing === 'voice') {
                for (let s = 0; s < plan.screens.length; s++) {
                    const tokens = plan.screens[s]!.tokens;
                    const i = tokens.findIndex((t) => t.start !== null && sameWordKey(t.word) === key);
                    if (i >= 0) {
                        const k = tokens[i]!;
                        saidAt = clock.now;
                        playSlice(voice, k.start!, k.end!, state.screen, -1);
                        logTap(word);
                        return true;
                    }
                }
            }
            if (!source.word) return false;
            source.word(word);
            if (state.plan && !state.playing) saidAt = clock.now;
            logTap(word);
            return true;
        },
        setLog(next) { log = next; },
        onLine(listener) {
            lineListeners.add(listener);
            return () => { lineListeners.delete(listener); };
        }
    };
    return speaker;
}
