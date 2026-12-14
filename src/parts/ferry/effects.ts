import { createCues } from '../../audio/cues.ts';
import type { Shell } from '../../game/shell.ts';

// Selected takes from the studio's passed sound pools. Prefer the main
// sound index as each pool joins it. No change to the shell's registrations.
const urls = import.meta.glob<string>('./sounds/*.ogg', { query: '?url', import: 'default', eager: true });
const files: Record<string, string[]> = {};
for (const path of Object.keys(urls)) {
    const name = path.slice('./sounds/'.length).replace(/-\d+\.ogg$/, '');
    (files[name] ??= []).push(path);
}

export function ferryEffects(shell: Shell) {
    const local = createCues(shell.sound, shell.clock, { seed: shell.params.seed, files, url: f => urls[f] });
    const stops = new Set<() => void>();
    let closed = false;
    const play = (id: string, scale = 1) => {
        const bank = shell.cues.urls(id).length ? shell.cues : local;
        void bank.play(id, { scale }).then(handle => {
            if (!handle) return;
            const stop = () => 'cancel' in handle ? handle.cancel() : handle.stop();
            if (closed) stop();
            else {
                stops.add(stop);
                if ('done' in handle) void handle.done.then(() => stops.delete(stop), () => stops.delete(stop));
            }
        });
    };
    for (const url of Object.values(urls)) void shell.sound.prefetch(url);
    play('sky-dawn-loop', 0.13);
    play('ferry-rigging-loop', 0.09);
    return {
        play,
        report: () => local.report(),
        destroy() {
            closed = true;
            for (const stop of stops) stop();
            stops.clear();
        },
    };
}
