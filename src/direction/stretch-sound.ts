import type { ClipHandle } from '../../library/rh-game-clock/index.ts';
import { LOOP_SPAN_MS, type SoundHandle } from '../audio/sound.ts';
import { sourcePlayer, spatial, type Locate } from '../game/placed-sound.ts';
import type { Shell } from '../game/shell.ts';
import { storyVoices } from '../ui/story-voices.ts';
import type { Entry } from './runner.ts';
import type { Scene } from './sheet.ts';
import { recording, temporary, voiceOffset } from './timing.ts';

type Cue = { cue: string; origin: string; heard: string; priority: string };
type Script = Scene & { sounds: Record<string, Cue>; cast: Record<string, number[]> };
type End = (event: string, type: 'line.ended' | 'sound.ended') => void;
const local = import.meta.glob<string>([
    '../parts/ferry/sounds/*.ogg', '../parts/roost/effects/*.ogg', './effects/*.ogg',
    '../../audio/game/ambience/wind-*.wav', '../../audio/game/roost/chalk/{number-03,mark-01}.wav'
], { query: '?url', import: 'default', eager: true });
const temporaryFiles = import.meta.glob<string>('../../content/voice/temporary/*.ogg',
    { query: '?url', import: 'default', eager: true });

const files = new Map<string, string>();
for (const [path, url] of Object.entries(local)) {
    const key = path.split('/').pop()!.replace(/(-\d)?\.(ogg|wav)$/, '');
    if (!files.has(key)) files.set(key, url);
}

// Names from sheet 25 and 01/lab/scenes/bell/parts/audio.ts, plus the
// on-disk names of the game's surface and chalk recordings.
const names: Record<string, string> = {
    grab: 'grip', strain: 'try', ring: 'bell-03', 'slate-number-write': 'number-03',
    'grass-walk': 'steps.grass.walk', 'paving-walk': 'steps.paving.walk'
};
// Rough only. Each of these sounds is listed with its visit in STAND-INS.
const substitutes: Record<string, string> = {
    'cloth-brush': 'rope-slide', 'hands-on-rail': 'brace-tap', 'crate-climb': 'wood-land',
    'ferry-level-settle': 'deck-lurch', 'name-card-tap': 'screen-tap', 'haven-falls-loop': 'wind-edge',
    'shore-hello': 'town-morning-loop', 'ferry-gate-open': 'brake-release', 'dock-sky-loop': 'sky-dawn-loop',
    'fall-rescue': 'tassel-unknot', 'grass-slide': 'grass-land', 'rafi-run-up': 'steps.grass.run',
    'town-rattle': 'barrel-bang', 'market-before-open-loop': 'town-morning-loop',
    'bea-scale-wobble': 'scale-too-heavy', 'sail-jerk-close': 'windmill-jerk', 'gearling-snore': 'snore'
};

export function hasTemporarySound(scene: Scene) {
    return Object.values((scene as Script).sounds).some(sound => !!substitutes[sound.cue]);
}

