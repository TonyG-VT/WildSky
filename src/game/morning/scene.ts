import type { Entity } from 'playcanvas';
import { driveCue, followerTrail, machine, roster, savedStrikes, type HavenStage, type Machine, type MorningEntry, type StoryMode, type Follower } from './story.ts';
import { castStandIn, gearling, shapes } from './props.ts';
import { Gearling, loadContainer, type Rig } from '../../actors/gearlings/gearling.js';
import { animate } from '../../actors/gearlings/motion.ts';
import bounds from '../../actors/gearlings/shell-bounds.json';
import { sayStory, tasselButton } from '../../ui/story-controls.ts';
import type { Sky } from '../../world/sky/sky.ts';
import type { Shell } from '../shell.ts';
import { checkpointBelongsToPlayer } from '../../core/fresh-player.ts';
import { getNextPlace, hasArrived, onNextPlaceChange, setNextPlace, type NextPlace } from '../../core/next-place.ts';
import { StaleSaveError } from '../../core/save.ts';
import { mapStepCuts } from '../../core/small-map-math.ts';
import { createSmallMap } from '../../ui/small-map.ts';
import { DRAG_THRESHOLD, type UseTarget } from './action-button.ts';
import { createArrival, createStarHold } from './arrival.ts';
import { destinationOf, destinationRules } from './destination.ts';
import { route, stops, weightPlaces, type Stop } from './route.ts';
import { playMorning, type Morning, type Checkpoint, type Action } from './play.ts';
import type { Ledger, VisitId } from './adapter.ts';
import { createMorningExit, notifyMorningFinish } from './finish.ts';
import { joinShadows, type Haven } from './haven.ts';
import { workshop } from './workshop.ts';
import words from './lines.json';
import { speakAmounts } from './narration.ts';
import { ORIN_FIRST_STRIKE_S, ORIN_STRIKE_S, ORIN_STRIKES, stepPool, strikeScale, type Surface } from './sounds.ts';
import { createAmbience } from '../../audio/ambience.ts';
import { KIND_GAIN, type CuePlayOptions } from '../../audio/cues.ts';
/** The plain voice's line for each place name a visit shows (content/lines/screens.lines.json); the scale's is the visit button's. */
const STOP_LINES: Readonly<Record<Stop, string>> = {
    rack: 'ui.stop.rack.01', pier: 'ui.stop.pier.01', mound: 'ui.stop.mound.01', flume: 'ui.stop.flume.01',
    brake: 'ui.stop.brake.01', scale: 'ui.visit.bea.01', weights: 'ui.stop.weights.01', rail: 'ui.stop.rail.01'
};
import './scene.css';
/**
 * How long after its command each sound waits, in game ms (the rest play at once): a result sounds once the thing
 * has moved (the pans swing after the catch lifts, the bolts tighten after the brace seats), and the mill starts
 * once the last lamp lights and the brake lets go.
 */
const CUE_DELAY_MS: Readonly<Record<string, number>> = {
    'scale-level': 450, 'scale-too-heavy': 450, 'scale-too-light': 450, 'bolt-tighten': 350,
    'gauge-success': 250, 'brake-grab': 300, 'mill-start-smooth': 900
};
const levels = ['world', 'attention', 'strategy', 'scaffold', 'steps', 'together'];
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

export interface Opening { hold(): Promise<void>; over: boolean }

// Only fetch the machines on the road. Keep all six passed bodies available in any order.
// An arriving rig can replace its stand-in without changing the story id or the saved order.
const models = import.meta.glob<string>(
    ['../../../library/aw-gearling-*/*.glb', '../../../library/aw-gearling-*/rig-map.json'],
    { query: '?url', import: 'default', eager: true },
);

async function roadModel(shell: Shell, id: Machine) {
    const folder = '../../../library/aw-gearling-' + id + '/';
    const file = id + (shell.params.tier === 'low' ? '.lite.glb' : '.glb');
    if (!models[folder + file] || !models[folder + 'rig-map.json']) return null;
    const [container, response] = await Promise.all([
        loadContainer(shell.stage.app, models[folder + file], file),
        fetch(models[folder + 'rig-map.json']),
    ]);
    if (!response.ok) throw new Error('Could not load Gearling rig for ' + id);
    const rig: Rig = await response.json();
    if (rig.slug !== id) throw new Error('Wrong Gearling rig for ' + id);
    return { container, rig };
}

