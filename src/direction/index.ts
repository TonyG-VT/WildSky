import type { Shell } from '../game/shell.ts';
import type { Sky } from '../world/sky/sky.ts';
import { ferryWalk } from '../parts/ferry/walk.ts';
import { el } from '../ui/dom.ts';
import { ferrySound } from './audio.ts';
import { controls } from './controls.ts';
import { stageDeck } from './deck.ts';
import { catalog, greeting, hornBindings, hornVisit } from './greeting.ts';
import { runner, type Checkpoint, type Runner } from './runner.ts';

export function mountDirection(shell: Shell, sky: Sky) {
    const horn = location.hash === '#horn';
    const scene = horn ? hornVisit() : greeting();
    const { clock, sound } = shell;
    const key = ['direction', scene.part, scene.visit, scene.variant].join('/');
    const dispose: (() => void)[] = [];
    function leave() {
        for (const close of dispose.splice(0).reverse()) close();
        shell.hook('direction', undefined);
    }
    shell.places.add({
        id: 'direction.ferry',
        leave,
        async enter() {
            const root = el('div', 'ferry-ui direction-ferry');
            document.body.append(root);
            dispose.push(() => root.remove());
            const walk = await ferryWalk(shell, root);
            dispose.push(walk.destroy);
            const deck = await stageDeck(shell, sky, walk, scene);
            dispose.push(deck.destroy);
            let run: Runner;
            const audio = await ferrySound(shell, scene, (event, type) => run.signal(event, type));
            dispose.push(audio.destroy);
            let draw = 0, requested = false;
            let saved: Checkpoint | null = null;
            const reload = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
            if (reload?.type === 'reload') {
                try { saved = JSON.parse(sessionStorage.getItem(key) ?? 'null'); }
                catch { /* A fresh scene is safe if session storage is disabled or unreadable. */ }
            }
            run = runner(scene, horn ? hornBindings : catalog.ferry.greeting, clock, {
                ready: deck.ready,
                help: deck.help,
                camera: deck.camera,
                animation: deck.animation,
                sound: audio.play,
                caption: (action, entry) => ui.caption(action, entry),
                input: (action, entry) => ui.input(action, entry)
            }, {
                draw: () => draw,
                position: audio.position,
                audible: () => !sound.off(),
                epoch: saved && Number.isSafeInteger(saved.epoch) ? saved.epoch + 1 : 1,
                save(value) {
                    try { sessionStorage.setItem(key, JSON.stringify(value)); }
                    catch { /* Play can continue without a reload checkpoint. */ }
                }
            });
            dispose.push(run.destroy);
            const ui = controls(shell, scene, root, run, () => {
                if (clock.paused || requested) return;
                requested = true;
                sound.wake();
                walk.reset();
            }, !!saved);
            dispose.push(ui.destroy);
            dispose.push(shell.stage.frames.onFrame(() => { draw++; }));
            dispose.push(clock.on('tick', ({ dt }) => {
                if (!requested || clock.paused) return;
                if (!run.event && (shell.params.bot || sound.running() || !shell.settings.current().sound)) run.start(saved);
                if (!run.event) return;
                const near = deck.draw(dt / 1000, audio.position(), run);
                ui.update(audio.position(), near);
            }));
            shell.hook('direction', {
                events: run.events, subscribe: run.subscribe, checkpoint: run.checkpoint,
                state: () => ({ event: run.event, beat: run.beat, held: run.held, choice: run.choice, position: audio.position(), ms: clock.now })
            });
        }
    });
}
