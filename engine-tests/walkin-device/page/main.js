// Engine proofs 3 and 4: the proof page. It starts the way the game starts (src/main.ts): WebGPU only, the
// game's own stage (src/stage/stage.ts: boot, loading cover, warm-up, lost-device watch, frames on the game
// clock), the game's save (IndexedDB, src/game/save.ts) and the game's lost-device recovery
// (src/core/device-plan.ts, src/stage/device-recovery.ts). Then it plays one of the proofs' moments:
//
//   ?mode=walkin  the walk into Plum's bakery and back out (proof 3)
//   ?mode=cabin   the same into the grey-box ferry cabin (proof 3, W3)
//   ?mode=follow  four Gearlings following the walking child (proof 4)
//   ?mode=chimes  the count from the number home to ten on the perches, with chimes and saves (proof 4)
//   ?mode=boot    nothing moves: for a loss while loading (proof 4)
//   ?warm=plan|control   the warm-up plan, or only what the start of the route shows (proof 3's trap)
//   ?hold=1       the game clock waits for __proof.go() (pictures at a set game time)
//   ?salt=N       the probe's shader salt (probe.js): a new N makes every shader cold
import * as pc from 'playcanvas';
import { GameClock } from '../../../library/rh-game-clock/index.ts';
import { createRecoveryPlan } from '../../../src/core/device-plan.ts';
import { openPlayerSave, openPlayerStore } from '../../../src/game/save.ts';
import { webgpuAdapter } from '../../../src/stage/boot.ts';
import { raiseCover } from '../../../src/stage/cover.ts';
import { recoverDevice } from '../../../src/stage/device-recovery.ts';
import { startStage } from '../../../src/stage/stage.ts';
import { animate, FollowCamera, Followers, RouteWalker, WALK_SPEED } from './actors.js';
import { buildFerry, CABIN_ROUTE } from './cabin.js';
import { Heights } from './heights.js';
import { Board, Chimes, CHIME_GAP, Roost } from './roost.js';
import { cameraFrame, emissiveStrength, findNode, hideCollision, LIB, loadContainer, loadTexture, placeAt, setUpLight, Sky, walk } from './scene.js';
import { BAKERY_ROUTE, bakeryWalkIn } from './walkin.js';

const q = new URLSearchParams(location.search);
const MODE = q.get('mode') ?? 'walkin';
const WARM = q.get('warm') ?? 'plan';
const HOLD = q.get('hold') === '1';
const SECTION = 'proof';
const REOPENED = 'aw.gpu-reopened';
const FERRY_AT = new pc.Vec3(58, 6, -4);

const P = (window.__proof = {
    mode: MODE, warm: WARM, ready: false, done: false, phase: 'start', problem: null,
    errors: [], marks: [], track: [], saves: [], held: [], released: [], warmup: null, reopened: false
});
const now = () => performance.now();
const mark = (name, extra = null) => { P.marks.push([Math.round(now() * 10) / 10, name, extra]); window.__probe?.mark?.(name); };
const text = (err) => (err instanceof Error ? err.message : String(err));
const onError = (m) => { P.errors.push(String(m).slice(0, 300)); };
window.addEventListener('error', (e) => onError(`error: ${e.message}`));
window.addEventListener('unhandledrejection', (e) => onError(`rejection: ${text(e.reason)}`));
const consoleError = console.error.bind(console);
console.error = (...a) => { onError(`console: ${a.map(String).join(' ')}`); consoleError(...a); };

let watching = false;
let reopenedCount = 0;
function showMessage(kind) {
    P.problem = kind;
    // as the game's message does (src/page/gpu-reopen.ts): it watches for the graphics to come back (Chrome's block
    // after a second crash lasts about two minutes, measured) and opens the page again at the save then, or once
    // after a minute anyway (a fresh WebKit page gets graphics a dead one can't), with no tap needed
    if (kind === 'graphics' && !watching && reopenedCount < 4) {
        watching = true;
        const started = performance.now();
        const watch = async () => {
            if (performance.now() - started > 300000) return;
            const back = await webgpuAdapter();
            if (back.ok || performance.now() - started >= 60000) { mark(back.ok ? 'graphics back' : 'reopen after a minute'); reopenPage(reopenedCount + 1); return; }
            setTimeout(watch, 10000);
        };
        setTimeout(watch, 10000);
    }
    const box = document.getElementById('msg');
    box.hidden = false;
    box.querySelector('p').textContent = kind === 'browser'
        ? 'This browser can\'t show the game. Open it in Chrome or Safari.'
        : 'The pictures stopped working. Tap Try again.';
    box.querySelector('button').onclick = () => window.location.reload();
}

