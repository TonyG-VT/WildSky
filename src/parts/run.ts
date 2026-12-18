// Discovers every part folder in src/parts/*/index.ts, reads content/story/run.json, mounts stand-ins
// in test copies (?standins=1), wires the story run into the shell's title actions and events, and
// registers test hooks under window.__game.run.
import rawRun from '../../content/story/run.json';
import { hasPriorSave } from '../core/fresh-player.ts';
import {
    buildSaveKey,
    createStoryRun,
    parseRunManifest,
    type RunManifest,
    type RunPartSpec,
    type StoryRun
} from '../core/story-run.ts';
import type { StoryIsland } from '../game/morning/story.ts';
import { showProblem } from '../ui/problem.ts';
import { confirmRestart, mountEnding } from './ending.ts';
import type { Shell } from '../game/shell.ts';
import type { Sky } from '../world/sky/sky.ts';
import { createPlacesDriver } from './adapter.ts';
import { lessonSession, type Part } from './part.ts';
import { createStandInPart } from './stand-in.ts';

export interface PartModule {
    readonly part?: Part;
}

const DISCOVERED = import.meta.glob<PartModule>('./*/index.ts', { eager: true });

export interface CollectPartsOptions {
    readonly standins: boolean;
    readonly onError: (message: string) => void;
    readonly createStandIn?: (spec: RunPartSpec, orderNumber: number, total: number) => Part;
}

/**
 * Validates discovered src/parts/<folder>/index.ts modules against content/story/run.json:
 * - Refuses a folder whose exported part.id does not match its folder name (does not register it
 *   under the wrong id and does not silently paper over it with a stand-in).
 * - Reports a folder that is not listed in run.json instead of silently setting it up.
 */
export function collectParts(
    manifest: RunManifest,
    discovered: Readonly<Record<string, PartModule>>,
    options: CollectPartsOptions
): { readonly parts: Map<string, Part>; readonly realParts: string[] } {
    const manifestIds = new Set(manifest.parts.map((p) => p.id));
    const parts = new Map<string, Part>();
    const realParts: string[] = [];
    const brokenFolders = new Set<string>();

    for (const [path, mod] of Object.entries(discovered)) {
        const folder = path.replace(/^\.\//, '').replace(/\/index\.ts$/, '');
        const part = mod.part;
        if (!part || typeof part.id !== 'string') {
            options.onError(`story-run: ${path} does not export a Part named "part"`);
            brokenFolders.add(folder);
            continue;
        }
        if (part.id !== folder) {
            options.onError(`story-run: ${path} exports part "${part.id}" (expected "${folder}")`);
            brokenFolders.add(folder);
            continue;
        }
        if (!manifestIds.has(part.id)) {
            options.onError(`story-run: part folder "${folder}" is not listed in content/story/run.json`);
            continue;
        }
        if (parts.has(part.id)) {
            options.onError(`story-run: duplicate part "${part.id}" at ${path}`);
            continue;
        }
        parts.set(part.id, part);
        realParts.push(part.id);
    }

    if (options.standins) {
        const makeStandIn = options.createStandIn ?? createStandInPart;
        const total = manifest.parts.length;
        manifest.parts.forEach((spec, index) => {
            if (!parts.has(spec.id) && !brokenFolders.has(spec.id)) {
                parts.set(spec.id, makeStandIn(spec, index + 1, total));
            }
        });
    }

    return { parts, realParts };
}

export function wireRunEvents(events: Shell['events'], run: StoryRun, save?: Shell['save']): void {
    events.on('quit', async () => {
        if (run.state().current !== null) {
            void run.quit();
        }
        // Queue behind even the very first find. Its section isn't visible
        // until storage succeeds, possibly after the family presses Try again.
        // The lesson does no write when there are no unseated finds to return.
        if (save) await lessonSession(save).roost.quit();
    });
    events.on('new-player', async () => {
        await run.reset();
    });
}

export async function mountStoryRun(shell: Shell, sky: Sky, island: StoryIsland): Promise<StoryRun> {
    const manifest = parseRunManifest(rawRun);
    const { parts, realParts } = collectParts(manifest, DISCOVERED, {
        standins: shell.params.standins,
        onError: shell.onError
    });

    for (const spec of manifest.parts) {
        const part = parts.get(spec.id);
        if (!part) continue;
        await part.setUp(shell, sky, island);
    }

    async function newGame(): Promise<void> {
        if (hasPriorSave(shell.save.current())) {
            if (!await confirmRestart(shell)) return;
            await shell.save.startOver();
            await shell.events.emit('new-player');
        }
        await run.startNew();
        // Pick schedules its immediate ferry handoff behind startNew. Keep
        // Start held until that handoff settles, including a failed save.
        await run.settled();
    }

    const ending = mountEnding(shell, island.explore, newGame);
    // On a failed transition the previous part has already stopped. Try again from
    // the newly saved part, even when there is no title button left to press.
    const driver = createPlacesDriver(shell, parts, () => showProblem('load', () => run.keepPlaying()), island);
    const { part, standins, place, visits } = shell.params;
    const preview = !visits && !standins && !place && (!part || part === 'pick');
    const run = createStoryRun({
        // An explicit inspector jump can resume in this copy only.
        ...(preview && { section:buildSaveKey('run', shell.build) }),
        manifest,
        includeUnready: shell.params.standins,
        save: shell.save,
        driver,
        realParts,
        ...(!shell.params.standins && { ending })
    });

    wireRunEvents(shell.events, run, shell.save);
    run.onChange(({ current, done }) => {
        const saved = shell.save.current();
        // A direct presenter entry may bypass pick on an empty player.
        const look = current && current !== 'pick' && !saved.look ? 'look-1' : saved.look;
        const docked = saved.docked || done.includes('ferry');
        // A reset clears the run while the previous ending is still on screen.
        // Only this player's completed story can set the flag.
        const ended = saved.ended || (!shell.params.standins && current === null && done.at(-1) === ending.after);
        if (saved.look !== look || saved.docked !== docked || saved.ended !== ended) {
            void shell.save.write(s => ({ ...s, look, docked, ended })).catch(() => undefined);
        }
    });

    shell.startActions({
        active: !shell.params.visits && run.playable().length > 0,
        canContinue: () => run.canContinue(),
        newGame,
        keepPlaying: () => run.keepPlaying(),
        async openInitialPart() {
            const id = shell.params.part;
            // The playable part of pick is the pre-run title.
            if (!id || id === 'pick' || !parts.has(id)) return false;
            await run.jump(id);
            return true;
        }
    });

    shell.hook('run', {
        state: () => run.state(),
        jump: (id: string) => run.jump(id),
        finish: () => run.finish(),
        newGame,
        keepPlaying: () => run.keepPlaying(),
        parts: () => manifest.parts
    });

    return run;
}