function storyStage(shell: Shell, sky: Sky, root: Entity, view: Awaited<ReturnType<typeof workshop>>, standing: () => MorningEntry) {
    const trail = followerTrail(view.groundAt);
    const providers = new Set<() => UseTarget[]>();
    const make = shapes();
    const models = new Map<Machine, Promise<Awaited<ReturnType<typeof roadModel>>>>();
    let revision = 0;
    const cast = new Map<string, Entity>();
    // Workshop has a positional roster for the standalone visits. Its first slot is
    // always a digger, even at the dock. Story parts supply their own identities.
    for (const child of root.children) {
        if (child.name === 'Gearling' || child.name.startsWith('Gearling ')) child.enabled = false;
    }
    function create(id: Machine, model: Awaited<ReturnType<typeof roadModel>>) {
        const player = model && new Gearling(shell.stage.app, model.container, model.rig, {
            parent: root, name: 'Story ' + id, seed: Number(model.rig.id.split('.').at(-1)),
            cullBoxes: bounds[id as keyof typeof bounds] ?? {},
        });
        const entity = player?.entity ?? gearling(root, make, id);
        sky.addWorldMaterials(entity);
        const tick = player ? animate(player) : undefined;
        let previous: Parameters<ReturnType<typeof animate>>[0] | undefined;
        let moving = false;
        function draw(friend: Follower, time: number, dt: number, paint: boolean) {
            // Don't stack ten transients when the whole group starts at once.
            if (dt > 0 && !moving && friend.speed >= 0.45 && time >= nextContact) {
                const [x, y, z] = friend.position;
                const [px, py, pz] = standing().position;
                const distance = Math.hypot(x - px, y - py, z - pz);
                if (distance < 6) {
                    nextContact = time + 0.32;
                    const scale = 0.23 * (1 - distance / 6);
                    void shell.cues.play(driveCue[id], { scale });
                }
            }
            if (friend.speed >= 0.45) moving = true;
            else if (friend.speed < 0.05) moving = false;
            const pose = { yaw: friend.facing, wheelSpeed: friend.speed, carried: false, teleported: false, clip: 'drive' };
            tick?.(pose, previous, time, dt);
            previous = pose;
            entity.setPosition(...friend.position);
            entity.setEulerAngles(0, pose.yaw, 0);
            // Keep contact sounds, clip changes and interaction anchors at fixed
            // steps. Joint poses are sampled by time, once for the displayed frame.
            if (!paint) return;
            if (player) player.update(time);
            else for (const child of entity.children) {
                if (child.name === 'wheel') child.setLocalEulerAngles(friend.travel / 0.065 * 180 / Math.PI, 0, 0);
            }
        }
        return { entity, draw, destroy: () => { if (player) player.destroy(); else entity.destroy(); } };
    }
    const crew = new Map<Machine, ReturnType<typeof create>>();
    let time = 0, nextContact = 0;
    function draw(dt: number, paint: boolean) {
        for (const friend of trail.read()) crew.get(friend.id)!.draw(friend, time, dt, paint);
    }
    const stage: HavenStage = {
        root, screen: view.screen, floor: view.floor,
        groundAt: (x, z, fromY = 40) => view.groundAt(x, z, fromY),
        actor(name) {
            let actor = cast.get(name);
            if (!actor) {
                const label = name[0].toUpperCase() + name.slice(1);
                actor = root.findByName(label) as Entity | null ?? castStandIn(root, name, make);
                cast.set(name, actor);
                sky.addWorldMaterials(actor);
            }
            return actor;
        },
        actions(provider) {
            providers.add(provider);
            return () => { providers.delete(provider); };
        },
        async setFollowers(ids, starts, formation) {
            const next = roster(ids);
            const request = ++revision;
            const loaded = await Promise.all(next.map(id => {
                if (!models.has(id)) models.set(id, roadModel(shell, id).catch(error => {
                    models.delete(id);
                    throw error;
                }));
                return models.get(id)!;
            }));
            if (request !== revision) return;
            next.forEach((id, i) => { if (!crew.has(id)) crew.set(id, create(id, loaded[i])); });
            for (const [id, model] of crew) {
                if (next.includes(id)) continue;
                model.destroy();
                crew.delete(id);
            }
            trail.set(next, standing(), starts, formation);
            draw(0, true);
        },
        followers: () => trail.read().map(f => ({ ...f, position: [...f.position], destination: [...f.destination] })),
        follower: id => crew.get(machine(id))?.entity ?? null,
    };
    return {
        stage,
        targets: () => Array.from(providers).flatMap(get => get()),
        step(dt: number, child: Parameters<typeof trail.step>[1], paint: boolean) {
            time += dt;
            trail.step(dt, child);
            draw(dt, paint);
        },
        close() {
            revision++;
            providers.clear();
            for (const model of crew.values()) model.destroy();
            crew.clear();
        },
    };
}

