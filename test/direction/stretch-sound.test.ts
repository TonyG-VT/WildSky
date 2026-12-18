import { expect, it, vi } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { bedLufs } from '../../src/audio/ambience.ts';
import { createCues, CUES, FILES } from '../../src/audio/cues.ts';
import type { PlayOptions } from '../../src/audio/sound.ts';
import { stretchSound } from '../../src/direction/audio.ts';
import { loadPlay } from '../../src/direction/play.ts';
import type { Entry } from '../../src/direction/runner.ts';
import type { Shell } from '../../src/game/shell.ts';
import { sourcePlayer, spatial } from '../../src/game/placed-sound.ts';

function harness() {
    const clock = new GameClock();
    let time = 0, awake = false;
    const loops: { options: PlayOptions; stop: ReturnType<typeof vi.fn> }[] = [];
    const recordings = new Map<string, string>();
    const started: PlayOptions[] = [];
    const shell = {
        params: { bot: false }, clock, settings: { current: () => ({ sound: true }) },
        cues: createCues({ play: vi.fn(), clip: vi.fn() }, clock, { seed: 1 }),
        sound: {
            audioTime: () => time, running: () => awake,
            load: async (url: string) => ({ url, duration: 3 }),
            start(_buffer: unknown, _kind: string, options: PlayOptions) {
                recordings.set(options.what!, (_buffer as { url: string }).url);
                const stop = vi.fn();
                if (options.loop) loops.push({ options, stop });
                else started.push(options);
                return { stop };
            }
        }
    } as unknown as Shell;
    return { shell, clock, started, recordings, loops, wake: () => { awake = true; }, time: (n: number) => { time = n; } };
}

it('loads the real assets, waits for a wake, and accepts only the current source ending', async () => {
    const { shell, clock, started, wake, time } = harness();
    const ended = vi.fn();
    const audio = await stretchSound(shell, loadPlay(), ended);
    const line = { part: 'ferry', visit: 'tassel', beat: 'Woke', id: 'one', line: '1.13-b' } as Entry;
    expect(audio.play('1.13-b', line)).toEqual({ standin: 'temporary voice 1.13-b' });
    clock.advance(5000);
    expect(started).toHaveLength(0);
    expect(ended).not.toHaveBeenCalled();
    wake();
    clock.advance(1);
    expect(started[0]).toMatchObject({ what: '1.13-b', span: 3.55, duck: true });
    time(.4);
    clock.advance(9000);
    expect(audio.position()).toBeCloseTo(.4);
    expect(ended).not.toHaveBeenCalled();
    clock.pause();
    started[0].ended!();
    time(10);
    expect(audio.position()).toBeCloseTo(.4);
    clock.resume();
    expect(started[1].offset).toBeCloseTo(.4);
    expect(started[1].span).toBeCloseTo(3.15);
    started[0].ended!();
    expect(ended).not.toHaveBeenCalled();
    started[1].ended!();
    started[1].ended!();
    expect(ended.mock.calls).toEqual([['one', 'line.ended']]);
    expect(audio.position()).toBe(0);

    audio.play('ring', { ...line, part: 'roost', visit: 'bell', beat: 'Pull1', id: 'two', line: null });
    expect(started[2]).toMatchObject({ what: 'ring', route: expect.any(Function) });
    expect(started[3].what).toBe('mark-01');
    started[3].ended!();
    expect(ended).toHaveBeenCalledTimes(1);
    started[2].ended!();
    expect(ended.mock.calls.at(-1)).toEqual(['two', 'sound.ended']);
    audio.play('ring', { ...line, part: 'roost', visit: 'bell', beat: 'Decide', kind: 'commit', id: 'three', line: null });
    audio.destroy();
    started[4].ended!();
    expect(ended).toHaveBeenCalledTimes(2);
});

it('plays the bot clip on the game clock and drops cancelled clips', () => {
    const { shell, clock } = harness();
    const player = sourcePlayer(shell);
    const spec = { kind: 'voice' as const, options: {}, start: .1, end: 1, finish: vi.fn() };
    player.source(spec).cancel();
    player.source(spec);
    clock.advance(899);
    expect(spec.finish).not.toHaveBeenCalled();
    clock.advance(1);
    expect(spec.finish).toHaveBeenCalledOnce();
    player.destroy();
});

