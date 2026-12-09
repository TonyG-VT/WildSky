import type { Sky } from '../../world/sky/sky.ts';
import type { Shell } from '../shell.ts';
import type { morningScene } from './scene.ts';
import type { Ledger } from './adapter.ts';
import words from './lines.json';
import './scene.css';

export function registerMornings(shell: Shell, sky: Sky) {
    const chooser = document.createElement('nav');
    chooser.className = 'aw-visits';
    chooser.hidden = true;
    document.body.append(chooser);
    let scene: Awaited<ReturnType<typeof morningScene>> | null = null;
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
            async enter() {
                chooser.hidden = true;
                scene = await (await import('./scene.ts')).morningScene(shell, id, sky);
            },
            leave() {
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
    shell.hook('morning', { read: () => scene?.read() ?? null });
}
