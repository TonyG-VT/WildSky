import type { ClipHandle } from '../../library/rh-game-clock/index.ts';
import { bedLufs, BEDS_TOGETHER_LUFS, WALK_GLIDE_S } from '../audio/ambience.ts';
import { createCues, type CuePlayer, FILES, ONE_SHOT_LUFS } from '../audio/cues.ts';
import { canHear, LOOP_SPAN_MS, type SoundHandle } from '../audio/sound.ts';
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
const ferry: Record<string, string[]> = {};
for (const [path, url] of Object.entries(local)) {
    const key = path.split('/').pop()!.replace(/(-\d)?\.(ogg|wav)$/, '');
    if (path.startsWith('../parts/ferry/')) (ferry[key] ??= []).push(url);
    if (path.startsWith('./effects/') || !files.has(key)) files.set(key, url);
}

// Names from sheet 25 and 01/lab/scenes/bell/parts/audio.ts, plus the
// on-disk names of the game's surface and chalk recordings.
const names: Record<string, string> = {
    'gearling-snore': 'snore', grab: 'grip', strain: 'try', ring: 'bell-03', 'slate-number-write': 'number-03'
};
// New recordings for sheet actions without a passed pool. Keep the preview
// label until the owner hears them. Each uses its own cue as the file name.
const auditions = new Set(['cloth-brush', 'hands-on-rail', 'haven-falls-loop', 'shore-hello', 'ferry-gate-open']);

export function hasTemporarySound(scene: Scene) {
    return Object.values((scene as Script).sounds).some(sound => auditions.has(sound.cue));
}

// Loudest 400 ms of the decoded files (LUFS, padded for short taps).
// A sharp transient can hit the peak limit well below the pool target.
// Match perceived levels within a role, with a ceiling on boosts. The
// effects bus takes another 0.9 before the dip under speech.
const momentary: Record<string, number> = {
    'cloth-brush': -18.3, 'hands-on-rail': -18.6, 'crate-climb': -23.9,
    'ferry-rigging-loop': -18.3,
    'tangle-flight': -23.7, 'tangle-bonk': -20.5, 'ferry-level-settle': -18.6,
    'name-card-tap': -24.6, 'tassel-button-light': -18.3, 'windmill-jerk': -21.8,
    'ferry-tie-up': -22.9, 'ferry-gate-open': -21.6, 'gearling-snore': -16.5,
    'gearling-tap': -29, 'mark-01': -20.6, 'slate-number-write': -26,
    'roof-gearling-thump': -26.2, 'town-rattle': -19.5,
    'bea-scale-wobble': -19.1, 'sail-jerk-close': -19.5, 'rafi-run-up': -23.1
};
function level(key: string, foreground: boolean) {
    const target = foreground ? -27.6 : -32;
    return Math.min(.85, 10 ** ((target - (momentary[key] ?? ONE_SHOT_LUFS)) / 20));
}

// Integrated LUFS, before the outdoor bus. A new finished bed defaults to
// -23. Give the second layer on the approach room under the ferry.
const integrated: Record<string, number> = {
    'wind-meadow': -30, 'market-before-open-loop': -27.7, 'dock-sky-loop': -22.9,
    'sky-dawn-loop': -22.9
};

