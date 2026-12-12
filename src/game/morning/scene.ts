import type { Sky } from '../../world/sky/sky.ts';
import type { Shell } from '../shell.ts';
import { checkpointBelongsToPlayer } from '../../core/fresh-player.ts';
import { getNextPlace, hasArrived, onNextPlaceChange, setNextPlace, type NextPlace } from '../../core/next-place.ts';
import { StaleSaveError } from '../../core/save.ts';
import { mapStepCuts } from '../../core/small-map-math.ts';
import { createSmallMap } from '../../ui/small-map.ts';
import { createArrival, createStarHold } from './arrival.ts';
import { destinationOf, destinationRules } from './destination.ts';
import { route, stops, weightPlaces, type Stop } from './route.ts';
import { playMorning, type Morning, type Checkpoint, type Action } from './play.ts';
import type { Ledger, VisitId } from './adapter.ts';
import { createMorningExit } from './finish.ts';
import type { Haven } from './haven.ts';
import { workshop } from './workshop.ts';
import words from './lines.json';
import { speakAmounts } from './narration.ts';
import lift from '../../../audio/game/roost/gearling/rock-02.wav?url';
import place from '../../../audio/game/roost/perch/land-01.wav?url';
import catchSound from '../../../audio/game/roost/gearling/rock-03.wav?url';
import bell from '../../../audio/game/chimes/chime-07.wav?url';
import help from '../../../audio/game/roost/help/offer.wav?url';
import chime from '../../../audio/game/chimes/chime-03.wav?url';
import './scene.css';
const files = { lift, place, step: place, catch: catchSound, bell, help, chime };
const levels = ['world', 'attention', 'strategy', 'scaffold', 'steps', 'together'];
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
export interface MorningEntry { position: [number, number, number]; facing: number }

