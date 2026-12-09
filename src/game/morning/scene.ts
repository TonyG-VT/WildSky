import type { Sky } from '../../world/sky/sky.ts';
import type { Shell } from '../shell.ts';
import { route, stops, weightPlaces, type Stop } from './route.ts';
import { playMorning, type Morning, type Checkpoint, type Action } from './play.ts';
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
const files = { lift, place, step: place, catch: catchSound, bell, help, chime };
const levels = ['world', 'attention', 'strategy', 'scaffold', 'steps', 'together'];
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
export async function morningScene(shell: Shell, visit: VisitId, sky: Sky) {
    const view = await workshop(shell, visit, sky),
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
        hint = element('output', 'morning-hint'),
        desk = element('div', 'morning-desk'),
        caption = element('p', 'morning-caption', desk),
        helpButton = element('button', 'morning-help'),
        pad = element('div', 'morning-pad'),
        thumb = element('i', 'morning-thumb', pad),
        jumpButton = element('button', 'morning-jump');
    caption.setAttribute('aria-live', 'polite');
    helpButton.textContent = words.actions.help;
    helpButton.dataset.act = 'help';
    pad.setAttribute('aria-label', 'Walk or run');
    jumpButton.textContent = '↑';
    jumpButton.setAttribute('aria-label', 'Jump');
    const map = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    map.setAttribute('class', 'morning-map');
    map.setAttribute('aria-label', mill ? 'Windmill paths' : 'Market square');
    const bounds = mill ? [-100, -79, 29, 42] : [-69, 0, 19, 22];
    map.setAttribute('viewBox', bounds.join(' '));
    ui.append(map);
    function dot(name: string, xx: number, zz: number, r: number, color: string) {
        const e = document.createElementNS(map.namespaceURI, 'circle') as SVGCircleElement;
        for (const [k, v] of Object.entries({ cx: xx, cy: zz, r, fill: color })) e.setAttribute(k, String(v));
        e.setAttribute('aria-label', name);
        map.append(e);
        return e;
    }
    const mapStops = mill
        ? (['rack', 'rail', 'pier', 'mound', 'flume', 'brake'] as const)
        : (['scale', 'weights'] as const);
    if (mill)
        for (const dest of ['pier', 'mound', 'flume', 'brake'] as const) {
            const trail = document.createElementNS(map.namespaceURI, 'polyline');
            trail.setAttribute(
                'points',
                [stops.rack.join(','), ...route('rack', dest, false).map((p) => p.x + ',' + p.z)].join(' '),
            );
            trail.setAttribute('fill', 'none');
            trail.setAttribute('stroke', '#c2ad81');
            trail.setAttribute('stroke-width', '0.38');
            map.append(trail);
        }
    const pins = new Map<string, SVGCircleElement>();
    for (const k of mapStops)
        pins.set(k, dot(words.stops[k], ...(stops[k] as [number, number]), 0.52, '#f3ca70'));
    if (!mill)
        weightPlaces.forEach(([wx, wz], i) =>
            pins.set('weight-' + i, dot('Weight stand ' + (i + 1), wx, wz, 0.38, '#eab751')),
        );
    const playerPin = dot('Skywright', 0, 0, 0.65, '#8cf4e4');
    document.body.append(ui);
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
    let [x, y, z] = saved?.position ?? [sx - 0.5, view.floor(sx, sz), sz + 0.75];
    let yaw = 160,
        velocity = 0,
        grounded = true,
        climbing = false,
        ledge = false,
        footfall = 0,
        stepTime = 0;
    let px = 0,
        pz = 0,
        padFinger: number | null = null;
    const keys = new Set<string>(),
        events = new AbortController(),
        opts = { signal: events.signal };
    const soundLog: { at: number; url: string; gain: number }[] = [];
    function cue(k: keyof typeof files) {
        const gain = k === 'step' ? 0.095 : k === 'bell' ? 0.62 : 0.5;
        soundLog.push({ at: shell.clock.now, url: files[k], gain });
        void shell.sound.clip(files[k], 'sound', { gain });
    }
    function checkpoint() {
        const snapshot = JSON.parse(JSON.stringify({ ...game.checkpoint(), position: [x, y, z] }));
        void shell.save
            .write((prev) => ({
                ...prev,
                sections: { ...prev.sections, [visit]: snapshot, 'morning-evidence': snapshot.rules.ledger },
            }))
            .catch((e) => shell.onError(String(e)));
    }
    function mark() {
        shell.save.markSafeSpot({ place: visit, x, y, z, yaw });
    }
    const offReturn = shell.safeSpots.onReturn((s) => {
        if (s.place === visit) {
            x = s.x;
            y = s.y;
            z = s.z;
            yaw = s.yaw;
            velocity = 0;
            grounded = true;
            climbing = false;
        }
    });
    const offSettings = shell.settings.onChange(() => {
        caption.hidden = !shell.settings.current().captions;
        caption.classList.toggle('big', shell.settings.current().bigCaptions);
    });
    function speech() {
        const s = game.hands(),
            r = game.state().round,
            p = r?.problem;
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
        if (shell.clock.paused) return;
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
            const d = drag,
                dist = (e.clientX - d.px) * d.dx + (e.clientY - d.py) * d.dy;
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
                if (drag.id === 'dial' && !drag.moved) game.dial((drag.origin + 1) % 11);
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
    function sync() {
        for (const { key, el } of marks) {
            const node = view.anchors.get(key)!;
            const pt = view.screen(node);
            el.hidden = !reach(key) || pt.x < 0 || pt.x > innerWidth || pt.y < 0 || pt.y > innerHeight;
            el.style.left = pt.x + 'px';
            el.style.top = pt.y + 'px';
        }
        for (const h of hits) {
            const node = view.anchors.get(h.action.target);
            if (!node || !reach(h.action.target)) {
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
        const s = game.hands(),
            near = mapStops.find((k) => Math.hypot(x - stops[k][0], z - stops[k][1]) < 2.65);
        title.hidden =
            !near || s.phase === 'done' || (!!s.last?.correct && game.state().round?.template === 'brake');
        if (near) title.textContent = words.stops[near];
        playerPin.setAttribute('cx', String(x));
        playerPin.setAttribute('cy', String(z));
        const busy = s.phase === 'plan' && (!!s.hand || !!drag);
        helpButton.hidden =
            busy ||
            s.phase === 'show' ||
            s.phase === 'done' ||
            s.phase === 'return' ||
            !!s.last?.correct ||
            game.state().help === 'together';
        helpButton.classList.toggle('offered', !busy && (idle > 12 || (s.misses ?? 0) > 1));
        const speechLine =
            helpButton.classList.contains('offered') &&
            s.phase === 'plan' &&
            game.state().help === 'world' &&
            idle > 14 &&
            idle < 18
                ? words.steps.idle
                : speech();
        if (caption.textContent !== speechLine) caption.textContent = speechLine;
        const a = game.state().round?.problem,
            station = game.site();
        const goal =
            s.phase === 'return'
                ? a?.kind === 'balance'
                    ? 'weights'
                    : a?.mode === 'gauge'
                      ? 'pier'
                      : 'rack'
                : s.phase === 'answer'
                  ? a?.mode === 'order'
                      ? 'rail'
                      : station
                  : a?.mode === 'order' && s.hand
                    ? 'rail'
                    : s.hand?.kind === 'stick'
                      ? s.measured
                          ? 'rack'
                          : station
                      : s.hand?.kind === 'spare'
                        ? station
                        : a?.kind === 'balance'
                          ? s.hand
                              ? 'scale'
                              : 'weights'
                          : a?.mode === 'gauge'
                            ? 'brake'
                            : 'rack';
        for (const [key, pin] of pins) pin.setAttribute('stroke', key === goal ? '#fff5cf' : 'none');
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
            close: (other) =>
                void shell.places.go(other ? 'bea-weights' : 'shell-view').catch((e) => shell.onError(String(e))),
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
    function jump() {
        if (!shell.clock.paused && (grounded || climbing)) {
            velocity = 6.5;
            grounded = false;
            climbing = false;
            airborneAtFlume = y >= 18.2 && Math.abs(z + 61.35) < 1;
            launchX = x;
            airPeak = y;
            cue('lift');
            idle = 0;
        }
    }
    jumpButton.onpointerdown = (e) => {
        e.preventDefault();
        jump();
    };
    document.addEventListener(
        'keydown',
        (e) => {
            if (shell.clock.paused || e.altKey || e.metaKey || e.ctrlKey) return;
            if (
                [
                    'KeyW',
                    'KeyA',
                    'KeyS',
                    'KeyD',
                    'ArrowUp',
                    'ArrowDown',
                    'ArrowRight',
                    'ArrowLeft',
                    'ShiftLeft',
                    'ShiftRight',
                    'Space',
                ].includes(e.code)
            ) {
                e.preventDefault();
                keys.add(e.code);
                if (e.code === 'Space' && !e.repeat) jump();
            }
        },
        opts,
    );
    window.addEventListener('keyup', (e) => keys.delete(e.code), opts);
    const resetPad = () => {
        padFinger = null;
        px = pz = 0;
        thumb.style.transform = 'translate(-50%,-50%)';
    };
    window.addEventListener(
        'blur',
        () => {
            keys.clear();
            resetPad();
        },
        opts,
    );
    function steer(e: PointerEvent) {
        const b = pad.getBoundingClientRect(),
            dx = e.clientX - b.x - b.width / 2,
            dz = e.clientY - b.y - b.height / 2;
        const d = Math.max(b.width * 0.34, Math.hypot(dx, dz));
        px = dx / d;
        pz = dz / d;
        thumb.style.transform = 'translate(calc(-50% + ' + px * 27 + 'px),calc(-50% + ' + pz * 27 + 'px))';
    }
    pad.onpointerdown = (e) => {
        padFinger = e.pointerId;
        pad.setPointerCapture(e.pointerId);
        steer(e);
    };
    pad.onpointermove = (e) => {
        if (e.pointerId === padFinger) steer(e);
    };
    pad.onlostpointercapture = resetPad;
    const ladders = [
        [-94.9, -46.75, 15],
        [-82.6, -61.85, 18.45],
        [-78.75, -61.85, 18.45],
    ];
    function floorAt(xx: number, zz: number) {
        let f = view.floor(xx, zz);
        if (mill && y >= 14.78 && xx >= -95.35 && xx <= -90.65 && zz >= -47.42 && zz <= -45.37)
            f = Math.max(f, 15);
        if (
            mill &&
            y >= 18.22 &&
            [-82.6, -78.75].some((l) => Math.abs(xx - l) < 0.58) &&
            Math.abs(zz + 61.53) < 0.82
        )
            f = Math.max(f, 18.45);
        return f;
    }
    let crossed = 0,
        launchX = 0,
        airPeak = 0,
        airborneAtFlume = false;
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
        let dx =
            px +
            Number(keys.has('KeyD') || keys.has('ArrowRight')) -
            Number(keys.has('KeyA') || keys.has('ArrowLeft'));
        let dz =
            pz +
            Number(keys.has('KeyS') || keys.has('ArrowDown')) -
            Number(keys.has('KeyW') || keys.has('ArrowUp'));
        const n = Math.hypot(dx, dz),
            run = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(px, pz) > 0.78;
        const speed = run ? 5.3 : 2.8;
        if (n > 1) {
            dx /= n;
            dz /= n;
        }
        const ladder = mill ? ladders.find(([lx, lz]) => Math.hypot(x - lx, z - lz) < 0.57) : undefined;
        if (dz >= -0.3 || Math.abs(dx) > 0.2) ledge = false;
        if (
            ladder &&
            dz < -0.3 &&
            Math.abs(dx) < 0.2 &&
            (grounded || climbing || ledge) &&
            Math.hypot(x - ladder[0], z - ladder[1]) < 0.24
        ) {
            x = ladder[0];
            z = ladder[1];
            climbing = true;
            grounded = false;
            y = Math.min(ladder[2], y + dt * 3.2);
            velocity = 0;
            if (y === ladder[2]) {
                climbing = false;
                grounded = true;
                ledge = true;
            }
        } else {
            climbing = false;
            const wall = mill ? [-86, -48, 3.1] : [-56, 17, 0.86];
            const qx = x + dx * speed * dt - wall[0],
                qz = z + dz * speed * dt - wall[1],
                dist = Math.hypot(qx, qz);
            if (dist < wall[2] && dist > 0.001) {
                const inward = (dx * qx + dz * qz) / dist;
                if (inward < 0) {
                    dx -= (inward * qx) / dist;
                    dz -= (inward * qz) / dist;
                }
            }
            x = clamp(x + dx * speed * dt, bounds[0] + 0.4, bounds[0] + bounds[2] - 0.4);
            z = clamp(z + dz * speed * dt, bounds[1] + 0.4, bounds[1] + bounds[3] - 0.4);
            const f = floorAt(x, z);
            velocity -= 14 * dt;
            y += velocity * dt;
            if (y <= f + 0.015) {
                y = f;
                velocity = 0;
                grounded = true;
            } else grounded = false;
        }
        if (airborneAtFlume) {
            airPeak = Math.max(airPeak, y);
            if (grounded) {
                if (Math.abs(x - launchX) > 2.4 && y >= 18.3 && airPeak > 19) crossed++;
                airborneAtFlume = false;
            }
        }
        if (n > 0.05) {
            yaw = (Math.atan2(dx, dz) * 180) / Math.PI;
            idle = 0;
            stepTime += dt;
            footfall += dt;
            if (footfall > (run ? 0.38 : 0.51) && grounded) {
                footfall = 0;
                cue('step');
            }
        }
        if (bellTime && seconds >= bellTime && bellCount < 7) {
            cue('bell');
            bellCount++;
            bellTime += 0.65;
        }
        view.pose(
            x,
            y,
            z,
            yaw,
            stepTime * 8,
            n > 0.05 || !grounded,
            climbing ? 'climb_up' : !grounded ? 'jump' : run ? 'run' : 'walk',
        );
        view.frame(dt, seconds, game, n > 0.05);
        sync();
    }
    view.draw(game);
    view.pose(x, y, z, yaw, 0, false);
    view.frame(0, 0, game, false, true);
    refresh();
    mark();
    checkpoint();
    if (game.hands().last?.correct && game.site() === 'brake') bellTime = 0.18;
    const off = shell.clock.on('tick', ({ dt }) => {
        const steps = Math.ceil(dt / 32);
        for (let i = 0; i < steps; i++) tick(dt / steps / 1000);
    });
    return {
        read: () => ({
            visit,
            position: [x, y, z],
            picture: view.picture(),
            crossed,
            bellCount,
            sounds: soundLog.slice(),
            evidence: game.evidence(),
        }),
        close() {
            checkpoint();
            active = false;
            off();
            offReturn();
            offSettings();
            events.abort();
            ui.remove();
            view.close();
        },
    };
}