export async function stretchSound(shell: Shell, scenes: Map<string, Scene>, ended: End, point?: Locate) {
    const { clock, sound } = shell;
    const voice = new Map<string, AudioBuffer>();
    const effects = new Map<string, AudioBuffer>();
    const urls = new Map<string, { url: string; into: Map<string, AudioBuffer> }>();
    for (const scene of scenes.values()) {
        if (!shell.params.bot) for (const line of Object.values(scene.lines)) {
            const take = recording(line);
            if (!take) continue;
            const url = temporary(line) ? temporaryFiles['../../content/voice/' + take.file] : storyVoices.fileUrl(take.file);
            if (!url) throw Error('No take for ' + line.caption);
            urls.set(line.caption, { url, into: voice });
        }
        for (const { cue } of Object.values((scene as Script).sounds)) {
            const key = substitutes[cue] ?? names[cue] ?? cue;
            const url = files.get(key) ?? shell.cues.urls(key)[0];
            if (!url) throw Error('No cue for ' + cue);
            urls.set(cue, { url, into: effects });
        }
    }
    urls.set('mark-01', { url: files.get('mark-01')!, into: effects });
    // A silent browser bot still needs the decoded length of real cue files.
    const offline = shell.params.bot ? new OfflineAudioContext(1, 1, 48000) : null;
    await Promise.all([...urls].map(async ([key, { url, into }]) => {
        const data = offline ? await offline.decodeAudioData(await (await fetch(url)).arrayBuffer()) : await sound.load(url);
        if (!data) throw Error('Cannot decode ' + key);
        into.set(key, data);
    }));

    const player = sourcePlayer(shell);
    let scene: Script | undefined;
    let talking: ReturnType<typeof player.source> | undefined;
    let bed: ClipHandle | undefined, ambience: Cue | undefined;
    const locate = (id: string) => point?.(id) ?? scene?.cast[id];
    function route(data: AudioBuffer, origin: string, speech = false) {
        return spatial(shell, data, () => locate(origin) ?? locate('child'), speech);
    }
    function startBed() {
        if (!ambience || bed || !sound.running() || shell.params.bot) return;
        const { cue, origin, heard } = ambience;
        const data = effects.get(cue)!;
        let live: SoundHandle | null = null;
        bed = clock.clip({
            duration: LOOP_SPAN_MS,
            play(ms, rate) {
                live = sound.start(data, 'sound', {
                    bus: 'outdoors', what: cue, gain: .10, fadeIn: .25, loop: true, rate,
                    route: heard.includes('3D') ? route(data, origin) : undefined,
                    offset: (ms / 1000) % data.duration
                });
            },
            stop() { live?.stop(.12); live = null; }
        }, { onRewind: 'cancel' });
    }
    const off = clock.on('tick', startBed);
    function cue(id: string, event?: string) {
        const effect = scene?.sounds[id];
        if (!effect) {
            if (id === 'tap') sound.tap();
            return;
        }
        const { cue: key, origin, priority, heard } = effect;
        if (priority === 'bed') {
            if (ambience?.cue !== key) {
                bed?.cancel({ forever: true });
                bed = undefined;
                ambience = effect;
            }
            startBed();
            return;
        }
        const data = effects.get(key)!;
        const gain = key === 'ring' ? .66 : key === 'roof-gearling-thump' ? 1.6 :
            id === 'steps' ? .095 : priority === 'foreground' ? .65 : .38;
        player.source({
            buffer: data, kind: 'sound', start: key === 'ring' ? .01 : 0,
            end: key === 'shore-hello' ? Math.min(data.duration, 1.4) : data.duration,
            options: { what: key, gain, highpass: id === 'steps' ? 160 : undefined,
                route: heard.includes('3D') ? route(data, origin) : undefined },
            finish() { if (event) ended(event, 'sound.ended'); }
        });
        if (key === 'ring') {
            const mark = effects.get('mark-01')!;
            player.source({ buffer: mark, kind: 'sound', start: 0, end: mark.duration,
                options: { what: 'mark-01', gain: .3, route: route(mark, 'board') }, finish() {} });
        }
    }
    function play(action: string, entry: Entry) {
        if (entry.keepClip) return;
        const next = scenes.get(entry.part + '/' + entry.visit) as Script;
        if (next !== scene || entry.cause === 'replay' || entry.kind === 'release') {
            player.cancel();
            if (entry.cause === 'replay' || (ambience &&
                !Object.values(next.sounds).some(row => row.cue === ambience!.cue))) {
                bed?.cancel({ forever: true });
                bed = ambience = undefined;
            }
            scene = next;
        }
        talking?.cancel();
        talking = undefined;
        if (entry.line) {
            const line = next.lines[entry.line];
            const data = voice.get(line.caption);
            if (!data && !shell.params.bot) throw Error('Unrecorded line cannot play ' + line.caption);
            talking = player.source({
                buffer: data, start: voiceOffset(line), end: line.end, kind: 'voice',
                options: { what: line.caption, duck: true, route: data && line.speaker !== 'voice'
                    ? route(data, line.speaker, true) : undefined },
                finish() { talking = undefined; ended(entry.id, 'line.ended'); }
            });
            if (temporary(line)) return { standin: 'temporary voice ' + entry.line };
        } else {
            const awaited = entry.kind === 'commit' || next.beats.some(b =>
                b.trigger === 'sound.ended' && b.incoming.includes(entry.beat));
            cue(action, awaited ? entry.id : undefined);
            const name = next.sounds[action]?.cue;
            if (substitutes[name]) return { standin: name };
        }
        return undefined;
    }
    return {
        play, cue, position: () => talking?.position() ?? 0,
        destroy() { off(); player.destroy(); bed?.cancel({ forever: true }); }
    };
}
