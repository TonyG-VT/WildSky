// The game's parts plug into the shell here. This is the one file Copy A changes to put the roost in:
// add the place (shell.places.add({ id: 'roost', ... })), make it the first place (shell.firstPlace),
// add the lines (shell.captions.add), the voices (shell.sound.useVoices), the facts for the grown-up page
// (shell.grownUpFacts), the way back to a safe spot (shell.safeSpots.onReturn) and its test hooks
// (shell.hook). Until then the shell plays its own stand-in place, a plain 3D view.
import { makeShellView } from '../stage/shell-view.ts';
import { mountSky } from '../world/sky/index.ts';
import { mountRoost, ROOST_PLACE } from './roost/roost.ts';
import type { Shell } from './shell.ts';

/** The shell's stand-in place, for its own checks: a plain view with no game in it. */
export const STAND_IN_PLACE = 'shell-view';

export async function mountGame(shell: Shell): Promise<void> {
    const view = makeShellView(shell.stage.app);
    view.root.enabled = false;
    shell.stage.warm(view.materials, [view.root]);
    shell.places.add({
        id: STAND_IN_PLACE,
        enter() {
            view.root.enabled = true;
            shell.stage.camera.setLocalPosition(0, 2.2, 6);
            shell.stage.camera.lookAt(0, 0.6, 0);
        },
        leave() {
            view.root.enabled = false;
        }
    });
    // the sky (sky-threads lane): made once, its shaders warmed behind the cover; its test place is ?place=sky-view
    const sky = await mountSky(shell);
    // Copy A: Rafi's roost (copy-A lane), the first place a new player starts in (?first= picks another, for checks)
    await mountRoost(shell, sky);
    const first = shell.params.first;
    shell.firstPlace(first && shell.places.has(first) ? first : ROOST_PLACE);
}