it('keeps PlayCanvas HRTF in the mixer and mirrors the source when the camera turns', () => {
    const { shell } = harness();
    const bus = {} as AudioNode;
    const camera = {
        getPosition: () => ({ x: 1, y: 2, z: 3 }),
        right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, forward: { x: 0, y: 0, z: -1 }
    };
    const remove = vi.fn();
    const onFrame = vi.fn((_update: () => void) => remove);
    Object.assign(shell, { stage: { camera, frames: { onFrame } } });
    const panner = { connect: vi.fn(), disconnect: vi.fn(), positionX: { value: 0 }, positionY: {}, positionZ: {} };
    const gain = { connect: vi.fn(), disconnect: vi.fn() };
    const input = { context: { createPanner: () => panner, createGain: () => gain }, connect: vi.fn() };
    const route = spatial(shell, {} as AudioBuffer, () => [5, 3, 1], false);
    const disconnect = route(input as unknown as GainNode, bus);
    expect(input.connect).toHaveBeenCalledWith(panner);
    expect(panner).toMatchObject({ panningModel: 'HRTF', positionX: { value: 4 },
        positionY: { value: 1 }, positionZ: { value: -2 } });
    expect(gain.disconnect).toHaveBeenCalledOnce();
    expect(gain.connect).toHaveBeenLastCalledWith(bus);
    camera.right.x = -1;
    camera.forward.z = 1;
    onFrame.mock.calls[0][0]();
    expect(panner).toMatchObject({ positionX: { value: -4 }, positionZ: { value: 2 } });
    disconnect();
    expect(remove).toHaveBeenCalledOnce();
    expect(panner.disconnect).toHaveBeenCalledOnce();
});

it('plays the named recording for every sheet action and accounts for quiet masters', async () => {
    const { shell, clock, started, recordings, wake } = harness();
    wake();
    const scenes = loadPlay();
    const audio = await stretchSound(shell, scenes, vi.fn());
    const stems: Record<string, string> = {
        'gearling-snore': 'snore',
        grab: 'grip', strain: 'try', ring: 'bell-03', 'slate-number-write': 'number-03'
    };
    for (const s of scenes.values()) {
        audio.play('quiet', { part: s.part, visit: s.visit } as Entry);
        const { sounds } = s as typeof s & { sounds: Record<string, { cue: string }> };
        for (const [action, { cue }] of Object.entries(sounds)) {
            const before = started.length;
            audio.cue(action);
            clock.advance(1);
            if (action === 'steps') {
                expect(started).toHaveLength(before);
                continue;
            }
            const stem = stems[cue] ?? cue;
            const url = recordings.get(cue) ?? '';
            expect(url.split('/').some(p => p === stem || p.replace(/(-\d)?\.(ogg|wav).*$/, '') === stem), cue + ' ' + url).toBe(true);
        }
    }
    const gain = (name: string) => started.find(s => s.what === name)!.gain!;
    const loudest = (name: string, source: number) => source + 20 * Math.log10(.9 * gain(name));
    const group = [loudest('roof-gearling-thump', -26.2), loudest('deck-lurch', -17.9),
        loudest('wind-gust', -17.9), loudest('ferry-tie-up', -22.9), loudest('gearling-snore', -16.5)];
    expect(Math.max(...group) - Math.min(...group)).toBeLessThan(1);
    expect(Math.max(...group)).toBeLessThan(-26);
    audio.destroy();
});

