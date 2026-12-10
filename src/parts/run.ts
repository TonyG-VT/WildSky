// Discovers every part folder in src/parts/*/index.ts, reads content/story/run.json, mounts stand-ins
// in test copies (?standins=1), wires the story run into the shell's title actions and events, and
// registers test hooks under window.__game.run.
import rawRun from '../../content/story/run.json';
import { createStoryRun, parseRunManifest, RUN_SAVE_SECTION, type StoryRun } from '../core/story-run.ts';
import type { Shell } from '../game/shell.ts';
import type { Sky } from '../world/sky/sky.ts';
import { createPlacesDriver } from './adapter.ts';
import type { Part } from './part.ts';
import { createStandInPart } from './stand-in.ts';

interface PartModule {
    readonly part?: Part;
}

const DISCOVERED = import.meta.glob<PartModule>('./*/index.ts', { eager: true });

export async function mountStoryRun(shell: Shell, sky: Sky): Promise<StoryRun> {
    const manifest = parseRunManifest(rawRun);
    const parts = new Map<string, Part>();
    const realParts: string[] = [];

    for (const [path, mod] of Object.entries(DISCOVERED)) {
        const part = mod.part;
        if (!part || typeof part.id !== 'string') {
            shell.onError(`story-run: ${path} does not export a Part named "part"`);
            continue;
        }
        const folder = path.replace(/^\.\//, '').replace(/\/index\.ts$/, '');
        if (part.id !== folder) {
            shell.onError(`story-run: ${path} exports part "${part.id}" (expected "${folder}")`);
        }
        if (parts.has(part.id)) {
            shell.onError(`story-run: duplicate part "${part.id}" at ${path}`);
            continue;
        }
        parts.set(part.id, part);
        realParts.push(part.id);
    }

    if (shell.params.standins) {
        const total = manifest.parts.length;
        manifest.parts.forEach((spec, index) => {
            if (!parts.has(spec.id)) {
                parts.set(spec.id, createStandInPart(spec, index + 1, total));
            }
        });
    }

    // Set up parts in manifest order, then any extra discovered part not yet listed in run.json.
    const setUpDone = new Set<string>();
    for (const spec of manifest.parts) {
        const part = parts.get(spec.id);
        if (!part) continue;
        await part.setUp(shell, sky);
        setUpDone.add(spec.id);
    }
    for (const [id, part] of parts) {
        if (setUpDone.has(id)) continue;
        await part.setUp(shell, sky);
    }

    const driver = createPlacesDriver(shell, parts);
    const run = createStoryRun({
        manifest,
        includeUnready: shell.params.standins,
        save: shell.save,
        driver,
        realParts
    });

    shell.events.on('quit', () => {
        if (run.state().current !== null) {
            void run.quit({ goTitle: false });
        }
    });
    shell.events.on('new-player', async () => {
        await run.reset();
    });

    shell.startActions({
        active: run.playable().length > 0,
        canContinue: () => run.canContinue(),
        async newGame() {
            const currentSave = shell.save.current();
            const hasPrior =
                shell.save.section(RUN_SAVE_SECTION) !== undefined ||
                currentSave.place !== null ||
                currentSave.look !== null ||
                currentSave.name !== null;
            if (hasPrior) {
                await shell.save.startOver();
                await shell.events.emit('new-player');
            }
            await run.startNew();
        },
        keepPlaying: () => run.keepPlaying(),
        async openInitialPart() {
            const id = shell.params.part;
            if (!id || !parts.has(id)) return false;
            await run.jump(id);
            return true;
        }
    });

    shell.hook('run', {
        state: () => run.state(),
        jump: (id: string) => run.jump(id),
        finish: () => run.finish(),
        newGame: () => run.startNew(),
        keepPlaying: () => run.keepPlaying(),
        parts: () => manifest.parts
    });

    return run;
}
