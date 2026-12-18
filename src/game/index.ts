// The shell keeps its own place id so Start, saved games and the visit buttons stay on the same route.
import { buildSaveKey } from '../core/story-run.ts';
import { STAND_IN_WORDS } from '../core/words.ts';
import { registerMornings } from './morning/index.ts';
import { mountStoryRun } from '../parts/run.ts';
import { pipelinesAside } from '../stage/pipelines.ts';
import { makeShellView } from '../stage/shell-view.ts';
import { mountSky } from '../world/sky/index.ts';
import edge from '../../audio/game/ambience/wind-edge.wav?url';
import meadow from '../../audio/game/ambience/wind-meadow.wav?url';
import type { LoopHandle } from '../audio/sound.ts';
import type { StoryRun } from '../core/story-run.ts';
import type { Shell } from './shell.ts';

export const STAND_IN_PLACE = 'shell-view';

export async function mountGame(shell: Shell) {
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const { visits, standins, place, part } = shell.params;
    const preview = !visits && !standins && !place && (!part || part === 'pick');
    if (preview && navigation?.type === 'reload') {
        // The save is open now. Keep the existing neutral loading words
        // while the graphics and island for a shore checkpoint are prepared.
        const slot = shell.save.section(buildSaveKey('roughStretch',shell.build)) as {current?:string} | undefined;
        const status = document.getElementById('aw-loading-words');
        if (status && /^(way-in|town|roost)\./.test(slot?.current ?? ''))
            status.textContent = STAND_IN_WORDS.loading;
    }
    const sky = await pipelinesAside(shell.stage, () => mountSky(shell), { passes: true });
    // Its light was made while the shaders for it were still being built: once more, as after a lost device.
    sky.light.remake();
    sky.show();
    sky.hide();
    const view = makeShellView(shell, sky);
    shell.places.add({ id: STAND_IN_PLACE, enter: view.enter, leave: view.leave });
    shell.firstPlace(STAND_IN_PLACE);
    const island = registerMornings(shell, sky, view);
    const run = await mountStoryRun(shell, sky, island);
    if (import.meta.env.DEV && shell.params.fresh && shell.params.place === 'direction.ferry') {
        const { mountDirection } = await import('../direction/index.ts');
        mountDirection(shell, sky);
    }
    // A fresh visit always starts the stretch. Only an explicit part
    // opened by this build may reload through the old presenter.
    const resumingPart = navigation?.type === 'reload' && shell.save.current().place !== 'direction.stretch' && run.canContinue();
    if (preview && !resumingPart) {
        const { mountStretch } = await import('../direction/browser.ts');
        await mountStretch(shell, sky);
    }
    storyWind(shell, run);
    return run;
}

// The morning scene already mixes the town, mill and clock by distance.
// The exposed deck and bank have their own wind. Both sources measure
// -30 LUFS, so -10 dB places the exposed deck at the mix's -40 LUFS target.
function storyWind(shell: Shell, run: StoryRun): void {
    const beds: Record<string, readonly [string, number]> = {
        ferry: [edge, -10], 'way-in': [edge, -12], town: [meadow, -18],
        roost: [meadow, -15], 'bakery-1': [meadow, -19], 'mill-1': [edge, -20]
    };
    let active: string | null = null;
    let loop: LoopHandle | null = null;
    let revision = 0;
    function update() {
        const id = run.state().current;
        const bed = id && beds[id];
        const file = bed && shell.sound.running() ? bed[0] : null;
        const gain = bed ? 10 ** (bed[1] / 20) : 0;
        if (active === file) {
            loop?.setGain(gain, 1);
            return;
        }
        active = file;
        const request = ++revision;
        loop?.stop(1);
        loop = null;
        if (!file) return;
        void shell.sound.loop(file, 'sound', { what: 'wind.' + id, gain, bus: 'outdoors', fadeIn: 1 })
            .then(handle => {
                if (request !== revision) handle?.stop();
                else loop = handle;
            }).catch(error => shell.onError(String(error)));
    }
    run.onChange(update);
    shell.sound.onRunning(update);
}