export async function morningScene(shell: Shell, visit: VisitId, sky: Sky, haven: Haven, entry?: MorningEntry) {
    const view = await workshop(shell, visit, sky, haven),
        mill = visit === 'mill-morning';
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
    jumpButton.textContent = 'Jump';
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
    const previous = shell.save.section(visit) as unknown as Checkpoint | undefined;
    const saved = previous?.hands.phase === 'done' ? undefined : previous;
    const explicitSeed = new URLSearchParams(location.search).has('seed');
    const seed =
        previous && !saved
            ? Number(previous.rules.seed) + 1
            : explicitSeed
              ? shell.params.seed
              : crypto.getRandomValues(new Uint32Array(1))[0];
    let game: Morning,
        active = true,
        seconds = 0,
        phaseTime = 0,
        lastPhase = '',
        idle = 0,
        bellTime = 0,
        bellCount = 0;
    const [sx, sz] = stops[saved?.hands.at ?? (mill ? 'rack' : 'scale')];
    // The viewing copy starts a fresh island walk at roost.plaza, facing west.
    const start = mill && !saved
        ? [-2.5, view.floor(-2.5, 3.4), 3.4]
        : [sx - 0.5, saved?.hands.at === 'brake' ? 15 : view.floor(sx, sz), sz + 0.75];
    let [x, y, z] = entry?.position ?? saved?.position ?? start;
    let yaw = entry?.facing ?? saved?.facing ?? (mill && !saved ? -90 : 160);
    let lastViewYaw = yaw;
    let grounded = true, footfall = 0;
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
    const soundLog: { at: number; url: string; gain: number }[] = [];
    function cue(k: keyof typeof files) {
        const gain = k === 'step' ? 0.095 : k === 'bell' ? 0.62 : 0.5;
        soundLog.push({ at: shell.clock.now, url: files[k], gain });
        void shell.sound.clip(files[k], 'sound', { gain });
    }
    // The player this visit opened for. A start-over replaces that id before close, and this visit
    // must not write itself onto the new player's save.
    const openedFor = shell.save.current().player;
    function checkpoint() {
        if (!checkpointBelongsToPlayer(openedFor, shell.save.current().player)) return;
        const snapshot = JSON.parse(JSON.stringify({ ...game.checkpoint(), position: [x, y, z], facing: yaw }));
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
    function mark() {
        // An interaction can happen while balancing on an edge. Use the
        // walker's verified footing for the menu's return as well.
        const safe = view.safeSpot();
        if (!safe) return;
        const [x, y, z] = safe.position;
        shell.save.markSafeSpot({ place: visit, x, y, z, yaw: safe.yaw });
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
        freshAim();
        sync();
        updateSmallMap(0, true);
    }
    const offReturn = shell.safeSpots.onReturn((s) => {
        if (s.place === visit) placePlayer([s.x, s.y, s.z], s.yaw);
    });
    const offSettings = shell.settings.onChange(() => {
        caption.hidden = !shell.settings.current().captions;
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
    type Hit = { action: Action; el: HTMLButtonElement; px: number; py: number };
    let hits: Hit[] = [];
    const reach = (target: string) => {
        const pos = view.anchors.get(target)?.getPosition();
        return pos ? Math.hypot(x - pos.x, z - pos.z) < 2.8 && Math.abs(y + 0.9 - pos.y) < 2.3 : false;
    };
    function invoke(action: Action) {
        if (!active || shell.clock.paused || !reach(action.target)) return;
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
    function startHit(e: PointerEvent, h: Hit) {
        if (shell.clock.paused || e.button !== 0) return;
        const nearest =
            hits
                .filter(
                    (v) =>
                        !v.el.hidden &&
                        Math.abs(v.px - e.clientX) <= v.el.offsetWidth / 2 &&
                        Math.abs(v.py - e.clientY) <= v.el.offsetHeight / 2,
                )
                .sort(
                    (a, b) =>
                        Math.hypot(a.px - e.clientX, a.py - e.clientY) -
                        Math.hypot(b.px - e.clientX, b.py - e.clientY),
                )[0] ?? h;
        const a = nearest.action;
        if (['start', 'collar', 'dial'].includes(a.id)) {
            let dx = 24,
                dy = 0;
            if (a.id !== 'dial') {
                const near = view.screen(view.anchors.get('bolts')!),
                    far = view.screen(view.anchors.get('far-bolt')!);
                const p = game.state().round!.problem;
                if (p.mode !== 'stick') return;
                dx = (far.x - near.x) / (p.end - p.bolt);
                dy = (far.y - near.y) / (p.end - p.bolt);
            }
            drag = {
                id: a.id,
                px: e.clientX,
                py: e.clientY,
                origin: a.id === 'dial' ? game.hands().dial : game.hands()[a.id as 'start' | 'collar'],
                dx,
                dy,
                pointer: e.pointerId,
                moved: false,
            };
            ui.setPointerCapture(e.pointerId);
            idle = 0;
        } else invoke(a);
        e.preventDefault();
    }
    ui.addEventListener(
        'pointermove',
        (e) => {
            if (!drag || e.pointerId !== drag.pointer || shell.clock.paused) return;
            const d = drag;
            const target = d.id === 'dial' ? 'dial' : d.id === 'start' ? 'stick-foot' : 'ring';
            if (!reach(target)) { drag = null; return; }
            const dist = (e.clientX - d.px) * d.dx + (e.clientY - d.py) * d.dy;
            const n = d.origin + Math.round(dist / (d.dx * d.dx + d.dy * d.dy));
            d.moved ||= Math.abs(e.clientX - d.px) + Math.abs(e.clientY - d.py) > 4;
            if (d.id === 'dial') {
                if (clamp(n, 0, 10) !== game.hands().dial) game.dial(n);
            } else if (n !== game.hands()[d.id as 'start' | 'collar']) game.slide(d.id as 'start' | 'collar', n);
        },
        opts,
    );
    ui.addEventListener(
        'pointerup',
        (e) => {
            if (drag?.pointer === e.pointerId) {
                if (drag.id === 'dial' && !drag.moved && reach('dial')) game.dial((drag.origin + 1) % 11);
                drag = null;
            }
        },
        opts,
    );
    ui.addEventListener('pointercancel', () => (drag = null), opts);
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
        for (const h of hits) h.el.remove();
        hits = [];
        const s = game.hands(),
            r = game.state().round,
            p = r?.problem;
        const actions = game.actions();
        if (s.mounted)
            for (const [id, target] of [
                ['start', 'stick-foot'],
                ['collar', 'ring'],
            ])
                actions.push({
                    id,
                    target,
                    label: id === 'start' ? words.steps.foot : words.steps.ring,
                    act: () => {},
                });
        for (const action of actions) {
            const el = element('button', 'morning-hit');
            el.type = 'button';
            el.dataset.act = action.id;
            el.setAttribute('aria-label', action.label);
            const h = { action, el, px: 0, py: 0 };
            hits.push(h);
            el.onpointerdown = (e) => startHit(e, h);
            el.onclick = (e) => {
                if (e.detail === 0) invoke(action);
            };
        }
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
        caption.hidden = !shell.settings.current().captions;
        caption.classList.toggle('big', shell.settings.current().bigCaptions);
        sync();
    }
    function syncProjection() {
        const waitingForArrival = game.state().round && !game.hands().introduced;
        for (const { key, el } of marks) {
            const node = view.anchors.get(key)!;
            const pt = view.screen(node);
            el.hidden = !reach(key) || pt.x < 0 || pt.x > innerWidth || pt.y < 0 || pt.y > innerHeight;
            el.style.left = pt.x + 'px';
            el.style.top = pt.y + 'px';
        }
        for (const h of hits) {
            const node = view.anchors.get(h.action.target);
            if (!node || waitingForArrival || !reach(h.action.target)) {
                h.el.hidden = true;
                continue;
            }
            const p = view.screen(node);
            h.px = p.x;
            h.py = p.y;
            h.el.hidden = p.x < 38 || p.x > innerWidth - 38 || p.y < 38 || p.y > innerHeight - 38;
            h.el.style.left = p.x + 'px';
            h.el.style.top = p.y + 'px';
        }
    }
    function sync() {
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
        if (caption.textContent !== speechLine) caption.textContent = speechLine;
    }
    function change() {
        if (!active) return;
        if (game.hands().phase === 'answer' && game.hands().last?.correct && game.site() === 'brake' && !bellTime)
            bellTime = seconds + 0.18;
        view.draw(game);
        refresh();
        checkpoint();
    }
    game = playMorning(
        visit,
        seed,
        {
            change,
            sound: cue,
            close: createMorningExit(
                visit,
                (other) => {
                    void shell.places.go(other ? 'bea-weights' : 'shell-view').catch((e) => shell.onError(String(e)));
                },
                shell.onError
            ),
        },
        saved,
        shell.save.section('morning-evidence') as unknown as Ledger | undefined,
    );
    // Older checkpoints kept the last stop but no physical position or mounted flag.
    if (
        saved &&
        !saved.position &&
        game.hands().hand?.kind === 'stick' &&
        !game.hands().measured &&
        game.hands().at === game.site()
    )
        game.hands().mounted = true;
    helpButton.onclick = () => {
        if (!shell.clock.paused) {
            idle = 0;
            game.assist();
        }
    };
    let crossed = 0, jumpFromLanding: number | null = null;
    function flumeLanding() {
        if (Math.abs(z + 61.35) > 0.85 || Math.abs(y - 18.45) > 0.22) return null;
        return [-82.6, -78.75].find(cx => Math.abs(x - cx) < 0.59) ?? null;
    }
    function tick(dt: number) {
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
        [x, y, z] = pose.position;
        // A respawn, or any other single step of more than 2 m, starts arrival fresh. A running step does not.
        if (mapStepCuts(Math.hypot(x - prevX, y - prevY, z - prevZ), view.tookRespawn())) freshAim();
        yaw = pose.facing;
        grounded = pose.grounded;
        const speed = Math.hypot(pose.velocity[0], pose.velocity[2]);
        if (wasGrounded && pose.jumping) {
            jumpFromLanding ??= flumeLanding();
            cue('lift');
            idle = 0;
        }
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
        if (speed > 0.05 && grounded) {
            footfall += dt;
            if (footfall > (speed > 2 ? 0.38 : 0.51)) {
                footfall = 0;
                cue('step');
            }
        }
        if (bellTime && seconds >= bellTime && bellCount < 7) {
            cue('bell');
            bellCount++;
            bellTime += 0.65;
        }
        sync();
    }
    view.draw(game);
    view.startMovement([x, y, z], yaw, { stick: pad, knob: thumb, jump: jumpButton });
    const initial = view.step(0, 0, game);
    [x, y, z] = initial.position;
    yaw = initial.facing;
    grounded = initial.grounded;
    refresh();
    updateSmallMap(0, true);
    mark();
    checkpoint();
    if (game.hands().last?.correct && game.site() === 'brake') bellTime = 0.18;
    let remainder = 0;
    const fixedStep = 1 / 60;
    const off = shell.clock.on('tick', ({ dt }) => {
        let jumped = false;
        remainder += dt / 1000;
        while (remainder + 1e-10 >= fixedStep) {
            const prevX = x, prevY = y, prevZ = z;
            remainder -= fixedStep;
            tick(fixedStep);
            // A respawn snaps, including a drop that barely moves sideways. A long frame of running does not.
            if (mapStepCuts(Math.hypot(x - prevX, y - prevY, z - prevZ), view.tookRespawn())) jumped = true;
        }
        if (view.renderBetween(remainder / fixedStep)) syncProjection();
        updateSmallMap(dt, jumped);
    });
    return {
        place: placePlayer,
        frames: (after?: number) => view.movementLog(after),
        testGearlings: (count: 1 | 10) => view.testGearlings(count),
        standing: (): MorningEntry => ({ position: [x, y, z], facing: yaw }),
        read: () => ({
            visit,
            position: [x, y, z],
            nextPlace: getNextPlace(),
            movement: view.movementState(),
            picture: view.picture(),
            crossed,
            bellCount,
            sounds: soundLog.slice(),
            evidence: game.evidence(),
            places: placeBook,
            map: smallMap.read(),
        }),
        close() {
            checkpoint();
            active = false;
            freshAim();
            setNextPlace(null);
            offNextPlace();
            smallMap.destroy();
            off();
            offReturn();
            offSettings();
            events.abort();
            ui.remove();
            view.close();
        },
    };
}
