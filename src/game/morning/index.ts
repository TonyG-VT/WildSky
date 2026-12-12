import type { makeShellView } from '../../stage/shell-view.ts';
import type { Sky } from '../../world/sky/sky.ts';
import { HAVEN_MIX, havenMusic } from '../../audio/haven-music.ts';
import { START_PLACE } from '../../core/places.ts';
import type { Shell } from '../shell.ts';
import type { morningScene, MorningEntry } from './scene.ts';
import type { Ledger } from './adapter.ts';
import words from './lines.json';
import './scene.css';

export function registerMornings(shell: Shell, sky: Sky, view: ReturnType<typeof makeShellView>) {
    // Dusk is the sky's blue hour. The older 0–1 docking control only covers dawn to midday.
    const music = havenMusic(shell.clock, shell.sound, () => sky.time().name === 'dusk');
    if (HAVEN_MIX.titleAndMenus) shell.stage.frames.onFrame(music.pausedFrame);
    const chooser = document.createElement('nav');
    chooser.className = 'aw-visits';
    chooser.hidden = true;
    document.body.append(chooser);
    let scene: Awaited<ReturnType<typeof morningScene>> | null = null;
    let fromMill: MorningEntry | undefined;
    const visits = ['mill-morning', 'bea-weights'] as const;
    for (const id of visits) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = words.visits[id];
        button.onclick = () => {
            void shell.places.go(id).catch((e) => shell.onError(String(e)));
        };
        chooser.append(button);
        shell.places.add({
            id,
            async enter(from) {
                chooser.hidden = true;
                const entry = id === 'bea-weights' && from === 'mill-morning' ? fromMill : undefined;
                fromMill = undefined;
                const { morningScene } = await import('./scene.ts');
                const haven = await view.takeTown();
                try {
                    scene = await morningScene(shell, id, sky, haven, entry);
                } catch (error) {
                    haven.root.destroy();
                    sky.hide();
                    throw error;
                }
            },
            leave(to) {
                if (id === 'mill-morning' && to === 'bea-weights') fromMill = scene?.standing();
                scene?.close();
                scene = null;
            },
        });
    }
    shell.places.onChange((id) => {
        const choosing = id === 'shell-view';
        chooser.hidden = !choosing;
        if (visits.some((visit) => visit === id)) music.place('visit');
        else music.place(id === START_PLACE || choosing ? 'menu' : 'other');
    });
    shell.grownUpFacts(() => {
        const record = shell.save.section('morning-evidence') as unknown as Ledger | undefined;
        if (!record) return [];
        return Object.values(record.skills).flatMap((skill) =>
            skill.rows.map(
                (row) =>
                    row.context.replaceAll('-', ' ') +
                    ' — ' +
                    (row.firstResult.correct ? 'Fit on the first try.' : 'Made a repair after a try.') +
                    (row.highest === 'world' ? ' Worked alone.' : ' Asked Tassel for help.'),
            ),
        );
    });
    shell.hook('morning', {
        read: () => scene?.read() ?? null,
        frames: (after?: number) => scene?.frames(after) ?? [],
        testGearlings: (count: 1 | 10) => scene?.testGearlings(count),
        place: (position: [number, number, number], facing: number) => scene?.place(position, facing),
    });
}
