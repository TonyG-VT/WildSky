import type { Sky } from '../../world/sky/sky.ts';
import type { Shell } from '../shell.ts';
import { route, stops, type Leg, type Stop } from './route.ts';
import { playMorning, type Checkpoint, type Morning, type Action } from './play.ts';
import type { Ledger, VisitId } from './adapter.ts';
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

const soundFiles = { lift, place, step: place, catch: catchSound, chime, help, bell };
const helpLevels = ['world', 'attention', 'strategy', 'scaffold', 'steps', 'together'];
export async function morningScene(shell: Shell, visit: VisitId, sky: Sky) {
    const view = await workshop(shell, visit, sky),
        mill = visit === 'mill-morning';
    const ui = document.createElement('section');
    ui.className = 'morning-ui';
    const title = document.createElement('h2');
    title.className = 'morning-place';
    const desk = document.createElement('div');
    desk.className = 'morning-desk';
    const caption = document.createElement('p');
    caption.className = 'morning-caption';
    caption.setAttribute('aria-live', 'polite');
    const hint = document.createElement('output');
    hint.className = 'morning-hint';
    const verbs = document.createElement('div');
    verbs.className = 'morning-verbs';
    desk.append(caption, verbs);
    ui.append(title, hint, desk);
    document.body.append(ui);
    const saved = shell.save.section(visit) as unknown as Checkpoint | undefined;
    let game: Morning,
        active = true,
        seconds = 0,
        stride = 0,
        yaw = 155,
        travel: Leg[] = [],
        awaitJump = false;
    let localReach = false,
        hopTime = 0,
        footfall = 0,
        celebration = 0;
    const keys = new Set<string>();
    let x = 0,
        y = 0,
        z = 0,
        elapsed = 0,
        legDuration = 0,
        origin = [0, 0, 0],
        onArrival: (() => void) | null = null;
    let shown: HTMLElement[] = [],
        bellCount = 0,
        bellTime = 0,
        animated = false,
        sliding: false | string = false;
    const events = new AbortController(),
        soundLog: { at: number; url: string; gain: number }[] = [];
    function cue(k: keyof typeof soundFiles) {
        const url = soundFiles[k],
            gain = k === 'bell' ? 0.62 : k === 'step' ? 0.11 : k === 'help' ? 0.45 : 0.55;
        soundLog.push({ at: shell.clock.now, url, gain });
        void shell.sound.clip(url, 'sound', { gain });
    }
    function endpoint(p: Leg) {
        return [p.x, p.deck ?? view.floor(p.x, p.z), p.z];
    }
    function beginLeg() {
        const p = travel[0];
        if (!p) {
            const done = onArrival;
            onArrival = null;
            awaitJump = false;
            done?.();
            return;
        }
        origin = [x, y, z];
        elapsed = 0;
        const end = endpoint(p);
        legDuration = Math.max(0.1, Math.hypot(end[0] - x, end[1] - y, end[2] - z) / (p.jump ? 3.9 : 3.5));
        awaitJump = !!p.jump;
        yaw = (Math.atan2(end[0] - x, end[2] - z) * 180) / Math.PI;
        controls();
    }
    function trip(to: Stop, done: () => void) {
        const s = game.hands(),
            calm =
                s.helped ||
                !game.evidence().skills.ME1?.rows.some((r) => r.firstResult.correct && r.highest === 'world');
        localReach = false;
        travel = route(s.at, to, calm);
        // Stand to the side of the working face so both bolt ends and the pans stay visible.
        travel = travel.map((p) => ({ ...p }));
        if (travel.length) travel[travel.length - 1].x -= 0.9;
        onArrival = done;
        view.draw(game);
        beginLeg();
    }
    function button(action: Action) {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.act = action.id;
        b.setAttribute('aria-label', action.label);
        if (action.target) {
            b.className = 'morning-hit';
            b.dataset.target = action.target;
            b.title = action.label;
            ui.append(b);
            shown.push(b);
        } else {
            b.textContent = action.label;
            verbs.append(b);
        }
        b.onclick = () => {
            if (!active || shell.clock.paused || (onArrival && !awaitJump)) return;
            if (action.target) {
                const item = view.anchors.get(action.target);
                if (item) {
                    const pos = item.getPosition();
                    localReach = true;
                    onArrival = () => {
                        localReach = false;
                        action.act();
                    };
                    travel = [{ x: pos.x - 0.18, z: pos.z + 0.39 }];
                    beginLeg();
                    return;
                }
            }
            action.act();
        };
        return b;
    }
    function captionText() {
        const s = game.hands(),
            r = game.state().round,
            p = r?.problem;
        if (s.phase === 'done') return mill ? words.feedback.mill : words.feedback.market;
        if (s.phase === 'answer' && s.last) {
            const w = s.last.world;
            if (s.last.correct) {
                if (w.kind === 'gauge') return words.feedback.mill;
                if (r?.template === 'both-sides') return words.feedback.market;
                if (w.kind === 'pans') return w.left + ' = ' + w.right;
                if (w.kind === 'brace') return words.feedback.fit;
                return words.feedback.ordered;
            }
            if (s.last.slips.includes('stick-off-bolt') || (w.kind === 'brace' && w.fit === 'fits'))
                return words.feedback.measure;
            if (w.kind === 'brace' && w.fit !== 'fits') return words.feedback[w.fit];
            if (w.kind === 'pans') return words.feedback.pans;
            return w.kind === 'rack' ? words.feedback.rack : words.feedback.gauge;
        }
        const level = helpLevels.indexOf(game.state().help);
        if (level > 0 && p) {
            const kind =
                p.kind === 'balance'
                    ? 'pans'
                    : p.mode === 'order'
                      ? 'rack'
                      : p.mode === 'gauge'
                        ? 'gauge'
                        : p.mode === 'fit'
                          ? 'fit'
                          : 'brace';
            return words.help[kind][level - 1];
        }
        if (!r) return '';
        const line = words.rounds[r.template as keyof typeof words.rounds];
        return p?.kind === 'balance' ? speakAmounts(line, p) : line;
    }
    function controls() {
        shown.forEach((el) => el.remove());
        shown = [];
        verbs.replaceChildren();
        const s = game.hands(),
            r = game.state().round;
        title.textContent = words.stops[s.at];
        const speech = captionText();
        caption.textContent = speech;
        caption.hidden = !shell.settings.current().captions;
        hint.textContent = '';
        if (onArrival) {
            if (awaitJump) button({ id: 'jump', label: words.actions.jump, act: jump });
            return;
        }
        if (s.phase === 'plan' && r?.problem.kind === 'balance' && r.problem.mode !== 'show')
            hint.textContent = r.problem.left.join(' + ') + ' = ' + r.problem.right.join(' + ');
        if (r?.problem.mode === 'gauge') hint.textContent = s.last?.correct ? '4 + 3 = 7' : String(s.dial);
        if (!!r && game.actions().some((a) => a.target)) hint.textContent = words.actions.mechanic;
        for (const a of game.actions()) button(a);
        if (bellTime > 0 && seconds < celebration)
            verbs.querySelector<HTMLButtonElement>('[data-act="next"]')?.setAttribute('disabled', '');
        syncHits();
    }
    function jump() {
        if (awaitJump) {
            awaitJump = false;
            cue('lift');
            controls();
        }
    }
    function syncHits() {
        for (const b of shown) {
            const node = view.anchors.get(b.dataset.target!);
            if (!node) {
                b.hidden = true;
                continue;
            }
            const p = view.screen(node);
            b.hidden = p.x < 17 || p.x > window.innerWidth - 17 || p.y < 17 || p.y > window.innerHeight - 17;
            b.style.left = p.x + 'px';
            b.style.top = p.y + 'px';
        }
    }
    function checkpoint() {
        const snapshot = JSON.parse(JSON.stringify(game.checkpoint()));
        // One write keeps both visits' evidence and the matching physical checkpoint together.
        void shell.save
            .write((previous) => ({
                ...previous,
                sections: { ...previous.sections, [visit]: snapshot, 'morning-evidence': snapshot.rules.ledger },
            }))
            .catch(() => {});
    }
    function change() {
        if (!active) return;
        const s = game.hands(),
            r = game.state().round;
        if (s.phase === 'answer' && s.last?.correct && r?.template === 'brake' && bellTime === 0) {
            bellTime = seconds + 0.4;
            celebration = seconds + 6.8;
        }
        view.draw(game);
        controls();
        checkpoint();
    }
    game = playMorning(
        visit,
        shell.params.seed,
        {
            change,
            trip,
            sound: cue,
            close: (other) => {
                void shell.places.go(other ? 'bea-weights' : 'shell-view').catch((e) => shell.onError(String(e)));
            },
        },
        saved,
        shell.save.section('morning-evidence') as unknown as Ledger | undefined,
    );
    // An interrupted return still has to carry the failed load back. The first release stays in the ledger.
    if (game.hands().phase === 'return') game.hands().phase = 'answer';
    const initial = game.hands().at;
    [x, z] = stops[initial];
    x -= 0.9;
    y = initial === 'brake' ? 15 : view.floor(x, z);
    view.draw(game);
    view.pose(x, y, z, yaw, 0, false);
    view.frame(0, 0, game, false, true);
    controls();
    if (
        game.hands().phase === 'answer' &&
        game.state().round?.template === 'brake' &&
        game.hands().last?.correct
    ) {
        bellTime = 0.4;
        celebration = 6.8;
        controls();
    }
    function tick(dt: number) {
        if (!active || dt <= 0) return;
        seconds += dt;
        let moving = false;
        if (travel.length && !awaitJump) {
            const p = travel[0],
                end = endpoint(p);
            elapsed += dt;
            const t = Math.min(1, elapsed / legDuration);
            x = origin[0] + (end[0] - origin[0]) * t;
            z = origin[2] + (end[2] - origin[2]) * t;
            y =
                p.deck !== undefined || p.jump || Math.abs(origin[1] - view.floor(origin[0], origin[2])) > 0.45
                    ? origin[1] + (end[1] - origin[1]) * t
                    : view.floor(x, z);
            if (p.jump) y += 0.99 * 4 * t * (1 - t);
            moving = true;
            stride += dt * 10;
            if (t === 1) {
                travel.shift();
                beginLeg();
            }
        }
        if (!onArrival && game.hands().phase === 'plan') {
            const dx =
                Number(keys.has('ArrowRight') || keys.has('KeyD')) -
                Number(keys.has('ArrowLeft') || keys.has('KeyA'));
            const dz =
                Number(keys.has('ArrowDown') || keys.has('KeyS')) -
                Number(keys.has('ArrowUp') || keys.has('KeyW'));
            const [ax, az] = stops[game.hands().at],
                speed = (2.6 * dt) / Math.max(1, Math.hypot(dx, dz));
            if (dx || dz) {
                x = Math.max(ax - 2.2, Math.min(ax + 2.2, x + dx * speed));
                z = Math.max(az - 0.15, Math.min(az + 1.25, z + dz * speed));
                moving = true;
                yaw = (Math.atan2(dx, dz) * 180) / Math.PI;
                stride += dt * 9;
            }
            if (moving || hopTime > 0) {
                y = game.hands().at === 'brake' ? 15 : view.floor(x, z);
                if (hopTime > 0) {
                    hopTime = Math.max(0, hopTime - dt);
                    y += 0.6 * Math.sin((Math.PI * hopTime) / 0.65);
                }
            }
        }
        if (moving) {
            footfall += dt;
            if (footfall > 0.46) {
                footfall = 0;
                cue('step');
            }
        }
        if (celebration && seconds >= celebration) {
            celebration = 0;
            controls();
        }
        if (bellTime > 0 && bellCount < 7 && seconds >= bellTime) {
            cue('bell');
            bellCount++;
            bellTime += 0.65;
            if (bellCount === 7) controls();
        }
        const leg = travel[0];
        const motion = leg?.jump
            ? 'jump'
            : leg && Math.hypot(leg.x - origin[0], leg.z - origin[2]) < 0.1
              ? y < origin[1]
                  ? 'climb_down'
                  : 'climb_up'
              : localReach
                ? 'walk'
                : 'run';
        view.pose(x, y, z, moving ? yaw : 155, stride, moving, motion);
        view.frame(dt, seconds, game, !!onArrival && !localReach);
        syncHits();
        animated = true;
    }
    const off = shell.clock.on('tick', ({ dt }) => tick(dt / 1000));
    const offSettings = shell.settings.onChange(controls);
    document.addEventListener(
        'keydown',
        (e) => {
            if (!active || shell.clock.paused || e.ctrlKey || e.altKey || e.metaKey) return;
            if (
                ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
                    e.code,
                )
            ) {
                e.preventDefault();
                keys.add(e.code);
            }
            if (
                e.code === 'Space' &&
                !e.repeat &&
                (awaitJump || e.target === document.body || e.target === canvas)
            ) {
                e.preventDefault();
                if (awaitJump) jump();
                else if (!onArrival) hopTime = 0.65;
            }
        },
        { signal: events.signal },
    );
    window.addEventListener('keyup', (e) => keys.delete(e.code), { signal: events.signal });
    window.addEventListener('blur', () => keys.clear(), { signal: events.signal });
    const canvas = shell.stage.app.graphicsDevice.canvas as HTMLCanvasElement;
    // Dragging the physical ring or the stick's foot is equivalent to turning it one notch at a time.
    let dragX = 0,
        dragValue = 0,
        pixelsPerBlock = 1;
    canvas.addEventListener(
        'pointerdown',
        (e) => {
            const s = game.hands(),
                p = game.state().round?.problem;
            if (shell.clock.paused || onArrival || s.phase !== 'plan') return;
            if (p?.mode === 'gauge' && s.at === 'brake') {
                const dial = view.anchors.get('dial');
                if (!dial) return;
                const at = view.screen(dial);
                if (Math.hypot(e.clientX - at.x, e.clientY - at.y) > 40) return;
                sliding = 'dial';
                dragX = e.clientX;
                dragValue = s.dial;
                pixelsPerBlock = 16;
                canvas.setPointerCapture(e.pointerId);
                return;
            }
            if (s.hand?.kind !== 'stick' || p?.mode !== 'stick') return;
            const foot = view.anchors.get('stick-foot'),
                ring = view.anchors.get('ring');
            const near = view.anchors.get('bolts'),
                far = view.anchors.get('far-bolt');
            if (!foot || !ring || !near || !far) return;
            const f = view.screen(foot),
                r = view.screen(ring),
                a = Math.hypot(f.x - e.clientX, f.y - e.clientY),
                b = Math.hypot(r.x - e.clientX, r.y - e.clientY);
            if (Math.min(a, b) > 30) return;
            sliding = b <= a ? 'collar' : 'start';
            pixelsPerBlock = (view.screen(far).x - view.screen(near).x) / (p.end - p.bolt);
            dragX = e.clientX;
            dragValue = sliding === 'collar' ? s.collar : s.start;
            canvas.setPointerCapture(e.pointerId);
        },
        { signal: events.signal },
    );
    canvas.addEventListener(
        'pointermove',
        (e) => {
            if (!sliding || onArrival || shell.clock.paused) return;
            const val = dragValue + Math.round((e.clientX - dragX) / pixelsPerBlock);
            if (sliding === 'dial') {
                const target = Math.min(10, Math.max(0, val));
                while (target !== game.hands().dial)
                    game.actions()
                        .find((a) => a.id === (target > game.hands().dial ? 'inc' : 'dec'))!
                        .act();
                return;
            }
            if (val !== game.hands()[sliding as 'start' | 'collar'])
                game.slide(sliding as 'start' | 'collar', val);
        },
        { signal: events.signal },
    );
    canvas.addEventListener(
        'lostpointercapture',
        () => {
            sliding = false;
        },
        { signal: events.signal },
    );
    return {
        read: () => ({
            visit,
            at: game.hands().at,
            hands: structuredClone(game.hands()),
            state: game.state(),
            trip: !!onArrival,
            jump: awaitJump,
            position: [x, y, z],
            tilt: view.tilt(),
            bellCount,
            sounds: soundLog.slice(),
            evidence: game.evidence(),
            animated,
        }),
        close() {
            active = false;
            off();
            offSettings();
            events.abort();
            ui.remove();
            view.close();
        },
    };
}
