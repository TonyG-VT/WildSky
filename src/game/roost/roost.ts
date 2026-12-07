// Copy A: Rafi's roost alone (the design, part 5: "Rafi's roost alone, on the built pieces (labelled as stand-ins),
// with the new lesson, Tassel's help, climbing the trellis, pushing the barrel, the long grass, saves, the menu,
// captions and the voices the user picked (or stand-in voices that say so)").
//
// The place 'roost': the child starts on the path up from the dock, Rafi calls from his roost, and the lesson
// (packages/roost-lesson, plain code the engine can't reach) runs on the game clock. This file joins the parts:
// the moves (moves.ts), the world (scene.ts), the roost's machinery (machine.ts), the boy, Rafi, Tassel and the ten
// Gearlings, the grass, the sky, the captions and voices, the sounds, the input, the camera, the saves, and the
// world's reports the lesson needs (reaching the roost, a runaway found and following, the followers home, walking
// away and back, the quiet times). The lesson decides; this shows and plays what it says.
import { Color, Entity, Quat, Vec3 } from 'playcanvas';
import type { LessonEvent, Snapshot, RoostLesson } from '../../../packages/roost-lesson/src/index.ts';
import { createTassel, type Tassel } from '../../actors/tassel/index.ts';
import { Grass } from '../../world/grass/index.ts';
import type { Sky } from '../../world/sky/sky.ts';
import type { Shell } from '../shell.ts';
import { barrelBytes, GEARLING_MODELS, loadModels, SOUND_URLS } from './assets.ts';
import { makeBoy } from './boy.ts';
import { grassAmount, groundData } from './grass-ground.ts';
import { FENCE, lineSpot, makeGearlings, perchTop, type SnapshotLike } from './gearlings.ts';
import { bankFromIndex, hookUpRoost, type Hookup } from './lesson-hookup.ts';
import { numberValues, ROOST_LINES, ROOST_STORY_LINES, SPEAKER_NAMES, VOICE_INDEX, voiceFileUrl } from './lines.ts';
import { makeRoostMachine } from './machine.ts';
import { CAM_MASK, G, startMoves, STEP, type CameraPose, type V3 } from './moves.ts';
import { makeRafi, STATION } from './rafi.ts';
import { makeInput, type RoostInput } from './input.ts';
import { buildRoostScene, BELLS, materialsOf, PERCHES } from './scene.ts';
import { mountEndCard } from './end-card.ts';
import { words } from '../../ui/words.ts';

export const ROOST_PLACE = 'roost';

/** Where Copy A starts the child: on the path up from the dock, the roost in sight ahead (the grey box's path). */
export const START: { pos: V3; yaw: number } = { pos: [5.6, 0, 8.6], yaw: -150 };
/** The roost's front, where the lesson measures "reaching the roost" and "home" from (the grey box's roost.front). */
export const ROOST_FRONT: V3 = [0, 0, 1.8];
/** The view that frames all ten perches, the line in front of them and Rafi's tally, from behind and above the child. */
const ROOST_VIEW = { pos: [1.2, 3.55, 6.9] as V3, look: [1.1, 0.45, -0.2] as V3, fov: 50 };

const COUNTING = new Set(['dawn-count', 'dawn-tell', 'dawn-after', 'ask', 'lineup', 'rafi-shows', 'turn', 'gust', 'reveal', 'ten', 'bell', 'jolt', 'check', 'last-two-call', 'last-two', 'thanks']);
const HABITS: Readonly<Record<string, readonly string[]>> = {
    'gearling.01': ['repark', 'park'], 'gearling.02': ['doze', 'yawn'], 'gearling.03': ['excited', 'toss', 'look_around'],
    'gearling.04': ['boing', 'idle'], 'gearling.05': ['breeze'], 'gearling.06': ['happy', 'peek'],
    'gearling.07': ['oops', 'gust'], 'gearling.08': ['tilt', 'sniff', 'bound'], 'gearling.09': ['stretch_peer'],
    'gearling.10': ['listen', 'start_stop', 'tick']
};

const d2 = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
const smooth = (t: number): number => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

export interface RoostHandle {
    readonly lesson: () => RoostLesson | null;
}

