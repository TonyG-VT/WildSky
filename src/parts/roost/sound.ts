import type { Shell } from '../../game/shell.ts';

const clips = import.meta.glob<string>([
    '../../../audio/game/chimes/*.wav', '../../../audio/game/roost/chalk/*.wav',
    '../../../audio/game/roost/gearling/*.wav', './effects/*.ogg'
], { query: '?url', import: 'default', eager: true });
const byName = new Map(Object.entries(clips).map(([path, url]) => [path.split('/').pop()!.split('.')[0], url]));
export function roostSound(shell: Shell) {
    const events: { name: string; at: number; gain: number; rate: number }[] = [];
    const live = new Set<AbortController>();
    function play(name: string, gain = .38, rate = 1) {
        events.push({ name, at: shell.clock.now, gain, rate });
        if (shell.params.bot) return;
        const url = byName.get(name);
        if (!url) return void shell.cues.play(name, { scale: gain });
        const life = new AbortController();
        live.add(life);
        void shell.sound.clip(url, 'sound', { gain, rate, what: name }).then(handle => {
            if (life.signal.aborted) handle?.cancel();
            else if (handle) life.signal.addEventListener('abort', () => handle.cancel(), { once: true });
        });
    }
    return {
        events, play,
        landing(n: number) { play('chime-' + String(n).padStart(2, '0'), .55); },
        close() { for (const controller of live) controller.abort(); live.clear(); }
    };
}
export type Effects = ReturnType<typeof roostSound>;
