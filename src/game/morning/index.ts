import type { makeShellView } from '../../stage/shell-view.ts';
import type { Sky } from '../../world/sky/sky.ts';
import { HAVEN_MIX, havenMusic } from '../../audio/haven-music.ts';
import { musicArea } from '../../audio/music-places.ts';
import { sayFirstGroup } from '../../ui/say-first.ts';
import type { Shell } from '../shell.ts';
import type { morningScene } from './scene.ts';
import { CREW, type FollowerId, type Machine, type MorningEntry, type StoryIsland, type StoryMode } from './story.ts';
import { el } from '../../ui/dom.ts';
import type { Ledger, VisitId } from './adapter.ts';
import { holdPicture, workDone } from '../../stage/first-look.ts';
import { fitPreview } from '../../captions/card.ts';
import { LINE_IDS } from '../../parts/way-in/lines.ts';
import { pipelinesAside } from '../../stage/pipelines.ts';
import words from './lines.json';
import './scene.css';

const ISLAND = 'part.island';
const CARDS = new Set(['part.way-in', 'part.town', 'part.roost', 'part.bakery-1', 'part.mill-1']);

// Allow the browser a paint between changes. The device fence drains the scene's
// submissions only. It cannot promise that the browser has finished page paint.
async function paintStep({ frames, device }: Shell['stage']): Promise<void> {
    await frames.waitFrames(2);
    await workDone(device);
}

async function warmDeparture(shell: Shell): Promise<void> {
    const card = shell.captions.preview(LINE_IDS.departure);
    if (!card) return;
    const paint = () => paintStep(shell.stage);
    const rim = card.querySelector<HTMLElement>('.aw-caption-rim')!;
    rim.style.background = 'none';
    rim.style.boxShadow = 'none';
    // Keep the moving state available even on a slow first paint.
    card.style.willChange = 'transform, opacity';
    document.body.append(card);
    try {
        fitPreview(card);
        const words = card.querySelectorAll<HTMLElement>('.aw-w:not([hidden])');
        await shell.stage.frames.nextFrame();
        card.dataset.shown = 'true';
        await paint();
        rim.style.removeProperty('background');
        await paint();
        rim.style.boxShadow = '0 10px 28px rgba(28, 20, 12, 0.34)';
        await paint();
        rim.style.removeProperty('box-shadow');
        await paint();
        for (let i = 0; i < Math.min(3, words.length); i++) {
            if (i === 1) {
                // The first word arrives during the slide. The next one lights on
                // the settled card. Let the layer go before painting that change.
                for (const animation of card.getAnimations()) animation.finish();
                card.style.removeProperty('will-change');
                await paint();
            }
            words[i - 1]?.classList.remove('lit');
            words[i]!.classList.add('lit');
            const fades = rim.getAnimations({ subtree: true });
            for (const fade of fades) fade.pause();
            // A slow first draw can otherwise skip the entire 90 ms glow.
            for (const fraction of [0.15, 0.5, 0.85]) {
                for (const fade of fades) {
                    if (fade.effect) fade.currentTime = Number(fade.effect.getComputedTiming().endTime) * fraction;
                }
                await shell.stage.frames.nextFrame();
            }
            for (const fade of fades) fade.finish();
            await paint();
        }
    } finally {
        card.remove();
    }
}