export async function mountRoost(shell: Shell, sky: Sky | null): Promise<RoostHandle> {
    const app = shell.stage.app;
    const camera = shell.stage.camera;
    const base = import.meta.env.BASE_URL;
    const [models, barrel] = await Promise.all([loadModels(app), barrelBytes()]);
    const moves = await startMoves(base, barrel);
    const sim = moves.sim;
    const scene = buildRoostScene(app, models, { barrelPos: sim.barrel!.pos, trellisPose: sim.trellis.pose });
    const root = scene.root;
    root.enabled = false;
    const barrelStart: V3 = sim.barrel!.pos.slice() as V3;
    const barrelInside = (): V3 => { const p = sim.barrel!.pos; return [p[0], p[1] + 0.48, p[2]]; };

    // ---------- the people, the Gearlings and the machinery
    const machine = makeRoostMachine(app, root, { entity: scene.board, numberArea: scene.numberArea });
    const boy = makeBoy(models.skywright, root);
    const rafi = makeRafi(models.rafi, models.chalkStick, root, scene.board);
    const tasselHolder = new Entity('tassel-holder');
    root.addChild(tasselHolder);
    const tassel: Tassel = createTassel(models.tassel, { seed: 'tassel', position: [START.pos[0] + 0.4, 1.35, START.pos[2]] });
    tasselHolder.addChild(tassel.entity);
    const gearlingModels: Record<string, (typeof models)[keyof typeof models]> = {};
    for (const [id, m] of Object.entries(GEARLING_MODELS)) gearlingModels[m] = models[m];
    const gearlings = makeGearlings(gearlingModels, GEARLING_MODELS, root);

    // ---------- the grass, on the grey box's ground (grass-ground.ts says where it grows)
    const grass = new Grass(app, { tier: shell.params.tier === 'low' ? 'low' : 'high' });
    const gd = groundData(scene.ground);
    if (gd) grass.plant(gd, { keepOut: [{ minX: -2.5, maxX: 2.5, minZ: -1.8, maxZ: 1.2 }] });
    root.addChild(grass.root);
    if (sky) grass.followSun(sky.sun);
    const childPusher = grass.pusher({ radius: 0.55, lead: true });
    const gearlingPushers = new Map<string, ReturnType<Grass['pusher']>>();
    for (const id of Object.keys(GEARLING_MODELS)) gearlingPushers.set(id, grass.pusher({ radius: 0.3, weight: 0.35 }));

    // ---------- the light: the sky owns it; the sun casts shadows at the roost so everyone stands on the ground
    if (sky) {
        const l = sky.sun.light!;
        l.castShadows = true;
        l.shadowResolution = 2048;
        l.numCascades = 3;
        l.shadowDistance = 45;
        l.cascadeDistribution = 0.55;
        l.shadowBias = 0.3;
        l.normalOffsetBias = 0.04;
    }

    // ---------- lines and voices
    for (const [file, name] of [[ROOST_LINES, 'roost'], [ROOST_STORY_LINES, 'roost-story']] as const) {
        const problems = shell.captions.add(file, name);
        if (problems.length) shell.onError(`roost lines ${name}: ${problems.slice(0, 5).join('; ')}`);
    }
    shell.captions.setNames(SPEAKER_NAMES);
    const voiceProblems = shell.sound.useVoices({ index: VOICE_INDEX, fileUrl: voiceFileUrl });
    if (voiceProblems.length) shell.onError(`roost voices: ${voiceProblems.slice(0, 5).join('; ')}`);
    const bank = bankFromIndex(VOICE_INDEX as never);

    // ---------- warm every shader behind the loading cover
    shell.stage.warm([...scene.materials, ...machine.materials, ...materialsOf(boy.entity), ...materialsOf(rafi.entity), ...materialsOf(tassel.entity), ...rafi.materials, ...grass.materials,
        ...[...gearlings.views.values()].flatMap((v) => materialsOf(v.entity))], [root]);

    // ---------- the lesson and its stage
    let hook: Hookup | null = null;
    let active = false;
    let acc = 0;
    let lastSnapshot: Snapshot | null = null;
    let reached = false;
    let away = false;
    let calledOver = false;
    let frameRoostUntil = -1;
    let roostView = 0;
    let viewGlide = { from: 0, to: 0, at: 0, seconds: 1 };
    let railView = 0;
    let railGlide = { from: 0, to: 0, at: 0, seconds: 1 };
    let soundPrompt: HTMLElement | null = null;
    const ambience: Array<{ cancel?: () => void } | null> = [];
    let lastQuiet: Record<string, boolean> = {};
    let followNotified = new Set<string>();
    let nuggetOut = false;
    let lastArriveAt = -10;
    let lastProgress = -10;
    let safeAt = -10;
    let lastSafe: { pos: V3; yaw: number } = { pos: START.pos, yaw: START.yaw };
    let fallingSince: number | null = null;
    let lastLand = -1;
    let helpTarget: string | null = null;
    let tasselMode: { kind: 'shoulder' } | { kind: 'hover'; at: V3; until: number } = { kind: 'shoulder' };
    let liveMarks = false;
    const nowS = (): number => shell.clock.now / 1000;
    const childPos = (): V3 => sim.ch.pos.slice() as V3;

    /** Every sound the roost starts and every voice line, with its game time: a frame-stepped film lays the film's
     *  sound in from this (tools/game/copy-a/film.mjs), and checks read what played. */
    const soundLog: Array<{ t: number; url: string; gain: number; loop?: boolean; kind: 'sound' | 'voice'; end?: number; at?: number }> = [];
    const clip = (url: string | undefined, gain = 1, loop = false): void => {
        if (!url || shell.sound.off()) return;
        soundLog.push({ t: shell.clock.now, url, gain, kind: 'sound', ...(loop ? { loop: true } : {}) });
        void shell.sound.clip(url, 'sound', { gain, loop }).catch(() => undefined);
    };
    const openVoice = new Map<string, number>();
    shell.sound.onVoice((v) => {
        if (!active) return;
        if (v.at === null) {
            const i = openVoice.get(v.line);
            if (i !== undefined) { const e = soundLog[i]; if (e && e.end === undefined) e.end = shell.clock.now; openVoice.delete(v.line); }
            return;
        }
        const url = voiceFileUrl(v.file);
        if (!url) return;
        openVoice.set(v.line, soundLog.length);
        soundLog.push({ t: shell.clock.now, url, gain: 1, kind: 'voice', at: v.at });
    });
    const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

    // what the lesson needs to know about places, in whole mm (its types.ts: Places, WhereNow)
    const mm = (v: number): number => Math.round(v * 1000);
    const places = {
        roost: { x: mm(ROOST_FRONT[0]), z: mm(ROOST_FRONT[2]) },
        trellis_bottom: { x: mm(-20.37), z: mm(-2.6) },
        perches: PERCHES.map((p) => ({ x: mm(p[0]), z: mm(p[2]) }))
    };
    function whereNow(): { player: { x: number; z: number; on: 'ground' | 'roof' | 'trellis' }; lost: Record<string, { x: number; z: number }> } {
        const p = childPos();
        const on = sim.ch.task?.kind === 'climb' ? 'trellis' : p[1] > 2.4 ? 'roof' : 'ground';
        const lost: Record<string, { x: number; z: number }> = {};
        for (const v of gearlings.views.values()) if (v.where === 'lost') lost[v.id] = { x: mm(v.pos[0]), z: mm(v.pos[2]) };
        return { player: { x: mm(p[0]), z: mm(p[2]), on }, lost };
    }

    function snapshotView(s: Snapshot): SnapshotLike {
        return s as unknown as SnapshotLike;
    }

    /** Puts every piece of the roost where the lesson's state says, at once (entering, a reload). */
    function showState(s: Snapshot): void {
        gearlings.snap(snapshotView(s), barrelInside());
        for (const p of s.perches) machine.setPlate(p.perch, p.plate);
        machine.setGlow(s.perches.filter((p) => p.glow).map((p) => p.perch));
        machine.setCover(s.cover.down, s.cover.chalk5);
        machine.setBar(s.bar.open, s.bar.said, s.bar.set);
        rafi.setMarks(s.board.shown ? s.board.marks : 0, nowS(), false);
        machine.setNumber(s.board.shown ? s.board.number : null, s.board.glow);
        liveMarks = true;
    }

    /** After every batch of the lesson's events: the Gearlings' places, the plates, the glow, the cover, the bar, the board. */
    function follow(s: Snapshot): void {
        gearlings.follow(snapshotView(s), barrelInside());
        for (const p of s.perches) machine.setPlate(p.perch, p.plate);
        const glow = s.perches.filter((p) => p.glow).map((p) => p.perch);
        machine.setGlow(glow);
        machine.setCover(s.cover.down, s.cover.chalk5);
        machine.setBar(s.bar.open, s.bar.said, s.bar.set);
        const marks = s.board.shown ? s.board.marks : 0;
        rafi.setMarks(marks, nowS(), liveMarks);
        if (rafi.marksDrawn() === marks) machine.setNumber(s.board.shown ? s.board.number : null, s.board.glow);
        rafi.ready(COUNTING.has(s.phase) && s.phase !== 'thanks' && s.phase !== 'jolt' && s.phase !== 'gust', nowS());
        lastSnapshot = s;
    }

    rafi.onStroke((e) => {
        const s = lastSnapshot;
        if (e.at === 'touch') clip(e.mark === 5 || e.mark === 10 ? SOUND_URLS.chalkCross : pick(SOUND_URLS.chalkMark), 0.45);
        if (e.at === 'lift' && s) machine.setNumber(s.board.shown ? Math.min(s.board.number, rafi.marksDrawn()) : null, s.board.glow);
    });

    // ---------- the stage: each lesson event, shown and played
    function play(e: LessonEvent): void {
        const now = nowS();
        const f = e as unknown as Record<string, unknown>;
        switch (e.type) {
            case 'say': {
                const line = String(f['line']);
                void shell.captions.say(line, numberValues(f['n'] as number | null)).catch(() => undefined);
                if (f['speaker'] === 'rafi') rafi.face(childPos());
                break;
            }
            case 'say-pause': shell.captions.speaker.clear(); break;
            case 'say-resume': void shell.captions.say(String(f['line'])).catch(() => undefined); break;
            case 'chime': {
                const n = Number(f['n']);
                const url = SOUND_URLS.chimes[Math.min(10, Math.max(1, n)) - 1];
                clip(url, f['hollow'] ? 0.45 : f['muffled'] ? 0.55 : 1);
                break;
            }
            case 'land': {
                if (now - lastLand > 0.05) clip(pick(SOUND_URLS.land), 0.75);
                lastLand = now;
                break;
            }
            case 'hop': {
                const arrive = Number(f['arrives_at']) / 1000;
                const back = f['back_at'] === null || f['back_at'] === undefined ? null : Number(f['back_at']) / 1000;
                gearlings.hop(String(f['id']), (f['perch'] as number | null) ?? null, Number(f['n']), now, arrive, back, String(f['outcome']));
                const model = GEARLING_MODELS[String(f['id'])];
                if (model === 'boing') clip(pick(SOUND_URLS.springs), 0.63);
                break;
            }
            case 'hop-down': {
                const id = String(f['id']);
                const s = lastSnapshot;
                const fence = (s?.fence ?? []) as readonly string[];
                const line = (s?.line ?? []) as readonly string[];
                const to = f['to'] === 'fence' ? FENCE[Math.max(0, fence.indexOf(id)) % FENCE.length]! : lineSpot(Math.max(0, line.indexOf(id)), Math.max(1, line.length));
                gearlings.hopDown(id, now, to);
                break;
            }
            case 'bell-say': machine.ringBell(Number(f['n']), now); break;
            case 'ring': {
                const p = Number(f['perch']);
                machine.ringBell(p, now);
                break;
            }
            case 'bar': if (f['pulled']) machine.pull(now); break;
            case 'bell-of-ten': if (f['once'] || f['plates_light_in_order']) clip(SOUND_URLS.bellTen, 1); break;
            case 'cheer': rafi.cheer(now); for (const id of Object.keys(GEARLING_MODELS)) gearlings.habit(id, now, HABITS[id] ?? []); break;
            case 'cover': if (f['chalked_now']) clip(SOUND_URLS.chalkCanvas, 0.5); break;
            case 'glint': gearlings.glint(String(f['id']), !!f['on']); break;
            case 'chirp': {
                const id = String(f['id']);
                const model = GEARLING_MODELS[id];
                if (model) clip(SOUND_URLS.chirp[model], f['muffled'] ? 0.3 : 0.55);
                if (f['why'] === 'hello' || f['why'] === 'landed') gearlings.habit(id, now, HABITS[id] ?? []);
                break;
            }
            case 'wiggle': gearlings.habit(String(f['id']), now, HABITS[String(f['id'])] ?? []); break;
            case 'tassel': tasselDoes(f, now); break;
            case 'help': case 'help-target': {
                const t = (f['target'] as string | undefined) ?? null;
                if (t) { helpTarget = t; hoverAt(t, now, 6); }
                break;
            }
            case 'help-end': helpTarget = null; tasselMode = { kind: 'shoulder' }; break;
            case 'scaffold': {
                const what = (f['what'] as string[] | undefined) ?? [];
                const keys = what.filter((w) => w.startsWith('key.')).map((w) => Number(w.slice(4))).filter((n) => n > 0);
                machine.setKeyOutlines(f['on'] === false ? [] : keys);
                break;
            }
            case 'camera': if (f['what'] === 'frame-roost') frameRoostUntil = now + Number(f['max_ms'] ?? 3000) / 1000; break;
            case 'sound-prompt': showSoundPrompt(true); break;
            case 'gust': case 'windmill': {
                clip(SOUND_URLS.windGusts, 0.8);
                grass.wind.jolt({ at: now, x: -86, z: -48 });
                if (f['what'] === 'lurch') tassel.flick();
                break;
            }
            case 'rafi': rafi.greet(now); break;
            default: break;
        }
    }

    function tasselDoes(f: Record<string, unknown>, now: number): void {
        const what = String(f['do']);
        if (what === 'offer') { tassel.flick(); clip(SOUND_URLS.helpOffer, 1.3); }
        else if (what === 'offer-taken') tassel.wiggle();
        else if (what === 'knot') tassel.wiggle();
        else if (what === 'mime') { tassel.wiggle(); hoverAt('perch.' + String(nextEmpty() ?? 4), now, 3); }
        else if (what === 'point' && typeof f['target'] === 'string') hoverAt(String(f['target']), now, 5);
        else if (what === 'point-way' || what === 'tail-point') {
            const goal = String(f['goal'] ?? f['toward'] ?? 'roost');
            const at = goalPoint(goal);
            if (at) {
                const fwd = camera.forward;
                tassel.showTheWay(at, { viewDir: [fwd.x, fwd.y, fwd.z], aheadWithinDeg: 30, dartMetres: 0.25 });
                const p = childPos();
                grass.ripple({ from: [p[0], p[2]] as never, to: [at[0], at[2]] as never });
            }
        } else if (what === 'tail-whip') tassel.flick();
    }

    function nextEmpty(): number | null {
        const s = lastSnapshot;
        if (!s) return null;
        const p = s.perches.find((x) => !x.gearling);
        return p ? p.perch : null;
    }

    /** Where a help target is (perch.N, gearling.NN, board, cover.5, bell.N, bar, row.top). */
    function targetPoint(t: string): V3 | null {
        const m = /^perch\.(\d+)$/.exec(t);
        if (m) { const p = perchTop(Number(m[1])); return [p[0], p[1] + 0.35, p[2] + 0.1]; }
        if (t.startsWith('gearling.')) { const g = gearlings.middle(t); return [g[0], g[1] + 0.3, g[2]]; }
        if (t === 'board') { const a = scene.numberArea.pos; return [a[0], a[1] + 0.25, a[2] + 0.2]; }
        if (t === 'row.top') return [0, 1.6, 0.1];
        const mp = machine.tapPoint(t);
        return mp ? [mp[0], mp[1] + 0.2, mp[2] + 0.15] : null;
    }

    function goalPoint(goal: string): V3 | null {
        if (goal === 'roost') return [ROOST_FRONT[0], 1.0, ROOST_FRONT[2]];
        if (goal === 'roof') return [-20.37, 1.2, -2.6];
        if (goal === 'barrel') { const b = sim.barrel!.pos; return [b[0], b[1] + 0.6, b[2]]; }
        if (goal === 'long-grass') return [0, 0.6, -19.5];
        return null;
    }

    function hoverAt(t: string, now: number, seconds: number): void {
        const at = targetPoint(t);
        if (!at) return;
        tasselMode = { kind: 'hover', at, until: now + seconds };
        tassel.lookAt(at);
    }

    function showSoundPrompt(on: boolean): void {
        if (on && !shell.sound.off()) on = false;
        if (on && !soundPrompt) {
            soundPrompt = document.createElement('div');
            soundPrompt.className = 'aw-roost-sound-prompt';
            soundPrompt.setAttribute('role', 'img');
            soundPrompt.setAttribute('aria-label', 'Turn the sound on');
            soundPrompt.innerHTML = '<svg viewBox="0 0 48 48" width="88" height="88"><path d="M9 19h7l9-7v24l-9-7H9z" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" d="M30 18c2.6 3.4 2.6 8.6 0 12M34.5 14c4.8 5.8 4.8 14.2 0 20"/></svg>';
            Object.assign(soundPrompt.style, { position: 'fixed', top: '18px', left: '50%', transform: 'translateX(-50%)', padding: '10px 18px', borderRadius: '18px', background: 'rgba(255,250,236,0.92)', color: '#2b2a26', zIndex: '30', pointerEvents: 'none', boxShadow: '0 4px 14px rgba(0,0,0,0.25)' });
            document.body.appendChild(soundPrompt);
        }
        if (soundPrompt) soundPrompt.style.display = on ? 'block' : 'none';
    }

    // ---------- the input: keys, mouse, touch and a controller (input.ts)
    const input: RoostInput = makeInput({
        canvas: app.graphicsDevice.canvas as HTMLCanvasElement,
        active: () => active && !shell.clock.paused,
        camera,
        tap: (x, y) => tapAt(x, y),
        tassel: () => { const h = hook; if (h) { h.lesson.touch('tassel', whereNow() as never); afterEvents(); } },
        touchables: () => touchablesOnScreen(),
        press: (id) => press(id)
    });

    function touchablesOnScreen(): Array<{ id: string; at: V3 }> {
        const h = hook;
        if (!h) return [];
        const out: Array<{ id: string; at: V3 }> = [];
        for (const t of h.lesson.touchables()) {
            const at = tapPoint(t.id);
            if (at) out.push({ id: t.id, at });
        }
        return out;
    }

    function tapPoint(id: string): V3 | null {
        if (id.startsWith('gearling.')) return gearlings.middle(id);
        if (id === 'board') return scene.numberArea.pos.slice() as V3;
        if (id === 'tassel') { const p = tassel.entity.findByName('tassel')?.getPosition(); return p ? [p.x, p.y, p.z] : null; }
        const m = /^bell\.(\d+)$/.exec(id);
        if (m) { const b = BELLS[Number(m[1]) - 1]; return b ? [b[0], b[1] + 0.12, b[2]] : null; }
        return machine.tapPoint(id);
    }

    function press(id: string): void {
        const h = hook;
        if (!h) return;
        h.lesson.touch(id, whereNow() as never);
        afterEvents();
    }

    /** A tap or click at a point of the picture: a thing the lesson can be tapped on, else Tassel, else the world. */
    function tapAt(x: number, y: number): boolean {
        const h = hook;
        if (!h) return false;
        const cam = camera.camera!;
        let best: { id: string; d: number } | null = null;
        const R = Math.max(40, Math.min(window.innerWidth, window.innerHeight) * 0.045);
        for (const t of touchablesOnScreen()) {
            const s = cam.worldToScreen(new Vec3(t.at[0], t.at[1], t.at[2]));
            if (s.z <= 0) continue;
            const d = Math.hypot(s.x - x, s.y - y);
            if (d <= R && (!best || d < best.d)) best = { id: t.id, d };
        }
        if (best) { press(best.id); return true; }
        const tp = tapPoint('tassel');
        if (tp) {
            const s = cam.worldToScreen(new Vec3(tp[0], tp[1], tp[2]));
            if (s.z > 0 && Math.hypot(s.x - x, s.y - y) < R) { input.tasselPressed(); return true; }
        }
        // the world: walk there, climb the trellis, push the barrel
        const from = cam.screenToWorld(x, y, cam.nearClip);
        const to = cam.screenToWorld(x, y, 200);
        const hit = sim.w.ray([from.x, from.y, from.z], [to.x, to.y, to.z], CAM_MASK | (G['BARREL'] ?? 0) | (G['THIN'] ?? 0));
        if (!hit.hit) return false;
        const tag = sim.w.tagOf(hit.id);
        const kind = tag === 'barrel' && !tipped ? 'barrel' : tag === 'trellis' || tag === 'trellis-rail' ? 'trellis' : 'ground';
        pendingClick = { kind, point: hit.point };
        return true;
    }
    let pendingClick: { kind: 'ground' | 'barrel' | 'trellis'; point: V3 } | null = null;
    /** A walk held by a check (window.__game.roost.hold): a world direction, as keys would give. */
    let held: { dir: V3; run: boolean } | null = null;
    let jumpAsked = false;

    /** The movement proof's player walks a clicked route but has no jump for the plank gap's link: within reach of the
     *  gap it runs, and jumps where the boards end (as the grey box's bot does: run at the edge, jump at the last moment). */
    const GAP_RUN = 3.5;
    function gapHelper(): void {
        const pl = moves.player;
        const r = pl.route as unknown as { state: string; corners?: Array<{ x: number; z: number; act: string }> } | null;
        if (!r || r.state !== 'walk' || !r.corners) { if (pl.speedOverride === GAP_RUN) pl.speedOverride = null; return; }
        const p = sim.ch.pos;
        for (let k = 1; k < r.corners.length; k++) {
            const c = r.corners[k]!;
            if (c.act !== 'jump') continue;
            const a = r.corners[k - 1]!;
            const span = Math.hypot(c.x - a.x, c.z - a.z);
            const toA = Math.hypot(p[0] - a.x, p[2] - a.z), toC = Math.hypot(p[0] - c.x, p[2] - c.z);
            if (toC < span + 0.35 && toA < 3.2 && toC > 0.35) {
                pl.speedOverride = GAP_RUN;
                if (sim.ch.mode === 'ground') {
                    const dx = (c.x - a.x) / (span || 1), dz = (c.z - a.z) / (span || 1);
                    const ahead: V3 = [p[0] + dx * 0.42, p[1] + 0.2, p[2] + dz * 0.42];
                    const g = sim.w.ray(ahead, [ahead[0], ahead[1] - 0.8, ahead[2]], (G['STATIC'] ?? 1) | (G['DOCK'] ?? 0));
                    if (!g.hit) pl.jump();
                }
                return;
            }
        }
        if (pl.speedOverride === GAP_RUN) pl.speedOverride = null;
    }

    // ---------- the barrel: pushed far enough, it tips over away from the child and Nugget rolls out (pieces.md
    // prop.barrel: "pushing it over and Nugget rolling out are code")
    let tip: { start: number; pivot: V3; axis: V3; pos0: V3; dir: V3 } | null = null;
    let tipped = false;
    const TIP_S = 0.75;
    const yawQ = new Quat().setFromEulerAngles(0, -90, 0);
    function tipPose(theta: number, t: NonNullable<typeof tip>): { pos: V3; rot: Quat } {
        const q = new Quat().setFromAxisAngle(new Vec3(t.axis[0], t.axis[1], t.axis[2]), theta);
        const off = new Vec3(t.pos0[0] - t.pivot[0], t.pos0[1] - t.pivot[1], t.pos0[2] - t.pivot[2]);
        q.transformVector(off, off);
        return { pos: [t.pivot[0] + off.x, t.pivot[1] + off.y, t.pivot[2] + off.z], rot: q };
    }
    function startTip(now: number): void {
        const b = sim.barrel!;
        const p = childPos();
        let dx = b.pos[0] - p[0], dz = b.pos[2] - p[2];
        const l = Math.hypot(dx, dz) || 1;
        dx /= l; dz /= l;
        tip = { start: now, pivot: [b.pos[0] + dx * 0.4, b.pos[1], b.pos[2] + dz * 0.4], axis: [dz, 0, -dx], pos0: b.pos.slice() as V3, dir: [dx, 0, dz] };
    }
    function updateTip(now: number): void {
        if (!tip) return;
        const u = Math.min(1, (now - tip.start) / TIP_S);
        // falling over: slow to start, fast at the end, a small settle
        const theta = (Math.PI / 2) * (u * u) + (u >= 1 ? 0 : 0);
        const pose = tipPose(theta, tip);
        scene.barrel.setPosition(pose.pos[0], pose.pos[1], pose.pos[2]);
        scene.barrel.setRotation(new Quat().mul2(pose.rot, yawQ));
        if (u >= 1) {
            const b = sim.barrel! as unknown as { pos: V3; rot: [number, number, number, number]; id: number; w: { setPose(id: number, pos: V3, rot: [number, number, number, number]): void } };
            b.pos = pose.pos;
            b.rot = [pose.rot.x, pose.rot.y, pose.rot.z, pose.rot.w];
            b.w.setPose(b.id, b.pos, b.rot);
            // Nugget rolls out of the mouth, along the way the barrel fell
            const out: V3 = [tip.pivot[0] + tip.dir[0] * 1.45, tip.pivot[1], tip.pivot[2] + tip.dir[2] * 1.45];
            gearlings.setFound('gearling.06', out, (Math.atan2(-tip.dir[0], -tip.dir[2]) * 180) / Math.PI);
            gearlings.hopDown('gearling.06', now, out);
            clip(SOUND_URLS.nuggetBoom, 0.7);
            const model = GEARLING_MODELS['gearling.06'];
            if (model) clip(SOUND_URLS.chirp[model], 0.6);
            nuggetOut = true;
            tipped = true;
            tip = null;
        }
    }

    function afterEvents(): void {
        const h = hook;
        if (!h) return;
        follow(h.lesson.snapshot());
    }

    // ---------- Copy A's closing card, a few seconds after Rafi's thanks
    const endCard = mountEndCard({
        say: (id, text) => shell.sound.sayWord(id, text),
        explore: () => { endDismissed = true; },
        title: () => { endDismissed = true; void shell.places.go('start').catch(() => undefined); }
    });
    let doneAt: number | null = null;
    let endDismissed = false;

    // ---------- each frame of the roost
    function frame(dt: number): void {
        const h = hook;
        if (!h) return;
        const now = nowS();
        // the physics, on its fixed step, with the player's controls
        acc += Math.min(dt, 0.1);
        let steps = 0;
        while (acc >= STEP && steps < 6) {
            const c = input.controls(camera);
            if (pendingClick) { moves.player.click({ ...pendingClick, frame: 'world' }); pendingClick = null; }
            if (held) moves.player.setKeys(held.dir, held.run);
            else if (c.keys !== undefined) moves.player.setKeys(c.keys, c.run);
            if (c.jump || jumpAsked) { moves.player.jump(); jumpAsked = false; }
            gapHelper();
            moves.step();
            acc -= STEP;
            steps++;
        }
        if (steps === 6) acc = 0;
        const drawn = moves.drawn(sim.t - STEP + Math.min(acc, STEP));
        const ch = sim.ch;
        const p = childPos();
        const speed = Math.hypot(ch.vel[0], ch.vel[2]);

        // falls: off the island's edge, Tassel's thread lifts the child back to the last safe ground within 2 seconds
        if (ch.mode === 'ground' && !ch.task && p[1] > -0.6 && ch.pos[1] < 4.5) {
            if (now - safeAt > 1) {
                safeAt = now;
                lastSafe = { pos: p, yaw: ch.yaw };
                shell.save.markSafeSpot({ place: ROOST_PLACE, x: p[0], y: p[1], z: p[2], yaw: ch.yaw });
            }
        }
        if (ch.mode === 'air' && p[1] < -1.5) fallingSince ??= now;
        else if (ch.mode !== 'air') fallingSince = null;
        if (fallingSince !== null && now - fallingSince > 0.6) {
            fallingSince = null;
            moves.place([lastSafe.pos[0], lastSafe.pos[1] + 0.05, lastSafe.pos[2]], lastSafe.yaw);
            camTarget = null;
            tassel.wiggle();
        }

        // the world's reports to the lesson
        const dRoost = d2(p, ROOST_FRONT);
        if (!calledOver && h.lesson.snapshot().phase === 'before') {
            calledOver = true;
            void shell.captions.say('rafi.roost.call.01').catch(() => undefined);
        }
        if (!reached && dRoost < 6) { reached = true; h.lesson.reachRoost(); rafi.greet(now); }
        if (reached) {
            if (!away && dRoost > 6.5) { away = true; h.lesson.walkAway(); }
            else if (away && dRoost < 5.5) { away = false; h.lesson.walkBack(); }
        }
        const quiet = { jump: ch.mode === 'air', climb: ch.task?.kind === 'climb', push: ch.task?.kind === 'push', carry: false, fall: fallingSince !== null };
        for (const [k, v] of Object.entries(quiet)) if (lastQuiet[k] !== v) { h.lesson.setQuiet(k as never, v); lastQuiet = { ...lastQuiet, [k]: v }; }
        const snap0 = lastSnapshot ?? h.lesson.snapshot();
        // runaways found: walked near (the grass, the roof), or rolled out of the pushed barrel
        for (const v of gearlings.views.values()) {
            if (v.where !== 'lost' || followNotified.has(v.id)) continue;
            if (snap0.phase === 'before' || snap0.phase.startsWith('dawn')) continue;
            if (v.id === 'gearling.06') {
                const moved = d2(sim.barrel!.pos, barrelStart);
                if (!nuggetOut && !tip && moved > 0.3 && !ch.task) startTip(now);
                if (nuggetOut && !tip && d2(p, v.pos) < 2.2) { followNotified.add(v.id); h.lesson.follow(v.id); h.lesson.progress(); }
                continue;
            }
            const near = Math.hypot(p[0] - v.pos[0], (p[1] - v.pos[1]) * 2, p[2] - v.pos[2]) < 1.7;
            if (near) {
                followNotified.add(v.id);
                h.lesson.follow(v.id);
                h.lesson.progress();
                grass.part(v.pos[0], v.pos[2], 1.5, 2.5);
                const model = GEARLING_MODELS[v.id];
                if (model) clip(SOUND_URLS.chirp[model], 0.6);
            }
        }
        if (gearlings.followers().length > 0 && dRoost < 3 && now - lastArriveAt > 1) { lastArriveAt = now; h.lesson.arrive(); }
        if (p[1] > 3 && now - lastProgress > 5) { lastProgress = now; h.lesson.progress(); }

        // the lesson on the game clock, then everything it says is shown
        h.frame();
        const snap = h.lesson.snapshot();
        follow(snap);
        if (snap.phase === 'finding') for (const id of followNotified) if (!(snap.following as readonly string[]).includes(id) && snap.gearlings.find((g) => g.id === id)?.where === 'lost') followNotified.delete(id);
        showSoundPrompt(shell.sound.off() && (snap.phase === 'before' || snap.phase === 'dawn-count' || snap.phase === 'finding'));
        if (snap.phase === 'done') {
            doneAt ??= now;
            if (!endDismissed && !endCard.shown() && now - doneAt > 4 && !snap.speech) endCard.show();
        }

        // the characters
        updateTip(now);
        if (!tip && !tipped) { const b = sim.barrel!.pos; scene.barrel.setPosition(b[0], b[1], b[2]); }
        boy.update(now, ch, drawn);
        childPusher.move(p[0], p[2], ch.mode === 'air' ? 0.5 : 0);
        gearlings.update(now, Math.min(dt, 0.1), { pos: drawn.pos, yaw: drawn.yaw, speed }, (x, z, fromY) => {
            const r = sim.w.ray([x, fromY + 0.6, z], [x, fromY - 6, z], (G['STATIC'] ?? 1) | (G['DOCK'] ?? 0));
            return r.hit ? r.point[1] : null;
        });
        for (const [id, pusher] of gearlingPushers) {
            const v = gearlings.views.get(id)!;
            if (v.where === 'perch') pusher.stop();
            else pusher.move(v.pos[0], v.pos[2], 0);
        }
        rafi.face(snap.speech?.speaker === 'rafi' ? p : null);
        rafi.update(now, Math.min(dt, 0.1));

        // Tassel: beside the child's shoulder, or hovering at what it's showing
        if (tasselMode.kind === 'hover' && now > tasselMode.until) { tasselMode = { kind: 'shoulder' }; tassel.lookAt(null); }
        const fwdYaw = (drawn.yaw * Math.PI) / 180;
        const shoulder: V3 = [drawn.pos[0] + Math.cos(fwdYaw) * 0.45 - Math.sin(fwdYaw) * 0.15, drawn.pos[1] + 1.32 + Math.sin(now * 1.7) * 0.03, drawn.pos[2] - Math.sin(fwdYaw) * 0.45 - Math.cos(fwdYaw) * 0.15];
        tassel.moveTo(tasselMode.kind === 'hover' ? tasselMode.at : shoulder);
        const w = grass.wind.at(now, p[0], p[2]);
        tassel.setWind([w.dirX * w.strength * 3, 0, w.dirZ * w.strength * 3]);
        tassel.update(Math.min(dt, 0.1));

        machine.update(now);
        grass.update(camera.getPosition(), now);

        // the camera: behind and above the child; near the roost while a count is on, the view of the whole roost
        // the camera's target eased with a critically damped spring (about 0.4 s): the child's sharp turns and stops
        // reach the picture as glides, never as jolts (the build-checks skill's shake bar)
        // Every spring here (and the follow camera's own) is stepped at most 1/60 s at a time: a long frame (the shell
        // allows up to 100 ms after a hitch) would otherwise make a stiff spring overshoot and fly off.
        const cdt = Math.min(dt, 0.1);
        const subs = Math.max(1, Math.ceil(cdt / (1 / 60) - 1e-6));
        const sdt = cdt / subs;
        if (!camTarget) { camTarget = drawn.camPos.slice() as V3; camVel = [0, 0, 0]; }
        const wC = 9;
        const drag = input.drag();
        let followPose: CameraPose | null = null;
        for (let n = 0; n < subs; n++) {
            for (let k = 0; k < 3; k++) {
                const x = camTarget[k]! - drawn.camPos[k]!;
                camVel[k] = camVel[k]! + (-2 * wC * camVel[k]! - wC * wC * x) * sdt;
                camTarget[k] = camTarget[k]! + camVel[k]! * sdt;
            }
            if (Math.hypot(camTarget[0] - drawn.camPos[0], camTarget[2] - drawn.camPos[2]) > 2.5) { camTarget = drawn.camPos.slice() as V3; camVel = [0, 0, 0]; }
            followPose = moves.cameraFor(sdt, { ...drawn, camPos: camTarget }, n === 0 ? drag : {}, ch.task?.kind === 'push' ? sim.barrel!.centre() : null);
        }
        const inFront = p[2] > 0.3 && Math.abs(p[0] - 0.8) < 4.6;
        const counting = (COUNTING.has(snap.phase) || snap.phase === 'done') && dRoost < 5.5 && inFront && speed < 0.25 && !input.walking();
        const wantRoost = now < frameRoostUntil || counting ? 1 : 0;
        if (input.walking()) frameRoostUntil = -1;
        // a glide that starts and ends at rest (smootherstep over a fixed time): about 1.3 s into the roost's view,
        // 0.9 s back behind the child when they walk; a change of mind mid-glide starts a new glide from where it is
        if (wantRoost !== viewGlide.to) {
            viewGlide = { from: roostView, to: wantRoost, at: now, seconds: (wantRoost > roostView ? 1.3 : 0.9) * Math.max(0.35, Math.abs(wantRoost - roostView)) };
        }
        const u = Math.min(1, Math.max(0, (now - viewGlide.at) / viewGlide.seconds));
        roostView = viewGlide.from + (viewGlide.to - viewGlide.from) * u * u * u * (u * (u * 6 - 15) + 10);
        // the way in (the plank gap, the crates, the bank between walls): seen side-on from above, the way a
        // course like it is shown, so the walls never squeeze the camera against the child
        const onWayIn = p[0] > 6.4 && p[0] < 25.2 && p[2] > 10.2 && p[2] < 15.9 && p[1] < 2.6;
        const wantRail = onWayIn ? 1 : 0;
        if (wantRail !== railGlide.to) railGlide = { from: railView, to: wantRail, at: now, seconds: 2.0 * Math.max(0.35, Math.abs(wantRail - railView)) };
        const ur = Math.min(1, Math.max(0, (now - railGlide.at) / railGlide.seconds));
        railView = railGlide.from + (railGlide.to - railGlide.from) * ur * ur * ur * (ur * (ur * 6 - 15) + 10);
        const rx = Math.min(24.5, Math.max(8.5, p[0] + 1.2));
        const rail: CameraPose = { pos: [rx, 4.1, 18.9], look: [rx - 0.5, 0.75, 13.0], fov: 50, yaw: 0, pitch: 0 };
        for (let n = 0; n < subs; n++) placeCamera(followPose!, roostView, rail, railView, sdt);
    }

    let camTarget: V3 | null = null;
    let camVel: V3 = [0, 0, 0];
    /** A check's own camera (window.__game.roost.look): pictures of one thing up close; null gives the game its camera back. */
    let lookOverride: { pos: V3; look: V3; fov: number } | null = null;
    const mix3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    let shot: { pos: V3; look: V3; vp: V3; vl: V3 } | null = null;
    function placeCamera(f: CameraPose, k: number, rail: CameraPose, kr: number, dt: number): void {
        if (lookOverride) {
            camera.setPosition(lookOverride.pos[0], lookOverride.pos[1], lookOverride.pos[2]);
            camera.lookAt(lookOverride.look[0], lookOverride.look[1], lookOverride.look[2]);
            camera.camera!.fov = lookOverride.fov;
            shot = null;
            return;
        }
        let pos = mix3(f.pos, rail.pos, kr), look = mix3(f.look, rail.look, kr);
        let fov = f.fov + (rail.fov - f.fov) * kr;
        pos = mix3(pos, ROOST_VIEW.pos, k);
        look = mix3(look, ROOST_VIEW.look, k);
        fov = fov + (ROOST_VIEW.fov - fov) * k;
        // the last step: the camera eases onto that pose (critically damped), so a collision's pull-in or a quick
        // swing reaches the picture as a glide; a jump of more than 4 m (a reload, the way back to safe ground) cuts
        if (!shot || Math.hypot(shot.pos[0] - pos[0], shot.pos[1] - pos[1], shot.pos[2] - pos[2]) > 4) shot = { pos: pos.slice() as V3, look: look.slice() as V3, vp: [0, 0, 0], vl: [0, 0, 0] };
        const wp = 7.5, wl = 9;
        for (let i = 0; i < 3; i++) {
            shot.vp[i] = shot.vp[i]! + (-2 * wp * shot.vp[i]! - wp * wp * (shot.pos[i]! - pos[i]!)) * dt;
            shot.pos[i] = shot.pos[i]! + shot.vp[i]! * dt;
            shot.vl[i] = shot.vl[i]! + (-2 * wl * shot.vl[i]! - wl * wl * (shot.look[i]! - look[i]!)) * dt;
            shot.look[i] = shot.look[i]! + shot.vl[i]! * dt;
        }
        camera.setPosition(shot.pos[0], shot.pos[1], shot.pos[2]);
        camera.lookAt(shot.look[0], shot.look[1], shot.look[2]);
        camera.camera!.fov = fov;
    }

    app.on('update', (dt: number) => {
        if (!active) return;
        try { frame(dt); } catch (err) { shell.onError(`roost: ${err instanceof Error ? err.stack ?? err.message : String(err)}`); }
    });

    // ---------- the place
    function enter(): void {
        root.enabled = true;
        sky?.show();
        sky?.setTimeOfDay(1);
        camera.camera!.nearClip = 0.05;
        // where the save says, else the start of the path up from the dock
        const spot = shell.save.safeSpot();
        if (spot && spot.place === ROOST_PLACE) moves.place([spot.x, spot.y + 0.02, spot.z], spot.yaw);
        else moves.place([START.pos[0], START.pos[1] + 0.02, START.pos[2]], START.yaw);
        lastSafe = { pos: childPos(), yaw: sim.ch.yaw };
        acc = 0;
        camTarget = null;
        reached = false; away = false; calledOver = false; nuggetOut = false; followNotified = new Set(); lastQuiet = {};
        doneAt = null; endDismissed = false;
        hook = hookUpRoost(shell, { play }, { bank, places, seed: 'roost' });
        const s = hook.lesson.snapshot();
        // a Gearling found before closing goes back to where it was found (the lesson saves followers as lost)
        showState(s);
        if (s.phase !== 'before') { reached = d2(childPos(), ROOST_FRONT) < 6; calledOver = true; }
        if (s.found.includes('barrel' as never)) nuggetOut = true;
        tassel.place([childPos()[0] + 0.4, childPos()[1] + 1.3, childPos()[2]]);
        lastSnapshot = s;
        ambience.length = 0;
        if (!shell.sound.off()) {
            soundLog.push({ t: shell.clock.now, url: SOUND_URLS.windMeadow, gain: 0.35, loop: true, kind: 'sound' });
            void shell.sound.clip(SOUND_URLS.windMeadow, 'sound', { gain: 0.35, loop: true }).then((hnd) => { ambience.push(hnd as never); }).catch(() => undefined);
        }
        active = true;
    }
    function leave(): void {
        active = false;
        endCard.hide();
        root.enabled = false;
        sky?.hide();
        for (const a of ambience) a?.cancel?.();
        ambience.length = 0;
        showSoundPrompt(false);
        shell.captions.speaker.clear();
        hook = null;
    }
    shell.places.add({ id: ROOST_PLACE, enter, leave });
    shell.startNote(words('copy-a.note'));
    shell.safeSpots.onReturn((spot) => {
        moves.place([spot.x, spot.y + 0.02, spot.z], spot.yaw);
        camTarget = null;
    });
    shell.grownUpFacts(() => {
        const h = hook;
        if (!h) return [];
        try { return factsFor(h.lesson); } catch { return []; }
    });
    shell.events.on('new-player', () => { /* the next enter reads the fresh save */ });

    // ---------- test hooks: window.__game.roost
    shell.hook('roost', {
        state: () => {
            const h = hook;
            return h ? { snapshot: h.lesson.snapshot(), child: { pos: childPos(), mode: sim.ch.mode, task: sim.ch.task?.kind ?? null }, boy: boy.clip(), marks: rafi.marksDrawn(), followers: gearlings.followers(), nuggetOut, tipped, endCard: endCard.shown() } : null;
        },
        touchables: () => touchablesOnScreen().map((t) => ({ ...t, screen: (() => { const s = camera.camera!.worldToScreen(new Vec3(t.at[0], t.at[1], t.at[2])); return { x: s.x, y: s.y, z: s.z }; })() })),
        press: (id: string) => press(id),
        tap: (x: number, y: number) => tapAt(x, y),
        walkTo: (x: number, y: number, z: number) => { pendingClick = { kind: 'ground', point: [x, y, z] }; return true; },
        hold: (dx: number, dz: number, run = false) => { held = dx || dz ? { dir: [dx, 0, dz], run } : null; if (!held) moves.player.setKeys(null, false); return true; },
        jump: () => { jumpAsked = true; return true; },
        clickTrellis: () => { pendingClick = { kind: 'trellis', point: [-20.79, 1.5, -2.6] }; return true; },
        clickBarrel: () => { const b = sim.barrel!.pos; pendingClick = { kind: 'barrel', point: [b[0], b[1] + 0.5, b[2]] }; return true; },
        place: (x: number, y: number, z: number, yaw = 0) => { moves.place([x, y + 0.02, z], yaw); camTarget = null; return true; },
        tassel: () => input.tasselPressed(),
        screenOf: (x: number, y: number, z: number) => { const s = camera.camera!.worldToScreen(new Vec3(x, y, z)); return { x: s.x, y: s.y, z: s.z }; },
        gearling: (id: string) => { const v = gearlings.views.get(id); return v ? { pos: v.pos, where: v.where } : null; },
        barrel: () => sim.barrel!.pos.slice(),
        record: () => hook?.lesson.record() ?? null,
        route: () => moves.player.route ? { state: moves.player.route.state } : null,
        soundLog: () => soundLog.slice(),
        look: (pos: V3 | null, look?: V3, fov = 40) => { lookOverride = pos && look ? { pos, look, fov } : null; return true; },
        /** Clicked routes at a run (a player holding Shift as they click), until a key is pressed. */
        runRoutes: (on: boolean) => { moves.player.running = on; return true; },
        grass: () => ({ stats: grass.stats(), ground: gd ? { box: (() => { let a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (let i = 0; i < gd.positions.length; i += 3) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k]!, gd.positions[i + k]!); b[k] = Math.max(b[k]!, gd.positions[i + k]!); } return [a, b]; })(), sample: [grassAmount(0, -20), grassAmount(-10, 5), grassAmount(10, -5)], vertices: gd.amounts.length, long: Array.from(gd.amounts).filter((a) => a > 0.9).length, lawn: Array.from(gd.amounts).filter((a) => a > 0.3 && a <= 0.9).length } : null, root: grass.root.enabled, parent: grass.root.parent?.name ?? null })
    });

    void Color; void Quat;
    return { lesson: () => hook?.lesson ?? null };
}