export async function morningScene(shell: Shell, visit: VisitId, sky: Sky, haven: Haven, entry?: MorningEntry, story?: StoryMode, opening?: Opening) {
    let walking = story === 'walk' || story === 'explore';
    const view = await workshop(shell, visit, sky, haven, story === 'explore'),
        mill = visit === 'mill-morning';
    await joinShadows(shell, sky, haven.root);
    await opening?.hold();
    const ui = document.createElement('section');
    ui.className = 'morning-ui';
    function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement = ui) {
        const el = document.createElement(tag);
        el.className = cls;
        parent.append(el);
        return el;
    }
    const title = element('h2', 'morning-place'),
        desk = element('div', 'morning-desk'),
        hint = element('output', 'morning-hint', desk),
        caption = element('p', 'morning-caption', desk),
        helpButton = element('button', 'morning-help'),
        pad = element('div', 'morning-pad'),
        thumb = element('i', 'morning-thumb', pad),
        jumpButton = element('button', 'morning-jump');
    caption.setAttribute('aria-live', 'polite');
    helpButton.textContent = words.actions.help;
    helpButton.dataset.act = 'help';
    pad.setAttribute('aria-label', 'Walk or run');
    jumpButton.type = 'button';
    jumpButton.innerHTML = `<svg aria-hidden="true" width="36" height="36" viewBox="0 0 36 36" fill="none"
        stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M8 15 18 5l10 10M18 6v18"/><path stroke="#ffda83" d="M7 30h22"/>
    </svg>`;
    jumpButton.setAttribute('aria-label', 'Jump');
    document.body.append(ui);
    // The round map hangs on the page itself. Inside .morning-ui (z-index 3) it would be trapped under the
    // shell's other overlays (z-index 10 to 30). The pause menu (z-index 50) stays above the map (z-index 20).
    const smallMap = createSmallMap();
    const offNextPlace = onNextPlaceChange((next) => smallMap.setNextPlace(next));
    const mapStops = mill
        ? (['rack', 'rail', 'pier', 'mound', 'flume', 'brake'] as const)
        : (['scale', 'weights'] as const);
    // The same stops, weight stands and mill trails the old sketch drew, for the screen player to read.
    const placeBook = {
        byName: {
            ...Object.fromEntries(
                (Object.keys(stops) as Stop[]).map((id) => [words.stops[id], [stops[id][0], stops[id][1]] as [number, number]]),
            ),
            // The old sketch named each stack "Weight stand 1" and up. The screen player still walks to those names.
            ...Object.fromEntries(
                weightPlaces.map(([wx, wz], i) => ['Weight stand ' + (i + 1), [wx, wz] as [number, number]]),
            ),
        },
        weights: weightPlaces.map(([wx, wz], i) => ({ id: 'weight-' + i, x: wx, z: wz })),
        trails: (['pier', 'mound', 'flume', 'brake'] as const).map((dest) =>
            [stops.rack.join(','), ...route('rack', dest, false).map((p) => p.x + ',' + p.z)].join(' '),
        ),
    };
    // playMorning updates its hands in place. A resumed attempt must not mutate
    // the keeper's committed copy while a write is still pending or has failed.
    const previous = structuredClone(shell.save.section(visit)) as unknown as (Checkpoint & { strikes?: number }) | undefined;
    const saved = story === 'explore' || previous?.hands.phase === 'done' ? undefined : previous;
    const explicitSeed = new URLSearchParams(location.search).has('seed');
    const seed =
        previous && !saved
            ? Number(previous.rules.seed) + 1
            : explicitSeed
              ? shell.params.seed
              : crypto.getRandomValues(new Uint32Array(1))[0];
    let game: Morning;
    let active = true,
        held = false,
        seconds = 0,
        phaseTime = 0,
        lastPhase = '',
        idle = 0,
        bellTime = 0,
        bellCount = story ? savedStrikes(saved?.strikes) : 0;
    const [sx, sz] = stops[saved?.hands.at ?? (mill ? 'rack' : 'scale')];
    // The viewing copy starts a fresh island walk at roost.plaza, facing west.
    const start = mill && !saved
        ? [-2.5, view.floor(-2.5, 3.4), 3.4]
        : [sx - 0.5, saved?.hands.at === 'brake' ? 15 : view.floor(sx, sz), sz + 0.75];
    // A saved lesson restores its own hands and footing. Exploration starts back at the
    // finished brake and never writes a new lesson checkpoint over the completed visit.
    const resume = story === 'explore' ? previous : saved;
    const spawn = story === 'mill' && saved ? undefined : entry;
    let [x, y, z] = spawn?.position ?? resume?.position ?? start;
    let yaw = spawn?.facing ?? resume?.facing ?? (mill && !saved ? -90 : 160);
    let lastViewYaw = yaw;
    let grounded = true;
    const road = story && storyStage(shell, sky, haven.root, view, () => ({ position: [x, y, z], facing: yaw }));
    const roots = haven.root.findByName('AWST_RootDepth_002');
    const growth = haven.root.findByName('AWST_Branch_001');
    function syncTree() {
        // This first repair grows one branch. The deep roots are reserved for the ending.
        if (!story) return;
        if (roots) roots.enabled = false;
        if (growth) growth.enabled = story === 'explore' || view.finishing();
    }
    const stepLog: { at: number; foot: number; gaitAt: number; surface: Surface; part: string }[] = [];
    const events = new AbortController(), opts = { signal: events.signal };
    const places = new Map<Stop, NextPlace>();
    for (const id of Object.keys(stops) as Stop[]) {
        const [xx, zz] = stops[id];
        places.set(id, {
            id, label: words.stops[id], pos: [xx, id === 'brake' ? 15 : view.floor(xx, zz), zz],
            radius: id === 'brake' ? 1.65 : 2.65,
        });
    }
    // Arrival and the star's held stop belong to this scene. A new game, a close, or a move starts fresh.
    const arrival = createArrival();
    const starHold = createStarHold();
    function freshAim() {
        arrival.reset();
        starHold.reset();
    }
    function handKey(hand: ReturnType<Morning['hands']>['hand']): string {
        if (!hand) return '';
        if (hand.kind === 'spare') return 'spare:' + hand.id;
        if (hand.kind === 'weight') return 'weight:' + hand.index;
        return hand.kind;
    }
    // Every sound goes through the cue table (src/audio/cues.ts, BUILD-LIST 1.7): the scene names the moment, never a file.
    const soundLog: { at: number; url: string; gain: number }[] = [];
    function cue(command: string, options?: CuePlayOptions) {
        const delay = CUE_DELAY_MS[command] ?? 0;
        const play = () => {
            if (!active) return;
            soundLog.push({ at: shell.clock.now, url: command, gain: (shell.cues.cue(command)?.gain ?? 0) * (options?.scale ?? 1) });
            void shell.cues.play(command, options);
        };
        if (delay === 0) play();
        else void shell.clock.wait(delay, { label: `morning sound ${command}` }).then(play, () => undefined);
    }
    const surfaceHere = (): Surface => view.surfaceAt(x, y, z);
    // The place's own sounds (BUILD-LIST 1.9): beds by distance, the windmill's wobble and Orin's clicks before the fix.
    const clockTower = view.clockTowerAt();
    const beds = createAmbience({ sound: shell.sound, cues: shell.cues, place: visit, seed: `${seed}`, clockTower });
    // The player this visit opened for. A start-over replaces that id before close, and this visit
    // must not write itself onto the new player's save.
    const openedFor = shell.save.current().player;
    let serial = 0;
    let pendingResult = false;
    function checkpoint(afterCommit?: () => void) {
        if (walking || (pendingResult && !afterCommit)) return;
        if (!checkpointBelongsToPlayer(openedFor, shell.save.current().player)) return;
        const snapshot = JSON.parse(JSON.stringify({
            ...game.checkpoint(), position: [x, y, z], facing: yaw, ...(story === 'mill' && { strikes: bellCount }),
        }));
        if (story === 'mill' && (bellCount || afterCommit)) {
            const latest = ++serial;
            const commit = async () => {
                if (latest !== serial || openedFor !== shell.save.current().player) return;
                try {
                    await shell.save.setSection(visit, snapshot, { commitOnly: true, onRetry: commit });
                } catch {
                    return; // Keeper owns the save notice and Try again.
                }
                if (!active || latest !== serial) return;
                if (afterCommit || snapshot.hands.phase === 'done') {
                    void shell.save.setSection('morning-evidence', snapshot.rules.ledger).catch(() => undefined);
                }
                afterCommit?.();
                if (snapshot.hands.phase === 'done') notifyMorningFinish(visit, shell.onError);
            };
            void commit();
            return;
        }
        void shell.save
            .write((prev) => ({
                ...prev,
                sections: { ...prev.sections, [visit]: snapshot, 'morning-evidence': snapshot.rules.ledger },
            }))
            .catch((e) => {
                // The keeper refuses a checkpoint that was already in flight when the new player was stored.
                if (e instanceof StaleSaveError) return;
                shell.onError(String(e));
            });
    }
    let lastFooting: ReturnType<typeof view.safeSpot> | undefined;
    let lastHeading: number | undefined;
    function mark() {
        // An interaction can happen while balancing on an edge. Use the
        // walker's verified footing for the menu's return as well.
        const safe = view.safeSpot();
        if (!safe || (walking && lastFooting === safe && lastHeading === safe.yaw)) return;
        lastFooting = safe;
        lastHeading = safe.yaw;
        const [x, y, z] = safe.position;
        shell.save.markSafeSpot({ place: walking ? 'part.island' : visit, x, y, z, yaw: safe.yaw });
    }
    function updateSmallMap(ms: number, cut = false) {
        const f = shell.stage.camera.forward;
        if (Math.hypot(f.x, f.z) > 1e-4) lastViewYaw = (Math.atan2(f.x, f.z) * 180) / Math.PI;
        smallMap.frame({ x, z, facing: yaw, view: lastViewYaw, ms, cut });
    }
    function placePlayer(position: [number, number, number], facing: number) {
        jumpFromLanding = null;
        view.place(position, facing);
        const pose = view.step(0, seconds, game);
        [x, y, z] = pose.position;
        yaw = pose.facing;
        grounded = pose.grounded;
        if (walking && grounded) shell.save.markSafeSpot({ place: 'part.island', x, y, z, yaw });
        freshAim();
        sync();
        updateSmallMap(0, true);
    }
    const offReturn = shell.safeSpots.onReturn((s) => {
        if (s.place === (walking ? 'part.island' : visit)) placePlayer([s.x, s.y, s.z], s.yaw);
    });
    const offSettings = shell.settings.onChange(() => {
        caption.hidden = story === 'mill' || !shell.settings.current().captions;
        caption.classList.toggle('big', shell.settings.current().bigCaptions);
    });
    function speech() {
        const s = game.hands(),
            r = game.state().round,
            p = r?.problem;
        if (r && !s.introduced) return '';
        if (s.phase === 'done') return mill ? words.feedback.mill : words.feedback.market;
        const level = levels.indexOf(game.state().help);
        if (level > 0 && p && s.hint) {
            if (level === 2) return s.hint;
            if (
                (p.mode === 'stick' || p.mode === 'fit') &&
                Math.hypot(x - stops.rack[0], z - stops.rack[1]) < 3 &&
                level === 1
            )
                return p.mode === 'stick' ? words.steps.stick : words.help.rack[0];
            const kind =
                p.kind === 'balance'
                    ? 'pans'
                    : p.mode === 'gauge'
                      ? 'gauge'
                      : p.mode === 'order'
                        ? 'rack'
                        : p.mode === 'stick'
                          ? 'brace'
                          : 'fit';
            return level === 1 ? s.hint : words.help[kind][level - 1];
        }
        if (s.phase === 'return')
            return p?.kind === 'balance'
                ? words.steps.returnLoad
                : p?.mode === 'gauge'
                  ? words.steps.recount
                  : words.steps.back;
        if (s.phase === 'answer' && s.last) {
            const w = s.last.world;
            if (s.last.correct)
                return w.kind === 'pans'
                    ? r?.template === 'both-sides'
                        ? words.feedback.market
                        : w.left + ' = ' + w.right
                    : w.kind === 'gauge'
                      ? words.feedback.mill
                      : w.kind === 'brace'
                        ? words.feedback.fit
                        : words.feedback.ordered;
            if (s.last.slips.includes('stick-off-bolt')) return words.feedback.measure;
            if (w.kind === 'brace' && w.fit !== 'fits') return words.feedback[w.fit];
            return w.kind === 'rack'
                ? words.feedback.rack
                : w.kind === 'gauge'
                  ? words.feedback.gauge
                  : words.feedback.pans;
        }
        if (!r || !p) return '';
        if (s.phase === 'show' && mill)
            return phaseTime < 0.9
                ? words.steps.demoFoot
                : phaseTime < 2.1
                  ? words.steps.demoDown
                  : words.steps.demoCompare;
        if (s.hand?.kind === 'stick' && !s.mounted && !s.measured && getNextPlace())
            return words.rounds[r.template as keyof typeof words.rounds];
        if (s.hand?.kind === 'stick')
            return s.mounted
                ? s.start !== pSpanStart()
                    ? words.steps.foot
                    : phaseTime < 1.4
                      ? words.steps.foot
                      : words.steps.ring
                : s.measured
                  ? words.steps.park
                  : words.steps.foot;
        if (s.hand?.kind === 'spare')
            return p.mode === 'order'
                ? words.steps.rail
                : s.heldUp
                  ? words.actions.releaseFit
                  : words.steps.carry;
        if (s.hand?.kind === 'weight') return p.mode === 'sack' ? words.steps.sack : words.steps.load;
        if (s.measured) return words.steps.match;
        const line = words.rounds[r.template as keyof typeof words.rounds];
        return p.kind === 'balance' ? speakAmounts(line, p) : line;
    }
    function pSpanStart() {
        const p = game.state().round?.problem;
        return p?.mode === 'stick' ? p.bolt : 0;
    }
    let actions: Action[] = [];
    const namedOnce = new Set<Stop>();
    const reach = (target: string) => {
        const pos = view.anchors.get(target)?.getPosition();
        return pos ? Math.hypot(x - pos.x, z - pos.z) < 2.8 && Math.abs(y + 0.9 - pos.y) < 2.3 : false;
    };
    function invoke(action: Action) {
        if (!active || pendingResult || held || shell.clock.paused || !reach(action.target)) return;
        if (game.state().round && !game.hands().introduced) return;
        idle = 0;
        phaseTime = 0;
        action.act();
        if (grounded) mark();
    }
    let drag: {
        id: string;
        px: number;
        py: number;
        origin: number;
        dx: number;
        dy: number;
        pointer: number;
        moved: boolean;
    } | null = null;
    function startAdjustment(e: PointerEvent, a: Action) {
        let dx = 24, dy = 0;
        if (a.id !== 'dial') {
            const near = view.screen(view.anchors.get('bolts')!),
                far = view.screen(view.anchors.get('far-bolt')!);
            const p = game.state().round!.problem;
            if (p.mode !== 'stick') return;
            dx = (far.x - near.x) / (p.end - p.bolt);
            dy = (far.y - near.y) / (p.end - p.bolt);
        }
        drag = {
            id: a.id, px: e.clientX, py: e.clientY,
            origin: game.hands()[a.id as 'start' | 'collar' | 'dial'],
            dx, dy, pointer: e.pointerId, moved: false,
        };
        ui.setPointerCapture(e.pointerId);
        idle = 0;
        e.preventDefault();
    }
    ui.addEventListener(
        'pointermove',
        (e) => {
            if (!drag || e.pointerId !== drag.pointer || shell.clock.paused) return;
            const d = drag;
            const target = d.id === 'dial' ? 'dial' : d.id === 'start' ? 'stick-foot' : 'ring';
            if (!reach(target)) { drag = null; return; }
            d.moved ||= Math.hypot(e.clientX - d.px, e.clientY - d.py) >= DRAG_THRESHOLD;
            if (!d.moved) return;
            const dist = (e.clientX - d.px) * d.dx + (e.clientY - d.py) * d.dy;
            const n = d.origin + Math.round(dist / (d.dx * d.dx + d.dy * d.dy));
            if (d.id === 'dial') {
                if (clamp(n, 0, 10) !== game.hands().dial) game.dial(n);
            } else if (n !== game.hands()[d.id as 'start' | 'collar']) game.slide(d.id as 'start' | 'collar', n);
        },
        opts,
    );
    const stopAdjustment = (e: PointerEvent) => {
        if (e.pointerId === drag?.pointer) drag = null;
    };
    ui.addEventListener('pointerup', stopAdjustment, opts);
    ui.addEventListener('pointercancel', stopAdjustment, opts);
    ui.addEventListener('lostpointercapture', stopAdjustment, opts);
    let marks: { key: string; el: HTMLElement }[] = [];
    function refresh() {
        marks.forEach((m) => m.el.remove());
        marks = [];
        for (const key of view.anchors.keys()) {
            const split = key.indexOf('/');
            if (split < 0) continue;
            const el = element('i', 'morning-notch');
            el.dataset.on = key.slice(0, split);
            el.setAttribute('aria-label', 'Block joint');
            marks.push({ key, el });
        }
        const s = game.hands(),
            r = game.state().round,
            p = r?.problem;
        // The story stays for the seven strikes. Standalone lessons still offer Next and the market.
        actions = story === 'mill' && bellTime ? [] : game.actions();
        ui.dataset.phase = s.phase;
        ui.dataset.round = r?.template ?? 'done';
        ui.dataset.help = game.state().help;
        hint.textContent =
            p?.kind === 'balance'
                ? p.left.join(' + ') + ' = ' + p.right.join(' + ')
                : p?.mode === 'gauge'
                  ? s.last?.correct
                      ? '4 + 3 = 7'
                      : String(s.dial)
                  : '';
        caption.hidden = story === 'mill' || !shell.settings.current().captions;
        caption.classList.toggle('big', shell.settings.current().bigCaptions);
        sync();
    }
    function syncProjection() {
        if (walking || pendingResult) {
            view.presentActions(road?.targets() ?? []); // Keep the island's climb, ledge and door actions.
            return;
        }
        const waitingForArrival = game.state().round && !game.hands().introduced;
        for (const { key, el } of marks) {
            const node = view.anchors.get(key)!;
            const pt = view.screen(node);
            el.hidden = !reach(key) || pt.x < 0 || pt.x > innerWidth || pt.y < 0 || pt.y > innerHeight;
            el.style.left = pt.x + 'px';
            el.style.top = pt.y + 'px';
        }
        const targets: UseTarget[] = actions.map(action => {
            const node = view.anchors.get(action.target);
            const p = node && !waitingForArrival && reach(action.target) ? view.screen(node) : null;
            return {
                id: action.id, label: action.label,
                point: p && p.x >= 39 && p.x <= innerWidth - 39 && p.y >= 39 && p.y <= innerHeight - 39 ? p : null,
                act: () => invoke(action),
                adjust: ['start', 'collar', 'dial'].includes(action.id) ? e => startAdjustment(e, action) : undefined,
            };
        });
        view.presentActions(road ? targets.concat(road.targets()) : targets);
    }
    function sync() {
        if (walking || pendingResult) return syncProjection();
        const s = game.hands(), round = game.state().round;
        // The brake counts only while the child stands on its deck. Other stops ignore this.
        const mode = view.movementState()?.child.mode;
        let liveId = destinationOf(game);
        let goal = places.get(liveId)!;
        if (round && !s.introduced && hasArrived(goal, x, y, z, mode)) {
            s.introduced = true;
            s.at = goal.id as Stop;
            phaseTime = idle = 0;
            checkpoint();
            liveId = destinationOf(game);
            goal = places.get(liveId)!;
        }
        // The story follows the live stop. The star waits out a brief change of what the child carries.
        if (hasArrived(goal, x, y, z, mode)) s.at = goal.id as Stop;
        const shownId = starHold.shown(liveId, seconds, handKey(s.hand), destinationRules(game)) as Stop;
        const shown = places.get(shownId)!;
        setNextPlace(arrival.reached(shown, x, y, z, mode) ? null : shown);
        syncProjection();
        const near = mapStops.find((k) => Math.hypot(x - stops[k][0], z - stops[k][1]) < 2.65);
        title.hidden =
            !near || s.phase === 'done' || (!!s.last?.correct && game.state().round?.template === 'brake');
        if (near) title.textContent = words.stops[near];
        // with reading aloud on, each place's name is said the first time it shows in a visit, not at every return
        // (the film listen-back heard "Bea's scale" seven times in 90 s as the child went back and forth)
        const named = !title.hidden && near ? near : null;
        if (named && !namedOnce.has(named)) {
            namedOnce.add(named);
            shell.sound.sayWord(STOP_LINES[named], words.stops[named]);
        }
        const busy = s.phase === 'plan' && (!!s.hand || !!drag);
        helpButton.hidden =
            busy ||
            !s.introduced ||
            s.phase === 'show' ||
            s.phase === 'done' ||
            s.phase === 'return' ||
            !!s.last?.correct ||
            game.state().help === 'together';
        helpButton.classList.toggle('offered', !busy && (idle > 12 || (s.misses ?? 0) > 1));
        const speechLine =
            !helpButton.hidden &&
            helpButton.classList.contains('offered') &&
            s.phase === 'plan' &&
            game.state().help === 'world' &&
            idle > 14 &&
            idle < 18
                ? words.steps.idle
                : speech();
        if (caption.textContent !== speechLine) {
            caption.textContent = speechLine;
            if (story === 'mill') speakVisit(speechLine);
        }
    }
    let speechAbort: AbortController | undefined;
    const tassel = haven.root.findByName('tassel') as Entity | null;
    function speakVisit(text: string) {
        speechAbort?.abort();
        if (!text) return;
        const help = game.state().help !== 'world' || text === words.steps.idle;
        const speaker = help ? 'tassel' : 'mara';
        const anchor = () => {
            const actor = help ? tassel : view.anchors.get('guide');
            return actor ? view.screen(actor) : null;
        };
        const id = ['visit', speaker, game.state().round?.template ?? 'done', game.hands().phase, game.state().help,
            text.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 16)].join('.');
        speechAbort = new AbortController();
        void sayStory(shell, { id, speaker, text, anchor }, speechAbort.signal).catch(error => shell.onError(String(error)));
    }
    const resultSounds: string[] = [];
    function present() {
        pendingResult = false;
        for (const command of resultSounds.splice(0)) cue(command);
        if (game.hands().phase === 'answer' && game.hands().last?.correct && game.site() === 'brake' && !bellTime)
            bellTime = seconds + ORIN_FIRST_STRIKE_S;
        view.draw(game);
        syncTree();
        refresh();
    }
    function change() {
        if (!active) return;
        if (story === 'mill' && game.hands().phase === 'answer') {
            // The visit emits result cues synchronously. Hold the cues, picture and
            // next action until the exact released attempt is safe, even on retry.
            pendingResult = true;
            helpButton.hidden = true;
            syncProjection();
            checkpoint(present);
            return;
        }
        checkpoint();
        present();
    }
    function beginLesson(resume?: Checkpoint) {
        const lesson = playMorning(
            visit,
            seed,
            {
                change,
                sound(command) {
                    if (story === 'mill' && lesson.hands().phase === 'answer') resultSounds.push(command);
                    else cue(command);
                },
                close: createMorningExit(
                    visit,
                    (other) => {
                        void shell.places.go(other ? 'bea-weights' : 'shell-view').catch((e) => shell.onError(String(e)));
                    },
                    shell.onError
                ),
            },
            resume,
            story === 'mill' && resume ? resume.rules.ledger : structuredClone(shell.save.section('morning-evidence')) as unknown as Ledger | undefined,
        );
        // Older checkpoints kept the last stop but no physical position or mounted flag.
        if (
            resume &&
            !resume.position &&
            lesson.hands().hand?.kind === 'stick' &&
            !lesson.hands().measured &&
            lesson.hands().at === lesson.site()
        )
            lesson.hands().mounted = true;
        return lesson;
    }
    // Walking must never advance a partially completed lesson running in the background.
    game = beginLesson(walking ? undefined : saved);
    const helpGroup = tasselButton(shell, () => {
        if (!shell.clock.paused && !walking && !held) {
            idle = 0;
            game.assist();
        }
    }, { button: helpButton, signal: events.signal });
    let crossed = 0, jumpFromLanding: number | null = null;
    function flumeLanding() {
        if (Math.abs(z + 61.35) > 0.85 || Math.abs(y - 18.45) > 0.22) return null;
        return [-82.6, -78.75].find(cx => Math.abs(x - cx) < 0.59) ?? null;
    }
    function tick(dt: number, paint: boolean) {
        if (!active || dt <= 0) return;
        seconds += dt;
        idle += dt;
        phaseTime += dt;
        const phase = game.hands().phase;
        if (lastPhase !== phase) {
            phaseTime = 0;
            lastPhase = phase;
        }
        const previousYaw = yaw, wasGrounded = grounded;
        const prevX = x, prevY = y, prevZ = z;
        const pose = view.step(dt, seconds, game);
        road?.step(dt, pose, paint);
        [x, y, z] = pose.position;
        // A respawn, or any other single step of more than 2 m, starts arrival fresh. A running step does not.
        if (mapStepCuts(Math.hypot(x - prevX, y - prevY, z - prevZ), view.tookRespawn())) freshAim();
        yaw = pose.facing;
        grounded = pose.grounded;
        // Remember verified ground for the next story or lesson write. This
        // updates the menu's return point without writing to disk every step.
        if (walking && grounded) mark();
        const speed = Math.hypot(pose.velocity[0], pose.velocity[2]);
        if (wasGrounded && pose.jumping) {
            jumpFromLanding ??= flumeLanding();
            cue(`${surfaceHere()}-jump`);
            idle = 0;
        }
        if (!wasGrounded && grounded) cue(`${surfaceHere()}-land`);
        if (jumpFromLanding !== null) {
            // The middle of the trough is solid. A crossing may use it between two jumps.
            if (y < 18.2 || Math.abs(z + 61.35) > 1 || x < -83.4 || x > -78.0) jumpFromLanding = null;
            else if (grounded && pose.mode === 'ground') {
                const landing = flumeLanding();
                if (landing !== null && landing !== jumpFromLanding) {
                    crossed++;
                    jumpFromLanding = null;
                }
            }
        }
        if (speed > 0.05 || previousYaw !== yaw) idle = 0;
        beds.update(x, z, view.finishing() ? 'fixed' : 'broken', dt, view.millTurning() ? 'fixed' : 'broken');
        // A step for each foot the gait plants (BUILD-LIST 1.8), on the ground under the child, never on a timer.
        for (const contact of view.footfalls()) {
            if (!grounded) continue;
            const ground = view.groundBody(x, y, z);
            const surface = ground?.surface ?? 'grass';
            stepLog.push({ at: shell.clock.now, foot: contact.foot, gaitAt: contact.at, surface, part: ground?.part ?? '' });
            cue(stepPool(surface, speed > 2));
        }
        // Orin's clock strikes seven after the fix, a counting pace apart (BUILD-LIST 1.11); the bells swing with it.
        // Heard across the island: a payoff near the tower, a far-off event from the windmill.
        if (bellTime && seconds >= bellTime && bellCount < ORIN_STRIKES) {
            const far = clockTower ? Math.hypot(x - clockTower[0], z - clockTower[1]) : Infinity;
            cue('orin-clock-chime', { scale: strikeScale(far, KIND_GAIN.payoff, KIND_GAIN.farOff) });
            bellCount++;
            bellTime += ORIN_STRIKE_S;
            if (story === 'mill' && bellCount < ORIN_STRIKES) checkpoint();
            if (story === 'mill' && bellCount === ORIN_STRIKES) {
                // Commit the existing lesson's final result before handing the run its end save.
                game.actions().find(action => action.id === 'next')?.act();
            }
        }
        sync();
    }
    if (!walking) view.draw(game);
    syncTree();
    view.startMovement([x, y, z], yaw, { stick: pad, knob: thumb, jump: jumpButton });
    const initial = view.step(0, 0, game);
    [x, y, z] = initial.position;
    yaw = initial.facing;
    grounded = initial.grounded;
    if (walking) {
        title.hidden = helpButton.hidden = true;
        caption.hidden = story === 'mill' || !shell.settings.current().captions;
        caption.classList.toggle('big', shell.settings.current().bigCaptions);
        ui.dataset.phase = story;
        syncProjection();
    } else {
        if (game.hands().last?.correct && game.site() === 'brake') {
            bellTime = bellCount ? ORIN_STRIKE_S : ORIN_FIRST_STRIKE_S;
            if (bellCount === ORIN_STRIKES) game.actions().find(action => action.id === 'next')?.act();
        }
        refresh();
    }
    updateSmallMap(0, true);
    mark();
    checkpoint();
    let remainder = 0;
    const fixedStep = 1 / 60;
    const off = shell.clock.on('tick', ({ dt }) => {
        if (opening?.over === false || held) return;
        let jumped = false;
        remainder += dt / 1000;
        while (remainder + 1e-10 >= fixedStep) {
            const prevX = x, prevY = y, prevZ = z;
            remainder -= fixedStep;
            tick(fixedStep, remainder + 1e-10 < fixedStep);
            // A respawn snaps, including a drop that barely moves sideways. A long frame of running does not.
            if (mapStepCuts(Math.hypot(x - prevX, y - prevY, z - prevZ), view.tookRespawn())) jumped = true;
        }
        if (view.renderBetween(remainder / fixedStep)) syncProjection();
        updateSmallMap(dt, jumped);
    });
    return {
        stage: road?.stage,
        hold(hold: boolean) { held = hold; },
        // The dock, town and lessons share a workshop and physics world. Replace
        // the task in place, keeping the child, map, companions, controls and camera.
        enterMill(entry?: MorningEntry) {
            if (!walking || !road) throw new Error('Cannot start a second mill lesson in a visit');
            held = walking = false;
            story = 'mill';
            game = beginLesson(saved);
            phaseTime = idle = 0;
            caption.textContent = '';
            const spawn = saved?.position
                ? { position: saved.position as MorningEntry['position'], facing: saved.facing ?? yaw }
                : entry;
            view.draw(game);
            syncTree();
            if (game.hands().last?.correct && game.site() === 'brake') {
                bellTime = seconds + (bellCount ? ORIN_STRIKE_S : ORIN_FIRST_STRIKE_S);
                if (bellCount === ORIN_STRIKES) game.actions().find(action => action.id === 'next')?.act();
            }
            if (spawn) placePlayer(spawn.position, spawn.facing);
            refresh();
            mark();
            checkpoint();
        },
        place: placePlayer,
        hint(text: string) {
            if (walking && caption.textContent !== text) caption.textContent = text;
        },
        /**
         * For a film or a check: does the action with this id the way a child's tap or E would, after stepping the
         * child next to its target when it's out of reach (as place() does). False when no such action is offered.
         */
        act(id: string): boolean {
            if (walking || pendingResult || (story === 'mill' && bellTime)) return false;
            // a round takes no action until the child has arrived at its place (invoke): step there, as walking would
            if (game.state().round && !game.hands().introduced) {
                const goal = places.get(destinationOf(game));
                if (goal) placePlayer([goal.pos[0], goal.pos[1], goal.pos[2]], yaw);
                return false;
            }
            const action = game.actions().find((a) => a.id === id);
            if (!action || shell.clock.paused) return false;
            const pos = view.anchors.get(action.target)?.getPosition();
            if (pos && !reach(action.target)) {
                // the nearest spot around the target with a floor in reach (the brake stands on the mill's raised deck)
                const from = Math.atan2(x - pos.x, z - pos.z);
                for (let k = 0; k < 16; k++) {
                    const a = from + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8), r = k < 8 ? 1.3 : 0.8;
                    const px = pos.x + Math.sin(a) * r, pz = pos.z + Math.cos(a) * r, floor = view.groundAt(px, pz, pos.y + 1.2) ?? view.floor(px, pz);
                    if (Math.abs(floor + 0.9 - pos.y) >= 2.3) continue;
                    placePlayer([px, floor, pz], Math.atan2(pos.x - px, pos.z - pz));
                    break;
                }
            }
            if (!reach(action.target)) return false;
            invoke(action);
            return true;
        },
        frames: (after?: number) => view.movementLog(after),
        /** For a check: the ground's sound surface and body part under the child, or under (px, pz) cast down from 40 m. */
        ground(px?: number, pz?: number) {
            if (px === undefined || pz === undefined) return view.groundBody(x, y, z);
            const top = view.groundAt(px, pz, 40);
            const g = top === null ? null : view.groundBody(px, top, pz);
            return g && top !== null ? { ...g, y: top } : null;
        },
        testGearlings: (count: 1 | 10) => view.testGearlings(count),
        standing: (): MorningEntry => ({ position: [x, y, z], facing: yaw }),
        read: () => ({
            visit: walking ? story : visit,
            position: [x, y, z],
            nextPlace: getNextPlace(),
            movement: view.movementState(),
            picture: view.picture(),
            crossed,
            bellCount,
            followers: road?.stage.followers(),
            sounds: soundLog.slice(),
            steps: stepLog.slice(),
            ambience: beds.report(),
            clockTower,
            millTurning: view.millTurning(),
            evidence: game.evidence(),
            places: placeBook,
            map: smallMap.read(),
        }),
        close() {
            checkpoint();
            active = false;
            beds.close();
            freshAim();
            setNextPlace(null);
            offNextPlace();
            smallMap.destroy();
            off();
            offReturn();
            offSettings();
            events.abort();
            speechAbort?.abort();
            helpGroup.destroy();
            ui.remove();
            road?.close();
            view.close();
        },
    };
}