it('keeps rigging under the falls and horn, even on replay and when the first command is a line', async () => {
    const { shell, clock, wake, loops } = harness();
    const audio = await stretchSound(shell, loadPlay(), vi.fn());
    function enter(visit: string, command: string, line?: string, cause?: string) {
        audio.play(command, { part: 'ferry', visit, line, cause } as Entry);
        clock.advance(50);
    }
    enter('gust', 'wind');
    expect(loops).toHaveLength(0);
    wake();
    enter('islands', 'deck');
    enter('approach', 'falls');
    enter('approach', 'falls', undefined, 'replay');
    enter('horn', '1.41', '1.41');
    clock.advance(60000);
    enter('dock', 'deck');
    expect(loops.map(l => l.options.what)).toEqual(['ferry-rigging-loop', 'haven-falls-loop']);
    expect(loops[0].stop).not.toHaveBeenCalled();
    expect(loops[1].stop).toHaveBeenCalledWith(.5);
    clock.pause();
    clock.resume();
    clock.advance(1);
    expect(loops.at(-1)!.options.what).toBe('ferry-rigging-loop');
    expect(loops).toHaveLength(3);
    loops[0].options.ended!(); // a paused source ending late must not evict its replacement
    clock.advance(1);
    expect(loops).toHaveLength(3);
    loops[2].options.ended!();
    clock.advance(20);
    clock.advance(20);
    expect(loops).toHaveLength(4);
    audio.destroy();
    expect(loops[3].stop).toHaveBeenCalledOnce();
});

it('draws the next pooled recording on use and holds the chosen background across a pause', async () => {
    const { shell, clock, wake, started, recordings, loops } = harness();
    const scenes = loadPlay();
    const audio = await stretchSound(shell, scenes, vi.fn());
    const tested = new Set<string>();
    wake();
    for (const scene of scenes.values()) {
        const { sounds } = scene as typeof scene & { sounds: Record<string, { cue: string }> };
        audio.play('quiet', { part: scene.part, visit: scene.visit } as Entry);
        for (const [action, { cue }] of Object.entries(sounds)) {
            if (action === 'steps' || CUES[cue]?.loop || tested.has(cue)) continue;
            if (!FILES[cue] && cue !== 'horn-pull') continue;
            tested.add(cue);
            let last = '';
            for (let i = 0; i < 20; i++) {
                audio.cue(action);
                const url = recordings.get(cue)!;
                expect(url, cue).not.toBe(last);
                last = url;
                const play = started.at(-1)!;
                expect(play.highpass).toBe(CUES[cue].highpass);
                expect(Math.abs(20 * Math.log10(play.gain! / CUES[cue].gain))).toBeLessThanOrEqual(2);
            }
        }
    }
    expect([...tested].sort()).toEqual(['horn-pull', 'orin-clock-click', 'screen-tap', 'wood-jump', 'wood-land']);
    let last = '';
    const bed = 'town-morning-loop';
    for (let i = 0; i < 12; i++) {
        audio.play('quiet', { part: 'town', visit: 'walk' } as Entry);
        clock.advance(50);
        const url = recordings.get(bed)!;
        expect(url).not.toBe(last);
        last = url;
        const file = FILES[bed].find(f => url.includes(f))!;
        const gain = loops.filter(l => l.options.what === bed).at(-1)!.options.gain!;
        expect(bedLufs(bed, file)! + 20 * Math.log10(gain)).toBeCloseTo(-40, 1);
        clock.pause();
        clock.resume();
        clock.advance(20);
        expect(recordings.get(bed)).toBe(url);
        audio.play('quiet', { part: 'ferry', visit: 'dock' } as Entry);
    }
    audio.destroy();
});

it('starts the declared room sound on every saved entry and balances meadow wind against the dock', async () => {
    const { shell, clock, wake, loops } = harness();
    const scenes = loadPlay();
    const audio = await stretchSound(shell, scenes, vi.fn());
    wake();
    for (const s of scenes.values()) {
        audio.play('quiet', { part: s.part, visit: s.visit, beat: 'Return' } as Entry);
        clock.advance(50);
        const { sounds } = s as typeof s & { sounds: Record<string, { cue: string; priority: string }> };
        const expected = Object.values(sounds).filter(t => t.priority === 'bed').map(t => t.cue);
        expect(loops.filter(l => !l.stop.mock.calls.length).map(l => l.options.what).sort(), s.visit).toEqual(expected.sort());
    }
    for (const [cue, source] of Object.entries({ 'wind-meadow': -30, 'dock-sky-loop': -22.9, 'market-before-open-loop': -27.7 })) {
        const bed = loops.find(l => l.options.what === cue)!;
        expect(source + 20 * Math.log10(bed.options.gain!)).toBeCloseTo(-40, 1);
        expect(bed.options.fadeIn).toBe(.5);
    }
    audio.destroy();
    clock.advance(20);
    expect(loops.every(l => l.stop.mock.calls.length === 1)).toBe(true);
});