/** Plain facts for the grown-up page: what the child did and the help used (never speed or scores). */
function factsFor(lesson: RoostLesson): string[] {
    const r = lesson.record();
    const out: string[] = [];
    const f = r.facts;
    if (f.dawn?.told) out.push(`At the start, the child counted Rafi's Gearlings and told him ${f.dawn.told}.`);
    if (f.trips.length) out.push(`Brought ${f.trips.reduce((a, t) => a + t.count, 0)} runaway Gearlings home in ${f.trips.length} trip${f.trips.length === 1 ? '' : 's'}.`);
    const alone = f.turns.filter((t) => t.mode === 'alone').length;
    if (f.turns.length) out.push(`Counted on from Rafi's number ${f.turns.length} time${f.turns.length === 1 ? '' : 's'}, ${alone} without help.`);
    if (f.ten) out.push(`Counted all ten${f.ten.tries > 1 ? ` after ${f.ten.tries} tries` : ''}.`);
    if (f.check) out.push(`At the check, the first answer was ${f.check.first ?? 'not given yet'}${f.check.tries > 1 ? `, then tried again (${f.check.tries} tries in all)` : ''}.`);
    for (const h of f.help) out.push(`Help used: ${h.step} while ${h.context}, ${h.times} time${h.times === 1 ? '' : 's'}.`);
    return out;
}
