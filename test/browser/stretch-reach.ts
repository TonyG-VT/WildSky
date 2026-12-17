import { GameClock } from '../../library/rh-game-clock/index.ts';
import { loadPlay, play } from '../../src/direction/play.ts';
import type { StretchSave } from '../../src/direction/stretch.ts';

// Reach a real save from Start. The caller plays from this point in Chromium.
export function stretchReach(destination: string, files?: Record<string, unknown>): StretchSave {
    const clock = new GameClock();
    let checkpoint: StretchSave | undefined;
    const player = play(loadPlay(files), clock, {
        camera() {}, animation() {}, sound() {}, caption() {}, input() {}
    }, { save(s) { checkpoint = structuredClone(s); }, audible: () => true });
    if (!player.start()) throw Error('Could not start the first stretch');
    for (let n = 0; n < 300; n++) {
        const { run, scene, actions } = player;
        if (player.current + '/' + run.beat === destination) {
            player.destroy();
            if (!checkpoint || checkpoint.current !== player.current ||
                checkpoint.scenes[player.current]?.resume !== run.beat) throw Error('No saved reach to ' + destination);
            return checkpoint;
        }
        const action = actions.find(k => scene.actions[k].outcome.mode === 'advance');
        const advanced = run.playing ? player.ended(run.event) :
            run.upcoming?.trigger === 'sound.ended' ? player.ended(run.event,'sound.ended') :
            player.needsInput && action ? player.act(action) : player.arrived(run.event);
        if (!advanced) throw Error(player.current + '/' + run.beat);
    }
    throw Error('Did not reach ' + destination);
}