async function warmArrival(shell: Shell): Promise<void> {
    const map = document.querySelector<HTMLImageElement>('img.aw-small-map-picture');
    const layers = ['dock-sky', 'dock-clip', 'dock-picture', 'dock-arrow', 'dock-ring', 'dock-shadow', 'dock-edge', 'dock-inset'];
    const classes = document.body.classList;
    try {
        if (map) {
            await map.decode().catch(() => {});
            for (const layer of layers) {
                classes.add(layer);
                await paintStep(shell.stage);
            }
        }
        await warmDeparture(shell);
    } finally {
        classes.remove(...layers);
    }
}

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
    let resumeAt: MorningEntry | undefined;
    let millEntry: MorningEntry | undefined;
    let part: string | null = null;
    let jump = false, generation = 0;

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
                if (cover && mode === 'walk' && part === 'way-in') await warmArrival(shell);
                generation++;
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
        async enter() {
            if (scene?.stage && walkEntry) scene.hold(false);
            else await open('mill-morning', walkEntry, walkEntry ? 'walk' : 'explore');
        },
        leave(to) {
            // A temporary story card may cover the walk while its lane is being built.
            // Leave the scene loaded, with all movement suspended under the card.
            if (scene?.stage && (CARDS.has(to) || (to === 'mill-morning' && millEntry))) scene.hold(true);
            else close();
        }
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
                if (id === 'mill-morning' && millEntry && scene?.stage) {
                    // In a fully staged run the child walks here. The old bakery card
                    // still needs the scaffold spawn until its walk is joined.
                    scene.enterMill(from === ISLAND && !jump ? undefined : millEntry);
                } else {
                    close();
                    await open(id, entry, id === 'mill-morning' && millEntry ? 'mill' : undefined);
                }
            },
            leave(to) {
                if (id === 'mill-morning' && to === 'bea-weights') fromMill = scene?.standing();
                close();
            },
        });
    }
    shell.places.onChange((id) => {
        if (scene?.stage && id !== ISLAND && id !== 'mill-morning' && !CARDS.has(id)) close();
        if (id === 'start') part = null;
        const choosing = id === 'shell-view';
        chooser.hidden = !choosing;
        if (!choosing) group.disarm();
        music.place(musicArea(part && (id === ISLAND || id === 'mill-morning') ? 'part.' + part : id));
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
        read: () => scene ? { ...scene.read(), part, generation } : null,
        frames: (after?: number) => scene?.frames(after) ?? [],
        testGearlings(count: number) {
            if (!Number.isInteger(count) || count < 0 || count > CREW.length) throw new Error('Invalid crew size');
            if (scene?.stage) return scene.stage.setFollowers(CREW.slice(0, count));
            if (count === 1 || count === 10) return scene?.testGearlings(count);
        },
        setFollowers: (ids: FollowerId[]) => scene?.stage?.setFollowers(ids),
        music: () => music.state(),
        place: (position: [number, number, number], facing: number) => scene?.place(position, facing),
        act: (id: string) => scene?.act(id) ?? false,
        ground: (px?: number, pz?: number) => scene?.ground(px, pz) ?? null,
    });
    return {
        setPart(id, direct, footing) {
            part = id;
            jump = direct;
            resumeAt = footing;
            // No physical travel for presenter jumps. A fresh opening discards any
            // suspended task, input providers and pending asynchronous model arrivals.
            if (direct && scene?.stage) close();
            if (!direct && scene?.stage) music.place(musicArea('part.' + id));
        },
        stage: () => scene?.stage ?? null,
        async walk(entry) {
            walkEntry = resumeAt ?? entry;
            resumeAt = undefined;
            const continuing = scene?.stage && !jump;
            if (shell.places.current() !== ISLAND) await shell.places.go(ISLAND);
            else if (!scene) await open('mill-morning', walkEntry, 'walk');
            if (continuing && scene) {
                const here = scene.standing();
                // A temporary bakery card has no uphill walk. The real mill
                // calls walk at the apron only when the boy has not reached it.
                if (part === 'mill-1') scene.place(entry.position, entry.facing);
                else if (here.facing !== entry.facing) scene.place(here.position, entry.facing);
            }
            if (part === 'bakery-1' && scene?.stage) {
                const loan = shell.save.section('roostStory') as { whistle?: boolean; workers?: string[] } | undefined;
                if (loan?.whistle && Array.isArray(loan.workers)) {
                    const workers = loan.workers.filter((id): id is Machine => CREW.some(machine => machine === id));
                    await scene.stage.setFollowers(workers, undefined, 'mill-road');
                }
            }
        },
        hint(text) { scene?.hint(text); },
        async mill(entry) {
            millEntry = entry;
            try {
                if (shell.places.current() === 'mill-morning' && !scene) await open('mill-morning', entry, 'mill');
                else await shell.places.go('mill-morning');
                // Today's card-only road has no departure event of its own.
                if (scene?.stage && !scene.stage.followers().length) {
                    await scene.stage.setFollowers(['crawler', 'tractor', 'lift', 'grabber']);
                }
            } finally { millEntry = undefined; }
        },
        async explore() {
            walkEntry = undefined;
            await shell.places.go(ISLAND);
        }
    };
}
