import { summaryCard } from '../card.ts';
import type { Part } from '../part.ts';
import type { Shell } from '../../game/shell.ts';
import type { Sky } from '../../world/sky/sky.ts';
import { setNextPlace } from '../../core/next-place.ts';
import { el } from '../../ui/dom.ts';
import type { openRide } from './scene.ts';

const card = summaryCard('ferry',
    'A gust blows a tangle of glowing thread into you. It wakes up and says hello! Captain Gale names it Tassel just as the ferry reaches Highwind Haven.');
let shell: Shell;
let sky: Sky;
let scene: Awaited<ReturnType<typeof openRide>> | undefined;

function close() {
    scene?.destroy();
    scene = undefined;
}

export const part: Part = {
    id: 'ferry',
    ownsNextPlace: true,
    setUp(host, air) {
        shell = host;
        sky = air;
        if (shell.params.standins) return card.setUp(host, air);
        shell.places.add({ id: 'part.ferry', leave: close });
        shell.hook('ferry', { read: () => scene?.read() ?? null });
    },
    async start(run) {
        if (shell.params.standins) return card.start(run);
        setNextPlace(null);
        const loading = el('div', 'aw-island-loading', 'Getting the ferry ready');
        loading.setAttribute('role', 'status');
        document.body.append(loading);
        try {
            await shell.places.go('part.ferry');
            const { openRide } = await import('./scene.ts');
            scene = await openRide(shell, sky, run);
        } finally {
            loading.remove();
        }
    },
    async stop() {
        if (shell.params.standins) return card.stop();
        close();
    }
};
