// The two time-passage screen cards ("The next day", "A week later"): words come straight from
// content/story/run.json so a script edit changes one file. Plays the caption on the game clock
// (using the shell's voice recording if one exists for the line), holds briefly, then finishes.
import rawRun from '../../content/story/run.json';
import { isClockCancelled } from '../../library/rh-game-clock/index.ts';
import { parseRunManifest } from '../core/story-run.ts';
import type { Shell } from '../game/shell.ts';
import { el, setShown } from '../ui/dom.ts';
import type { Part, PartRun } from './part.ts';
import { manualCard } from './stand-in.ts';
import './parts.css';

const manifest = parseRunManifest(rawRun);

export function storyPart(id: string) {
    const spec = manifest.parts.find((p) => p.id === id);
    if (!spec) throw new Error(`No part "${id}" in content/story/run.json`);
    return spec;
}

export function summaryCard(id: string, summary: string, overWalk = false): Part {
    return manualCard(storyPart(id), { summary, overWalk });
}

/** Game ms the card stays visible after the plain voice / caption finishes reading it. */
const CARD_HOLD_MS = 600;
/** Game ms the card waits before trying to finish again after a failed story save. */
export const CARD_RETRY_MS = 2000;

export async function runCardPlayback(
    id: string,
    lineId: string,
    shell: Pick<Shell, 'captions' | 'clock' | 'onError'>,
    run: PartRun,
    signal: AbortSignal,
    holdMs: number = CARD_HOLD_MS,
    retryMs: number = CARD_RETRY_MS
): Promise<void> {
    try {
        await shell.captions.say(lineId, undefined, signal);
        if (signal.aborted) return;
        await shell.clock.wait(holdMs, { signal, label: `card.hold.${id}` });
        if (signal.aborted) return;
    } catch (err) {
        if (signal.aborted || isClockCancelled(err)) return;
        shell.onError(`card ${id}: ${err instanceof Error ? err.message : String(err)}`);
    }
    while (!signal.aborted) {
        const advanced = await run.finished();
        if (advanced !== false || signal.aborted) return;
        try {
            await shell.clock.wait(retryMs, { signal, label: `card.retry.${id}` });
        } catch (err) {
            if (signal.aborted || isClockCancelled(err)) return;
            throw err;
        }
    }
}

export function createCardPart(id: string): Part {
    const spec = storyPart(id);
    if (!spec.card) throw new Error(`card part "${id}" has no card entry in content/story/run.json`);
    const card = spec.card;
    const placeId = `part.${id}`;

    let shellRef: Shell | null = null;
    let screen: HTMLElement | null = null;
    let activeAbort: AbortController | null = null;

    function hide(): void {
        if (activeAbort) {
            activeAbort.abort();
            activeAbort = null;
        }
        if (screen) {
            setShown(screen, false);
            screen.hidden = true;
        }
    }

    async function playCard(shell: Shell, run: PartRun, controller: AbortController): Promise<void> {
        try {
            await runCardPlayback(id, card.lineId, shell, run, controller.signal);
        } finally {
            if (activeAbort === controller) activeAbort = null;
        }
    }

    return {
        id,
        setUp(shell, _sky) {
            shellRef = shell;
            const issues = shell.captions.add({
                lines: [{
                    id: card.lineId,
                    speaker: 'voice',
                    intent: 'story',
                    everyLevel: { text: card.text }
                }]
            }, `part:${id}`);
            for (const issue of issues) shell.onError(issue);

            screen = el('section', 'aw-story-card');
            screen.dataset['part'] = id;
            setShown(screen, false);
            screen.hidden = true;
            screen.appendChild(el('h2', 'aw-story-card-text', card.text));
            document.body.appendChild(screen);

            shell.places.add({
                id: placeId,
                enter() {
                    if (!screen) return;
                    screen.hidden = false;
                    setShown(screen, true);
                },
                leave() {
                    hide();
                    shell.captions.speaker.clear();
                }
            });
        },
        async start(run) {
            if (!shellRef) throw new Error(`card part "${id}" started before setUp`);
            const shell = shellRef;
            if (activeAbort) {
                activeAbort.abort();
                activeAbort = null;
            }
            await shell.places.go(placeId);
            if (screen) {
                screen.dataset['resumed'] = String(run.resumed);
                screen.hidden = false;
                setShown(screen, true);
            }
            const controller = new AbortController();
            activeAbort = controller;
            void playCard(shell, run, controller);
        },
        async stop() {
            hide();
            shellRef?.captions.speaker.clear();
        }
    };
}
