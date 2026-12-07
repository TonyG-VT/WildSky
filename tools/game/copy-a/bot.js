// Copy A's player bot, run inside the page (page.evaluate). It plays the roost lesson the way a child who knows the way
// would, through the game's own input: it taps what the lesson lets it tap (window.__game.roost.press, the same call a
// tap or click on the picture makes) and moves the child by clicking where to walk (walkTo, clickTrellis, clickBarrel:
// the player's own click-to-walk and its climbs and pushes). With `teleport` it skips the walks (a quick functional
// run); without it, it walks every step at the game's own pace, for the films.
//
// Options: { teleport, order: ['roof','barrel','grass'], stuckAt: null | 'turn1' (stop tapping in the first turn and
// let Tassel's help come), maxSeconds, mistakes: { turn1: 'from-one' } }
window.__copyABot = async function copyABot(opts = {}) {
    const g = window.__game;
    const r = g.roost;
    const log = [];
    const t0 = performance.now();
    const say = (what) => { log.push({ at: Math.round((r.state()?.snapshot?.t ?? 0) / 100) / 10, what }); };
    const frames = (n) => g.waitFrames(n);
    const snap = () => r.state().snapshot;
    const can = (id) => r.touchables().some((t) => t.id === id);
    const sleep = async (ms) => { const end = snap().t + ms; while (snap().t < end) await frames(4); };
    const until = async (pred, ms = 120000, what = '') => {
        const end = snap().t + ms;
        while (!pred()) {
            if (snap().t > end) throw new Error(`timed out waiting for ${what} (phase ${snap().phase})`);
            await frames(6);
        }
    };
    const busy = () => snap().gearlings.some((x) => x.where === 'hop');
    const press = async (id, gapMs = 650) => { await until(() => can(id), 60000, `${id} to be tappable`); r.press(id); say(`tap ${id}`); await sleep(gapMs); };
    const tell = async (n) => { await press(`bell.${n}`, 900); await press(`bell.${n}`, 900); await press('bar', 400); };
    const child = () => r.state().child;
    const near = (p, d) => { const c = child().pos; return Math.hypot(c[0] - p[0], c[2] - p[2]) < d; };
    async function walk(p, d = 0.6, ms = 90000, done = null) {
        if (opts.teleport) { r.place(p[0], p[1] ?? 0, p[2], p[3] ?? 0); await frames(10); return; }
        const ok = () => near(p, d) || (done && done());
        for (let tries = 0; tries < 4 && !ok(); tries++) {
            r.walkTo(p[0], p[1] ?? 0, p[2]);
            const end = snap().t + ms / 4;
            while (!ok() && snap().t < end) await frames(10);
        }
        if (!ok()) throw new Error(`couldn't walk to ${p.join(',')} (at ${child().pos.map((v) => v.toFixed(2)).join(',')})`);
    }
    const ROOST = [0.2, 0, 2.35];
    const order = opts.order ?? ['roof', 'barrel', 'grass'];

    // ---------- in: walk up to the roost
    say('start');
    await walk(ROOST, 0.7);
    await until(() => snap().phase === 'dawn-count', 60000, 'the dawn count');
    await sleep(500);
    // ---------- the dawn: count Rafi's three, tell him 3
    for (const id of ['gearling.01', 'gearling.02', 'gearling.03']) await press(id, 900);
    await until(() => snap().phase === 'dawn-tell' && can('bell.3'), 60000, 'the bell bar');
    await sleep(600);
    await tell(3);
    await until(() => snap().phase === 'finding', 120000, 'the finding');
    // ---------- find the seven, one group at a time, and bring each home
    for (const group of order) {
        say(`find ${group}`);
        if (group === 'roof') {
            if (opts.teleport) r.place(-21.2, 3.611, -2.4, 0);
            else { r.clickTrellis(); await until(() => child().pos[1] > 3.3 && child().mode === 'ground', 120000, 'the roof'); }
            await walk([-21.45, 3.611, -1.9], 0.35);
            await walk([-21.35, 3.611, -3.25], 0.35);
            await until(() => snap().following.length >= 2, 20000, 'the roof pair to follow');
            if (opts.teleport) r.place(-20.0, 0.03, -2.6, 90);
            else { r.clickTrellis(); await until(() => child().pos[1] < 0.5 && child().mode === 'ground' && !child().task, 120000, 'back down'); }
        } else if (group === 'barrel') {
            const b = r.barrel();
            await walk([b[0] - 1.2, b[1], b[2], 90], 0.5);
            if (opts.teleport) { r.place(b[0] - 1.3, b[1], b[2], 90); await frames(5); }
            r.clickBarrel();
            await until(() => r.state().nuggetOut, 40000, 'the barrel to tip over and Nugget to roll out');
            await sleep(1500);
            const n = r.gearling('gearling.06').pos;
            await walk([n[0], n[1], n[2] + 0.9], 0.5, 60000, () => snap().following.includes('gearling.06'));
            await until(() => snap().following.includes('gearling.06'), 20000, 'Nugget to follow');
        } else if (group === 'grass') {
            // in the long grass a child walks, looking (no running between them)
            r.runRoutes(false);
            for (const id of ['gearling.07', 'gearling.08', 'gearling.10', 'gearling.09']) {
                const q = r.gearling(id).pos;
                await walk([q[0], 0, q[2] + 0.8], 0.9);
                await until(() => snap().following.includes(id), 15000, `${id} to follow`);
            }
            r.runRoutes(opts.run ?? false);
        }
        // home
        await walk(ROOST, 0.8, 120000);
        await until(() => snap().following.length === 0, 30000, 'the followers to line up');
        // count them up from Rafi's number, as many turns as it takes
        for (let k = 0; k < 8; k++) {
            await until(() => (snap().phase === 'turn' && snap().line.length > 0 && !busy() && (can('board') || can('cover.5'))) || snap().phase === 'finding' || snap().phase === 'ten' || snap().phase === 'reveal', 180000, 'a turn');
            const s = snap();
            if (s.phase !== 'turn') break;
            if (opts.stuckAt === 'turn1' && !log.some((l) => l.what === 'stuck-done')) {
                // a stuck child: does nothing, then takes every step of Tassel's help
                say('stuck: waiting');
                await until(() => !!snap().help.offer || snap().help.level > 0, 60000, "Tassel's offer");
                say('stuck: offered');
                for (let lv = 0; lv < 8 && snap().phase === 'turn'; lv++) {
                    r.tassel(); say('tap tassel');
                    await sleep(4600);
                    const t = snap().help.target;
                    if (t && can(t) && snap().help.level >= 5) { r.press(t); say(`tap ${t} (shown)`); await sleep(900); }
                }
                log.push({ what: 'stuck-done' });
                window.__botStuckDone = true;
                continue;
            }
            const start = s.cover.down && can('cover.5') && !can('board') ? 'cover.5' : 'board';
            await press(start, 900);
            for (const id of s.line) await press(id, 1400);
            await until(() => !busy(), 30000, 'the hops');
            await sleep(800);
        }
    }
    // ---------- the count of ten, the bell, the jolt, the check, the last two
    await until(() => snap().phase === 'ten' && can('gearling.01'), 240000, 'the count of ten');
    await sleep(800);
    for (let p = 1; p <= 10; p++) { const id = snap().perches[p - 1].gearling; await press(id, 800); }
    await until(() => snap().phase === 'check' && snap().bar.open, 240000, 'the check');
    await sleep(1200);
    let s = snap();
    await tell(s.perches.filter((p) => p.gearling).length + s.line.length);
    await until(() => snap().phase === 'last-two' && snap().bar.open || snap().phase === 'thanks' || snap().phase === 'done', 240000, 'the last two');
    if (snap().phase === 'last-two') {
        await sleep(1200);
        s = snap();
        await tell(s.perches.filter((p) => p.gearling).length + s.line.length);
    }
    await until(() => snap().phase === 'done', 240000, 'the end');
    say('done');
    return { log, ms: performance.now() - t0, record: r.record() };
};
