// Test-copy stand-in for a part with no code yet (only created when ?standins=1 is set).
// Shows a plain screen with the part's script heading from content/story/run.json and a button to go on.
import type { RunPartSpec } from '../core/story-run.ts';
import type { Shell } from '../game/shell.ts';
import { el, setShown } from '../ui/dom.ts';
import type { Part, PartRun } from './part.ts';
import './parts.css';

export function createStandInPart(spec: RunPartSpec, orderNumber: number, total: number): Part {
    const placeId = `part.${spec.id}`;
    let shellRef: Shell | null = null;
    let screen: HTMLElement | null = null;
    let nextButton: HTMLButtonElement | null = null;
    let activeRun: PartRun | null = null;

    function hide(): void {
        activeRun = null;
        if (screen) {
            setShown(screen, false);
            screen.hidden = true;
        }
    }

    return {
        id: spec.id,
        setUp(shell, _sky) {
            shellRef = shell;
            screen = el('section', 'aw-standin');
            screen.dataset['part'] = spec.id;
            setShown(screen, false);
            screen.hidden = true;

            const card = el('div', 'aw-standin-card aw-card');
            card.appendChild(el('p', 'aw-standin-step', `${orderNumber} / ${total}`));
            card.appendChild(el('h2', 'aw-standin-heading', spec.heading));

            nextButton = el('button', 'aw-standin-next', 'Go on');
            nextButton.type = 'button';
            nextButton.dataset['part'] = spec.id;
            nextButton.addEventListener('click', (e) => {
                e.stopPropagation();
                const run = activeRun;
                if (!run) return;
                activeRun = null;
                run.finished();
            });
            card.appendChild(nextButton);
            screen.appendChild(card);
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
                }
            });
        },
        async start(run) {
            if (!shellRef) throw new Error(`stand-in "${spec.id}" started before setUp`);
            await shellRef.places.go(placeId);
            activeRun = run;
            if (screen) {
                screen.dataset['resumed'] = String(run.resumed);
                screen.hidden = false;
                setShown(screen, true);
            }
            nextButton?.focus({ preventScroll: true });
        },
        async stop() {
            hide();
        }
    };
}
