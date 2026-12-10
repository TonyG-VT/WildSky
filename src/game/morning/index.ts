import type { Sky } from '../../world/sky/sky.ts';
import type { Shell } from '../shell.ts';
import type { morningScene, MorningEntry } from './scene.ts';
import type { Ledger } from './adapter.ts';
import words from './lines.json';
import './scene.css';

export function registerMornings(shell: Shell, sky: Sky) {
    const chooser = document.createElement('nav');
    chooser.className = 'aw-visits';
    chooser.hidden = true;
    document.body.append(chooser);
    let scene: Awaited<ReturnType<typeof morningScene>> | null = null;
    let fromMill: MorningEntry | undefined;
    for (const id of ['mill-morning', 'bea-weights'] as const) {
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
                scene = await (await import('./scene.ts')).morningScene(shell, id, sky, entry);
            },
            leave(to) {
                if (id === 'mill-morning' && to === 'bea-weights') fromMill = scene?.standing();
                scene?.close();
                scene = null;
            },
        });
    }
    shell.places.onChange((id) => {
        chooser.hidden = id !== 'shell-view';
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
