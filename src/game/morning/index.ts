import type { makeShellView } from '../../stage/shell-view.ts';
import type { Sky } from '../../world/sky/sky.ts';
import { HAVEN_MIX, havenMusic } from '../../audio/haven-music.ts';
import { musicArea } from '../../audio/music-places.ts';
import { sayFirstGroup } from '../../ui/say-first.ts';
import type { Shell } from '../shell.ts';
import type { morningScene } from './scene.ts';
import type { MorningEntry, StoryIsland, StoryMode } from './story.ts';
import { el } from '../../ui/dom.ts';
import type { Ledger, VisitId } from './adapter.ts';
import { holdPicture } from '../../stage/first-look.ts';
import { pipelinesAside } from '../../stage/pipelines.ts';
import words from './lines.json';
import './scene.css';

const ISLAND = 'part.island';

export function registerMornings(shell: Shell, sky: Sky, view: ReturnType<typeof makeShellView>): StoryIsland {
    // Dusk is the sky's blue hour. The older 0–1 docking control only covers dawn to midday.
    const music = havenMusic(shell.clock, shell.sound, () => sky.time().name === 'dusk');
    if (HAVEN_MIX.titleAndMenus) shell.stage.frames.onFrame(music.pausedFrame);
    const chooser = document.createElement('nav');
    chooser.className = 'aw-visits';
    chooser.hidden = true;
    document.body.append(chooser);
    let scene: Awaited<ReturnType<typeof morningScene>> | null = null;
    let fromMill: MorningEntry | undefined;
    let walkEntry: MorningEntry | undefined;
    let millEntry: MorningEntry | undefined;

    async function open(id: VisitId, entry?: MorningEntry, mode?: StoryMode) {
        const cover = mode ? el('div', 'aw-island-loading', 'Getting Highwind Haven ready…') : null;
        if (cover) {
            cover.setAttribute('role', 'status');
            document.body.append(cover);
        }
        try {
            const { morningScene } = await import('./scene.ts');
            const haven = await view.takeTown();
            // The town moves on while the visit's files come. Then its last picture lies over the visit (its words and its
            // round map too, not the captions and the menu) until everything the visit shows can be drawn. The words and the
            // map are painted only then, too (scene.css): the browser's own painting would wait in line behind the
            // pipelines, and everything on the screen with it.
            let letGo: (() => Promise<void>) | undefined;
            const opening = { over: false, hold: async () => {
                letGo = await holdPicture(shell.stage, 25);
                document.body.classList.add('visit-opening');
            } };
            try {
                await pipelinesAside(shell.stage, async () => {
                    scene = await morningScene(shell, id, sky, haven, entry, mode, opening);
                    await shell.stage.frames.waitFrames(2);
                    // (By a link the town's own last pipelines are still being built here: this waits for those as well.)
                }, { smooth: true, covers: true });
            } catch (error) {
                haven.root.destroy();
                sky.hide();
                throw error;
            } finally {
                document.body.classList.remove('visit-opening');
                await letGo?.();
                opening.over = true;
            }
        } finally {
            cover?.remove();
        }
    }

    function close() {
        scene?.close();
        scene = null;
    }
    shell.places.add({
        id: ISLAND,
        enter: () => open('mill-morning', walkEntry, walkEntry ? 'walk' : 'explore'),
        leave: close
    });
    const visits = ['mill-morning', 'bea-weights'] as const;
    // The visit buttons follow the menu's rule (the sound plan's BUILD-LIST 1.6): reading aloud off, a tap makes the
    // screen tap and goes; on, the first tap says the place in the plain voice and a second goes.
    const visitLines = { 'mill-morning': 'ui.visit.mill.01', 'bea-weights': 'ui.visit.bea.01' } as const;
    const group = sayFirstGroup({ reading: () => shell.settings.current().readAloud, tap: () => shell.sound.tap() });
    for (const id of visits) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = words.visits[id];
        group.add(button, {
            say: () => shell.sound.sayWord(visitLines[id], words.visits[id]),
            act: () => { void shell.places.go(id).catch((e) => shell.onError(String(e))); }
        });
        chooser.append(button);
        shell.places.add({
            id,
            async enter(from) {
                chooser.hidden = true;
                const entry = id === 'mill-morning' ? millEntry : from === 'mill-morning' ? fromMill : undefined;
                fromMill = undefined;
                await open(id, entry, id === 'mill-morning' && millEntry ? 'mill' : undefined);
            },
            leave(to) {
                if (id === 'mill-morning' && to === 'bea-weights') fromMill = scene?.standing();
                close();
            },
        });
    }
    shell.places.onChange((id) => {
        const choosing = id === 'shell-view';
        chooser.hidden = !choosing;
        if (!choosing) group.disarm();
        music.place(musicArea(id));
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
        music: () => music.state(),
        place: (position: [number, number, number], facing: number) => scene?.place(position, facing),
        act: (id: string) => scene?.act(id) ?? false,
        ground: (px?: number, pz?: number) => scene?.ground(px, pz) ?? null,
    });
    return {
        async walk(entry) {
            walkEntry = entry;
            if (shell.places.current() === ISLAND && scene) scene.place(entry.position, entry.facing);
            else await shell.places.go(ISLAND);
        },
        hint(text) { scene?.hint(text); },
        async mill(entry) {
            millEntry = entry;
            try { await shell.places.go('mill-morning'); }
            finally { millEntry = undefined; }
        },
        async explore() {
            walkEntry = undefined;
            await shell.places.go(ISLAND);
        }
    };
}
