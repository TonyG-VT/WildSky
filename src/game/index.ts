// The shell keeps its own place id so Start, saved games and the visit buttons stay on the same route.
import { registerMornings } from './morning/index.ts';
import { mountStoryRun } from '../parts/run.ts';
import { pipelinesAside } from '../stage/pipelines.ts';
import { makeShellView } from '../stage/shell-view.ts';
import { mountSky } from '../world/sky/index.ts';
import type { Shell } from './shell.ts';

export const STAND_IN_PLACE = 'shell-view';

export async function mountGame(shell: Shell): Promise<void> {
    const sky = await pipelinesAside(shell.stage, () => mountSky(shell), { passes: true });
    // Its light was made while the shaders for it were still being built: once more, as after a lost device.
    sky.light.remake();
    sky.show();
    sky.hide();
    const view = makeShellView(shell, sky);
    shell.places.add({ id: STAND_IN_PLACE, enter: view.enter, leave: view.leave });
    shell.firstPlace(STAND_IN_PLACE);
    const island = registerMornings(shell, sky, view);
    await mountStoryRun(shell, sky, island);
}