export async function stretchSound(shell: Shell, scenes: Map<string, Scene>, ended: End, point?: Locate) {
    const { clock, sound } = shell;
    const voice = new Map<string, AudioBuffer>();
    const effects = new Map<string, AudioBuffer>();
    const pools = new Map<string, CuePlayer>();
    const cords = createCues(sound, clock, { seed: shell.params.seed, files: ferry, url: f => f });
    const urls = new Map<string, { url: string; into: Map<string, AudioBuffer> }>();
    // Prefetch only reads bytes. Decode the short contacts before the first
    // step so the first foot on a new surface plays as promptly as the next.
    if (!shell.params.bot) for (const key of Object.keys(FILES)) {
        if (key.startsWith('steps.')) for (const url of shell.cues.urls(key)) urls.set(url, { url, into: effects });
    }
    for (const scene of scenes.values()) {
        if (!shell.params.bot) for (const line of Object.values(scene.lines)) {
            const take = recording(line);
            if (!take) continue;
            const url = temporary(line) ? temporaryFiles['../../content/voice/' + take.file] : storyVoices.fileUrl(take.file);
            if (!url) throw Error('No take for ' + line.caption);
            urls.set(line.caption, { url, into: voice });
        }
        for (const [action, { cue }] of Object.entries((scene as Script).sounds)) {
            if (action === 'steps') continue;
            const pool = shell.cues.urls(cue).length ? shell.cues : (ferry[cue]?.length ?? 0) > 1 ? cords : undefined;
            if (pool) {
                pools.set(cue, pool);
                for (const url of pool.urls(cue)) urls.set(url, { url, into: effects });
                continue;
            }
            const url = files.get(names[cue] ?? cue);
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

    // Use the same last-take history and level as other game sounds. Scene
    // clips stay on the scene clock for position, cancellation and ending.
    function draw(cue: string) {
        const pool = pools.get(cue);
        const take = pool?.choose(cue);
        const data = effects.get(take?.url ?? cue);
        if (!data) throw Error('No loaded sound for ' + cue);
        return { data, take, highpass: pool?.cue(cue)?.highpass };
    }
    const player = sourcePlayer(shell);
    let scene: Script | undefined;
    let talking: ReturnType<typeof player.source> | undefined;
    const beds = new Map<string, { row: Cue; sound?: ReturnType<typeof draw>; clip?: ClipHandle; live?: SoundHandle | null }>();
    const locate = (id: string) => point?.(id) ?? scene?.cast[id];
    function route(data: AudioBuffer, origin: string, placed = true, speech = false) {
        const connect = placed ? spatial(shell, data, () => locate(origin) ?? locate('child'), speech) :
            (input: GainNode, bus: AudioNode) => { input.connect(bus); return () => {}; };
        return Object.assign(connect, { origin });
    }
    // Read the rendered page, including the restart dialog which temporarily
    // replaces the normal caption card. Never expose nodes or live records.
    const lines = new Map([...scenes.values()].flatMap(s => Object.values(s.lines).map(l => [l.caption, l] as const)));
    shell.hook?.('stretchAudio', (after = 0) => {
        const taps = sound.taps();
        const playback = taps?.playback?.(after) ?? { cursor: 0, active: [], ended: [] };
        const captions = [...document.querySelectorAll<HTMLElement>('.aw-caption[data-shown="true"], h2.aw-standin-heading')]
            .filter(node => !node.closest('[hidden]') && node.getClientRects().length)
            .map(node => {
                const dialog = node.matches('h2.aw-standin-heading');
                const line = dialog ? 'ui.new-confirm-n' : node.dataset.line;
                const words = [...node.querySelectorAll<HTMLElement>(dialog ? 'span' : '.aw-w:not([hidden])')];
                return { line, speaker: node.dataset.speaker ?? lines.get(line ?? '')?.speaker,
                    text: words.map(word => word.textContent).join(' '),
                    lit: words.findIndex(word => word.matches('.lit, .rough-speaking')) };
            });
        return { ...playback, captions, time: sound.audioTime(), master: sound.report().level };
    });
    // A bed belongs to the place, including a return in the middle of a
    // conversation. Never wait for a particular beat to restart its air.
    function settleBeds(rows: Cue[]) {
        const wanted = new Map(rows.map(row => [row.cue, row]));
        for (const [key, bed] of beds) if (!wanted.has(key)) {
            beds.delete(key);
            bed.clip?.cancel({ forever: true });
        }
        for (const [key, row] of wanted) if (!beds.has(key)) beds.set(key, { row });
        startBeds();
    }
    function startBeds() {
        if (shell.params.bot || clock.paused || !sound.running() || !canHear(clock.speed)) return;
        for (const [cue, bed] of beds) {
            if (bed.clip?.active && (!bed.clip.playing || bed.live)) continue;
            bed.clip?.cancel({ forever: true });
            const { origin, heard } = bed.row;
            const { data, take } = bed.sound ??= draw(cue);
            const falls = cue === 'haven-falls-loop';
            const target = BEDS_TOGETHER_LUFS - (falls ? 4 : 0);
            const measured = take ? bedLufs(cue, take.file) : integrated[cue];
            const gain = 10 ** ((target - (measured ?? -23)) / 20);
            bed.clip = clock.clip({
                duration: LOOP_SPAN_MS,
                play(ms, rate) {
                    bed.live?.stop();
                    if (!canHear(rate)) { bed.live = null; return; }
                    const live = sound.start(data, 'sound', {
                        bus: 'outdoors', what: cue, gain, fadeIn: falls ? 2 : WALK_GLIDE_S, loop: true, rate,
                        route: route(data, origin, heard.includes('3D')),
                        offset: (ms / 1000) % data.duration,
                        ended() { if (bed.live === live) bed.live = null; }
                    });
                    bed.live = live;
                },
                stop(reason) {
                    bed.live?.stop(reason === 'cancelled' ? WALK_GLIDE_S : .025);
                    bed.live = null;
                }
            }, { onRewind: 'cancel' });
        }
    }
    const off = clock.on('tick', startBeds);
    const leave = shell.places?.onChange(id => {
        if (id !== 'start' && id !== 'direction.stretch') {
            settleBeds([]);
            player.cancel();
            scene = undefined;
        }
    });
    function cue(id: string, event?: string) {
        // The child's grounded foot supplies the material and gait. A scene
        // command (including one on entry while standing) is not a landing.
        if (id === 'steps') return;
        const effect = scene?.sounds[id];
        if (!effect) {
            if (id === 'tap') sound.tap();
            return;
        }
        const { cue: key, origin, priority, heard } = effect;
        if (priority === 'bed') {
            if (!beds.has(key)) beds.set(key, { row: effect });
            startBeds();
            return;
        }
        const { data, take, highpass } = draw(key);
        const gain = take?.gain ?? level(key, priority === 'foreground');
        player.source({
            buffer: data, kind: 'sound', start: key === 'ring' ? .01 : 0,
            end: data.duration,
            options: { what: key, gain, highpass, route: route(data, origin, heard.includes('3D')) },
            finish() { if (event) ended(event, 'sound.ended'); }
        });
        if (key === 'ring') {
            const mark = effects.get('mark-01')!;
            player.source({ buffer: mark, kind: 'sound', start: 0, end: mark.duration,
                options: { what: 'mark-01', gain: level('mark-01', false), route: route(mark, 'board') }, finish() {} });
        }
    }
    function play(action: string, entry: Entry) {
        if (entry.keepClip) return;
        const next = scenes.get(entry.part + '/' + entry.visit) as Script;
        if (next !== scene || entry.cause === 'replay' || entry.kind === 'release') {
            player.cancel();
            scene = next;
            settleBeds(next.part === 'pick' && entry.beat === 'Load' ? [] :
                Object.values(next.sounds).filter(row => row.priority === 'bed'));
        }
        talking?.cancel();
        talking = undefined;
        if (entry.line) {
            const line = next.lines[entry.line];
            const data = voice.get(line.caption);
            if (!data && !shell.params.bot) throw Error('Unrecorded line cannot play ' + line.caption);
            talking = player.source({
                buffer: data, start: voiceOffset(line), end: line.end, kind: 'voice',
                options: { what: line.caption, duck: true, route: data && route(data, line.speaker, line.speaker !== 'voice', true) },
                finish() { talking = undefined; ended(entry.id, 'line.ended'); }
            });
            if (temporary(line)) return { standin: 'temporary voice ' + entry.line };
        } else {
            const awaited = entry.kind === 'commit' || next.beats.some(b =>
                b.trigger === 'sound.ended' && b.incoming.includes(entry.beat));
            cue(action, awaited ? entry.id : undefined);
            const name = next.sounds[action]?.cue;
            if (auditions.has(name)) return { standin: name };
        }
        return undefined;
    }
    return {
        play, cue, position: () => talking?.position() ?? 0,
        destroy() { off(); leave?.(); player.destroy(); settleBeds([]); }
    };
}