/** How many times in a row the page opened itself again for its graphics (0: it didn't). */
function takeReopened() {
    try {
        const was = Number(window.sessionStorage.getItem(REOPENED) ?? 0) || 0;
        window.sessionStorage.removeItem(REOPENED);
        return was;
    } catch {
        return 0;
    }
}
const waitMs = (ms) => new Promise((r) => setTimeout(r, ms));
function reopenPage(times) {
    try { window.sessionStorage.setItem(REOPENED, String(times)); } catch { /* the save still carries play on */ }
    window.location.reload();
}

async function start() {
    const reopened = takeReopened();
    reopenedCount = reopened;
    P.reopened = reopened;
    mark('start');
    let adapter = await webgpuAdapter();
    // opened again right after a GPU crash, the browser may still be making its graphics process again (Chrome,
    // measured): ask again for 3 s before saying the graphics keep failing (the message then watches for them)
    for (let i = 0; reopened && !adapter.ok && i < 3; i++) {
        await waitMs(1000);
        adapter = await webgpuAdapter();
        P.adapterTries = i + 2;
    }
    if (!adapter.ok) { onError(`no WebGPU: ${adapter.why}`); showMessage(reopened ? 'graphics' : 'browser'); return; }
    const canvas = document.getElementById('app');
    const clock = new GameClock({ speed: 1, onError: (e) => onError(`clock: ${text(e)}`) });
    if (HOLD) clock.pause('hold');
    let recovery = null;
    const stage = await startStage(canvas, clock, {
        still: false, maxPixelRatio: 1, base: './',
        onDeviceFailed: (why) => { onError(`graphics: ${why}`); if (!recovery) showMessage('graphics'); },
        onError
    });
    const { app, device, camera, frames } = stage;
    P.device = () => ({ type: device.deviceType, isWebGPU: device.isWebGPU, width: device.width, height: device.height, ratio: device.maxPixelRatio, adapter: adapter.adapter });
    mark('stage');

    const store = await openPlayerStore(false);
    const save = await openPlayerSave(store, onError);
    const saved = save.section(SECTION) ?? {};
    P.savedAtStart = saved;
    P.safeSpotAtStart = save.safeSpot();

    // ---------- the scene ----------
    const frame = cameraFrame(app, camera);
    camera.camera.fov = 50;
    camera.camera.farClip = 1500;
    const files = {
        ground: `${LIB}/aw-world-haven-ground/haven-ground.glb`, bakery: `${LIB}/aw-bakery/bakery.glb`,
        child: `${LIB}/aw-skywright/skywright.glb`, roost: `${LIB}/aw-roost-frame/roost-frame.glb`, perch: `${LIB}/aw-perch/perch.glb`,
        zoom: `${LIB}/aw-gearling-zoom/zoom.glb`, wag: `${LIB}/aw-gearling-wag/wag.glb`, hike: `${LIB}/aw-gearling-hike/hike.glb`, tock: `${LIB}/aw-gearling-tock/tock.glb`
    };
    P.phase = 'loading';
    const [loaded, hdr] = await Promise.all([
        Promise.all(Object.entries(files).map(async ([k, url]) => [k, await loadContainer(app, url)])).then(Object.fromEntries),
        loadTexture(app, `${LIB}/aw-env-sky/day-sky.hdr`, { mipmaps: false })
    ]);
    mark('loaded');
    const ground = loaded.ground.resource.instantiateRenderEntity();
    hideCollision(ground);
    app.root.addChild(ground);
    const sun = setUpLight(app, ground);
    const sky = new Sky(app, hdr);
    // ?noremake=1 (a planted fault for the picture check): the sky the chip drew is not made again after a loss
    if (q.get('noremake') !== '1') stage.deviceWatch.onRestored(() => { sky.make(); mark('sky made again'); });

    const bakeryRoot = loaded.bakery.resource.instantiateRenderEntity();
    hideCollision(bakeryRoot);
    placeAt(bakeryRoot, findNode(ground, 'place.bakery'));
    app.root.addChild(bakeryRoot);
    emissiveStrength(bakeryRoot, { glow_beads: 10, lamp_glow: 2.5 });
    const bakery = bakeryWalkIn(app, bakeryRoot);
    const ferry = buildFerry(app, device, FERRY_AT);

    const roostFrame = loaded.roost.resource.instantiateRenderEntity();
    placeAt(roostFrame, findNode(ground, 'place.roost-frame'));
    app.root.addChild(roostFrame);
    const board = new Board(app, device, findNode(ground, 'place.chalk-board').getPosition());
    const gearlingFiles = [loaded.zoom, loaded.wag, loaded.hike, loaded.tock];
    const roost = new Roost(app, roostFrame, loaded.perch, gearlingFiles, board);
    roost.show(typeof saved.home === 'number' ? saved.home : 3);

    const child = loaded.child.resource.instantiateRenderEntity();
    child.name = 'child';
    app.root.addChild(child);
    const playChild = animate(child, loaded.child, ['idle', 'walk'], 'idle');

    const found = ['gearling.07', 'gearling.08', 'gearling.09', 'gearling.10'].map((a) => findNode(ground, `anchor.${a}`).getPosition().clone());
    const followers = gearlingFiles.map((c, i) => {
        const e = c.resource.instantiateRenderEntity();
        e.name = `follower.${i}`;
        app.root.addChild(e);
        e.setPosition(found[i]);
        return { e, play: animate(e, c, ['move', 'blink'], 'blink'), home: found[i] };
    });
    const follow = new Followers(followers, { forward: 'z' });
    const heights = new Heights(ground);
    for (const f of followers) { const p = f.e.getPosition(); f.e.setPosition(p.x, heights.at(p.x, p.z, p.y), p.z); }
    mark('scene');

    // ---------- the moment this run plays ----------
    let walker = null;
    let inRoom = () => false;
    // a session plays the Gearlings following, then the count at the roost, in one page (D2.1); its save says which
    let moment = MODE === 'session' ? (saved.phase === 'chimes' ? 'chimes' : 'follow') : MODE;
    P.moment = () => moment;
    const standAtRoost = () => { child.setPosition(0.4, 0, 3.2); child.setEulerAngles(0, 90, 0); };
    const chimes = new Chimes();
    const routeWorld = (place, route) => route.map((p) => place.toWorld(p));
    if (MODE === 'walkin') {
        walker = new RouteWalker(child, playChild, routeWorld(bakery, BAKERY_ROUTE), { waitAt: { 6: 1.0 } });
        inRoom = (pos) => bakery.cameraInside(pos);
    } else if (MODE === 'cabin') {
        walker = new RouteWalker(child, playChild, routeWorld(ferry, CABIN_ROUTE), { waitAt: { 4: 1.0 } });
        inRoom = (pos) => ferry.cameraInside(pos);
    } else if (moment === 'follow') {
        const pts = [[0, -19.5], [0.5, -12.5], [4.5, -6.5], [6.5, 1.5], [2.5, 6.5], [-4.5, 5.5], [-6.5, -2.0], [-3.0, -8.5]]
            .map(([x, z]) => new pc.Vec3(x, heights.at(x, z, 0), z));
        // after a reload: back where the save says the child was last on safe ground
        const spot = P.safeSpotAtStart;
        if (spot && saved.following) pts.splice(0, 1, new pc.Vec3(spot.x, spot.y, spot.z));
        walker = new RouteWalker(child, playChild, pts, {});
        follow.following = !saved.following; // the save rule: followers go back to where they were found
        if (follow.following) save.setSection(SECTION, { ...saved, following: true, found: ['zoom', 'wag', 'hike', 'tock'] }).catch(() => undefined);
    } else {
        // the chimes, boot and idle moments: the child stands in front of the roost, facing it
        standAtRoost();
    }
    const fixedView = () => moment === 'chimes' || moment === 'boot' || moment === 'idle';
    const followCam = new FollowCamera(camera, child);
    const placeCamera = (dt) => {
        if (fixedView()) {
            camera.setPosition(0.9, 2.3, 7.4);
            camera.lookAt(0.9, 0.95, 0);
            return;
        }
        const heading = walker ? walker.yaw + 90 : 0;
        if (moment === 'follow') {
            // from ahead and to the side, so the child and the four behind it are all in the picture
            const t = child.getPosition();
            const r = heading * Math.PI / 180;
            const fx = Math.sin(r), fz = Math.cos(r);
            const want = new pc.Vec3(t.x + fx * 2.2 + fz * 4.2, t.y + 2.6, t.z + fz * 2.2 - fx * 4.2);
            followCam.pos = followCam.pos ? followCam.pos.lerp(followCam.pos, want, Math.min(1, dt * 2.5)) : want.clone();
            camera.setPosition(followCam.pos);
            camera.lookAt(t.x - fx * 1.6, t.y + 0.5, t.z - fz * 1.6);
            return;
        }
        followCam.update(dt, inRoom(camera.getPosition()), heading);
    };
    placeCamera(1);
    // the walk-ins' doors and rooms follow the child and the camera from the first frame
    bakery.update(0, child.getPosition(), camera.getPosition());
    ferry.update(0, child.getPosition(), camera.getPosition());

    // ---------- a lost graphics device: the game's own recovery ----------
    let lossCover = null;
    const snapshot = () => ({
        game: Math.round(clock.now * 1000) / 1000, perf: Math.round(now()),
        child: child.getPosition().toArray().map((v) => Math.round(v * 1e4) / 1e4),
        followers: followers.map((f) => f.e.getPosition().toArray().map((v) => Math.round(v * 1e4) / 1e4)),
        home: roost.home, board: board.drawn, chimes: chimes.played.length,
        size: [device.width, device.height, device.maxPixelRatio]
    });
    recovery = recoverDevice({
        app, device, plan: createRecoveryPlan({ reopened: reopened > 0 }), onError, now,
        hold(kind) { P.held.push({ kind, ...snapshot() }); clock.pause('device'); lossCover ??= raiseCover(); mark('hold', kind); },
        async restore() { mark('restore'); const r = await stage.warmUp(); P.rewarm = r; mark('restored'); },
        release() { lossCover?.lift(); lossCover = null; clock.resume('device'); P.released.push(snapshot()); mark('release'); },
        async reload() {
            mark('reload asked');
            await save.settled();
            // Chrome's graphics process takes a moment to come back after a crash: a page opened at once can miss it
            await waitMs(1500);
            reopenPage(now() >= 60000 ? 1 : reopened + 1);
        },
        message() { showMessage('graphics'); }
    });
    P.recovery = () => recovery.report();
    P.recoveryLog = () => recovery.log();

    // ---------- the warm-up behind the loading cover ----------
    const visitors = [child, ...followers.map((f) => f.e)];
    if (WARM === 'plan') {
        stage.warmStates([
            {
                // everything on the island and the ferry once, with the camera's culling off
                name: 'everything in view',
                enter() { this.c = camera.camera.frustumCulling; camera.camera.frustumCulling = false; for (const f of followers) f.e.enabled = true; },
                leave() { camera.camera.frustumCulling = this.c; }
            },
            bakery.rehearsal(camera, 'bakery: room shown, walls whole', false, visitors),
            bakery.rehearsal(camera, 'bakery: room shown, walls faded', true, visitors),
            ferry.rehearsal(camera, 'cabin: room shown, walls whole', false, visitors),
            ferry.rehearsal(camera, 'cabin: room shown, walls faded', true, visitors),
            roost.rehearsal(camera, 'roost: all ten home')
        ]);
    }
    P.phase = 'warming';
    mark('warm start');
    let generation = recovery.generation();
    let warmed = await stage.warmUp();
    await recovery.whenUp();
    while (recovery.generation() !== generation) {
        generation = recovery.generation();
        warmed = await stage.warmUp();
        await recovery.whenUp();
    }
    P.warmup = warmed;
    mark('warm end');
    stage.cover.thin();
    await frames.waitFrames(2);
    stage.cover.lift();
    mark('cover lifted');
    await frames.waitFrames(2);
    P.ready = true;
    P.phase = 'ready';
    mark('ready');

    // ---------- play ----------
    if (MODE === 'chimes' || MODE === 'session') await chimes.load().catch((e) => onError(`chimes: ${text(e)}`));
    let safeEvery = 0;
    let nextChimeAt = null;
    app.on('update', (dt) => {
        if (dt <= 0) return;
        if (walker && !walker.done) {
            const before = walker.travelled;
            walker.update(dt);
            if (moment === 'follow') {
                const p = child.getPosition();
                child.setPosition(p.x, heights.at(p.x, p.z, p.y), p.z);
            }
            follow.note(child.getPosition());
            follow.update(dt, (walker.travelled - before) / dt);
            safeEvery += dt;
            if (safeEvery >= 1) {
                safeEvery = 0;
                const p = child.getPosition();
                save.markSafeSpot({ place: 'proof', x: p.x, y: p.y, z: p.z, yaw: walker.yaw });
                save.write((s) => s).catch(() => undefined);
            }
            if (walker.done && MODE === 'session') {
                // the session's second moment: the count at the roost
                mark('route end');
                moment = 'chimes';
                walker = null;
                follow.following = false;
                standAtRoost();
                save.setSection(SECTION, { ...(save.section(SECTION) ?? {}), phase: 'chimes', following: false }).catch(() => undefined);
            } else if (walker.done && !P.done) { P.done = true; mark('route end'); }
        } else if (walker && moment === 'follow') {
            follow.update(dt, 0);
        }
        if (moment === 'chimes') {
            nextChimeAt ??= clock.now + 2000;
            if (clock.now >= nextChimeAt && roost.home < 11) {
                if (roost.home < 10) {
                    const n = roost.home + 1;
                    roost.show(n);
                    chimes.play(`chime-${String(n).padStart(2, '0')}`, clock.now);
                    mark('chime', n);
                    const entry = { n, at: Math.round(now()), stored: null };
                    P.saves.push(entry);
                    save.setSection(SECTION, { ...(save.section(SECTION) ?? {}), home: n }).then(() => { entry.stored = Math.round(now()); }, () => undefined);
                    nextChimeAt = clock.now + CHIME_GAP * 1000;
                } else {
                    chimes.play('bell-ten', clock.now);
                    mark('bell');
                    roost.home = 11; // the count is over
                    P.done = true;
                }
            }
        }
        for (const [name, place] of [['bakery', bakery], ['cabin', ferry]]) {
            const was = { shown: place.shown, faded: place.faded, door: place.doorAngle > 0 };
            place.update(dt, child.getPosition(), camera.getPosition());
            if (!was.door && place.doorAngle > 0) mark(`${name} door opens`);
            if (was.door && place.doorAngle === 0) mark(`${name} door shut`);
            if (!was.shown && place.shown) mark(`${name} room shown`);
            if (was.shown && !place.shown) mark(`${name} room hidden`);
            if (!was.faded && place.faded) mark(`${name} camera inside`);
            if (was.faded && !place.faded) mark(`${name} camera outside`);
        }
        placeCamera(dt);
    });
    P.chimes = () => chimes.played;
    frames.onFrame(() => {
        if (P.track.length > 20000) return;
        const s = snapshot();
        P.track.push([s.perf, s.game, s.child, s.followers, Math.min(10, s.home), s.board]);
    });
    P.go = () => { clock.resume('hold'); mark('go'); };
    P.pause = () => { clock.pause('test'); mark('test pause'); };
    P.resume = () => { clock.resume('test'); mark('test resume'); };
    P.state = () => ({ ...snapshot(), recovery: recovery.report(), done: P.done, problem: P.problem });
    P.sky = () => sky.made;
    P.sun = sun.light.castShadows;
    P.frame = () => ({ samples: frame.rendering.samples, hdr: frame.hdrFormat });
    if (moment === 'follow' || MODE === 'walkin' || MODE === 'cabin') mark('route start');
}

start().catch((err) => { onError(`start: ${text(err)}`); P.failed = true; });
