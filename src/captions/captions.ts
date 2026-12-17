// The captions: the reading speaker (./speaker.ts, the game's copy of rh-captions@1.0.0's, which drops a line
// whose recording arrives after a newer line was asked for) says each line on the game clock in its recorded
// voice and the card (./card.ts, the game's own copy) lights each word as it is said
// (the direction, section 7: "captions light each word as it's said"). Aetherwild's captions have one level
// (the design, part 14), so every line is said at LINE_LEVEL. Lines come from the game's parts as lines
// files in Riverheart's format (rh-reading-lines@1.0.0); each file is checked as it is added, and a line
// that fails the check isn't added.
//
// The menu's settings reach the card: Captions off hides it, Bigger captions makes its words bigger.
import type { GameClock } from '../../library/rh-game-clock/index.ts';
import { createLineLibrary, planCaption, type LineLibrary } from '../../library/rh-captions/index.ts';
import { createReadingSpeaker, type ReadingSpeaker, type SaidLine } from './speaker.ts';
import type { VoiceSource } from '../../library/rh-captions/voice.ts';
import { validateLinesFile } from '../../library/rh-reading-lines/validate.ts';
import type { LinesFile } from '../../library/rh-reading-lines/types.ts';
import type { Settings, SettingsHandle } from '../core/settings.ts';
import { LINE_LEVEL } from '../audio/sound.ts';
import { mountCaptionCard, previewCard, type CaptionCard } from './card.ts';
import { applyCardTheme } from './palette.ts';

export interface CaptionsState {
    readonly on: boolean;
    readonly big: boolean;
    /** The card is showing a line now. */
    readonly showing: boolean;
    readonly line: string | null;
    readonly speaker: string | null;
    /** The words on the card now, and the one lit (-1: none). */
    readonly words: readonly string[];
    readonly lit: number;
    readonly playing: boolean;
}

export interface Captions {
    readonly speaker: ReadingSpeaker;
    readonly card: CaptionCard;
    /** Detached first screen of a fixed line, with the current font and registered names. */
    preview(id: string): HTMLElement | null;
    /** Adds a lines file (Riverheart's format). Returns its problems; lines with problems aren't added. */
    add(file: unknown, name?: string): string[];
    /** Says a line by id, with the numbers that fill its slots. Resolves when it has been said on the game clock. */
    say(id: string, values?: Readonly<Record<string, number>>, signal?: AbortSignal): Promise<void>;
    /** The speakers' names on the card, by speaker id. */
    setNames(names: Readonly<Record<string, string>>): void;
    /** Calls back as each line starts (who says it and for how long: a mouth can move with it). */
    onLine(listener: (said: SaidLine) => void): () => void;
    state(): CaptionsState;
    /** Lines said that no file has, each once. */
    missing(): readonly string[];
}

export interface CaptionsOptions {
    readonly clock: GameClock;
    readonly voice: VoiceSource;
    readonly settings: SettingsHandle;
    readonly root?: HTMLElement;
    readonly onError?: (message: string) => void;
}

export function mountCaptions(options: CaptionsOptions): Captions {
    const files: LinesFile[] = [];
    let inner = createLineLibrary(files);
    // the speaker reads the library at each line, so files added later are found
    const library: LineLibrary = {
        get table() { return inner.table; },
        get: (id) => inner.get(id),
        has: (id) => inner.has(id),
        ids: () => inner.ids()
    };
    const missing: string[] = [];
    const speaker = createReadingSpeaker({
        clock: options.clock,
        library,
        voice: options.voice,
        onMissing: (id) => { missing.push(id); options.onError?.(`captions: no line called ${id}`); },
        ...(options.onError ? { onError: options.onError } : {})
    });
    let names: Readonly<Record<string, string>> = {};
    let card = mountCaptionCard(speaker, options.root ?? document.body, { names });
    applyCardTheme(card.element);

    function apply(s: Settings): void {
        card.setHidden(!s.captions);
        card.setBig(s.bigCaptions);
        card.element.dataset['captions'] = s.captions ? 'on' : 'off';
    }
    apply(options.settings.current());
    options.settings.onChange(apply);

    return {
        speaker,
        get card() { return card; },
        preview(id) {
            if (!options.settings.current().captions) return null;
            const line = library.get(id);
            if (!line) return null;
            return previewCard(card.element, planCaption(line, LINE_LEVEL, library.table, {}), names);
        },
        add(file, name = 'lines') {
            const checked = validateLinesFile(file);
            const problems = [
                ...checked.fileIssues.map((i) => `${name}: ${i.path}: ${i.message}`),
                ...[...checked.lineIssues.entries()].flatMap(([n, issues]) => issues.map((i) => `${name}: line ${n + 1}: ${i.path}: ${i.message}`))
            ];
            if (checked.fileIssues.length === 0) {
                files.push({ lines: checked.lines });
                inner = createLineLibrary(files);
            }
            return problems;
        },
        say(id, values, signal) {
            return speaker.say(id, { level: LINE_LEVEL, ...(values ? { values } : {}), ...(signal ? { signal } : {}) });
        },
        setNames(next) {
            names = next;
            const big = card.element.dataset['big'] === 'true';
            card.destroy();
            card = mountCaptionCard(speaker, options.root ?? document.body, { names });
            applyCardTheme(card.element);
            apply(options.settings.current());
            card.setBig(big || options.settings.current().bigCaptions);
        },
        onLine: (listener) => speaker.onLine(listener),
        state() {
            const s = speaker.state();
            const shown = card.element.dataset['shown'] === 'true';
            const words = [...card.element.querySelectorAll<HTMLElement>('.aw-w')].filter((w) => !w.hidden).map((w) => w.textContent ?? '');
            const lit = [...card.element.querySelectorAll<HTMLElement>('.aw-w')].findIndex((w) => w.classList.contains('lit'));
            const settings = options.settings.current();
            return {
                on: settings.captions, big: settings.bigCaptions, showing: shown,
                line: s.plan?.line ?? null, speaker: s.plan?.speaker ?? null, words, lit, playing: s.playing
            };
        },
        missing: () => [...missing]
    };
}
