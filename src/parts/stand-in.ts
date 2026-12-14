// Manual story cards share the shell's card and button styles. Test-only parts without a
// folder keep their numbered placeholder. A summary can also hold the live walk under it.
import type { RunPartSpec } from '../core/story-run.ts';
import type { Shell } from '../game/shell.ts';
import { el, setShown } from '../ui/dom.ts';
import type { Part, PartRun } from './part.ts';
import { sayFirstGroup, type SayFirstGroup } from '../ui/say-first.ts';
import { matchingTake } from '../ui/story-voices.ts';
import './parts.css';

export function createStandInPart(spec: RunPartSpec, order: number, total: number): Part {
    return manualCard(spec, { step: `${order} / ${total}` });
}

export function manualCard(spec: RunPartSpec, content: { step: string } | { summary: string; overWalk?: boolean }): Part {
    const placeId = `part.${spec.id}`;
    const overWalk = 'overWalk' in content && content.overWalk;
    let shell: Shell;
    let screen: HTMLElement;
    let button: HTMLButtonElement;
    let reader: SayFirstGroup;
    let active: PartRun | null = null;

    function hide(): void {
        if (active && overWalk) shell.clock.resume(placeId);
        reader.disarm();
        active = null;
        setShown(screen, false);
        screen.hidden = true;
    }

    return {
        id: spec.id,
        setUp(host) {
            shell = host;
            reader = sayFirstGroup({ reading: () => shell.settings.current().readAloud, tap: () => shell.sound.tap() });
            screen = el('section', 'aw-standin');
            screen.dataset.part = spec.id;
            screen.setAttribute('aria-labelledby', placeId);
            hide();

            const card = el('div', 'aw-standin-card aw-card');
            if ('step' in content) card.append(el('p', 'aw-standin-step', content.step));
            const heading = el('h2', 'aw-standin-heading', spec.heading);
            heading.id = placeId;
            card.append(heading);
            if ('summary' in content) card.append(el('p', 'aw-standin-summary', content.summary));

            button = el('button', 'aw-standin-next', 'Continue');
            button.type = 'button';
            button.dataset.part = spec.id;
            reader.add(button, {
                say() {
                    const text = button.textContent!;
                    const take = matchingTake({ id: 'ui.continue-card.01', speaker: 'voice', text });
                    if (take) shell.sound.sayWord(take, text);
                },
                async act() {
                    const run = active;
                    if (!run || button.disabled) return;
                    button.disabled = true;
                    if (await run.finished() === false && active === run) button.disabled = false;
                }
            });
            card.append(button);
            screen.append(card);
            document.body.append(screen);
            if (!overWalk) shell.places.add({ id: placeId, leave: hide });
        },
        async start(run) {
            if (overWalk) shell.clock.pause(placeId);
            else await shell.places.go(placeId);
            active = run;
            screen.dataset.resumed = String(run.resumed);
            screen.hidden = false;
            setShown(screen, true);
            button.disabled = false;
            button.focus({ preventScroll: true });
        },
        async stop() { hide(); }
    };
}
