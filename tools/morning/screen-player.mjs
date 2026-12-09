// Playwright steers the same thumb pad and touches the same visible handles as a child.
// The map dot, seams in the timber, marked bolt spacing and Bea's slate are the bot's observations.
import assert from 'node:assert/strict';
export function screenPlayer(page, step, observe = async (_name) => {}, realTime = false) {
    const target = (id) => page.locator('[data-act="' + id + '"]:visible');
    const visible = async (id) => (await target(id).count()) > 0;
    const center = async (locator) => {
        const b = await locator.boundingBox();
        assert.ok(b, 'Visible object required');
        return [b.x + b.width / 2, b.y + b.height / 2];
    };
    const pin = async (name) =>
        page
            .locator('.morning-map circle[aria-label="' + name + '"]')
            .first()
            .evaluate((e) => [+e.getAttribute('cx'), +e.getAttribute('cy')]);
    const player = () => pin('Skywright');
    const log = [],
        times = [];
    let touchSession;
    async function finger(type, x, y) {
        touchSession ??= await page.context().newCDPSession(page);
        await touchSession.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 6, radiusY: 6 }],
        });
    }
    async function walk(xx, zz) {
        let [x, z] = await player();
        const [jx, jz] = await center(page.locator('.morning-pad'));
        if (Math.hypot(x - xx, z - zz) < 0.09) return;
        await finger('touchStart', jx, jz);
        try {
            for (let attempt = 0; attempt < 40; attempt++) {
                const dist = Math.hypot(xx - x, zz - z);
                if (dist < 0.09) break;
                const ease = realTime && dist < 0.8;
                const radius = ease ? Math.max(4, Math.min(22, dist * 32)) : 36;
                await finger('touchMove', jx + (radius * (xx - x)) / dist, jz + (radius * (zz - z)) / dist);
                const speed = ease ? (2.8 * radius) / (92 * 0.34) : 5.3;
                await step(Math.min(450, Math.max(17, (dist / speed) * 1000)));
                if (ease) await finger('touchMove', jx, jz);
                [x, z] = await player();
                if (attempt === 39) throw Error('Could not walk to ' + [xx, zz] + ' from ' + [x, z]);
            }
        } finally {
            await finger('touchEnd');
        }
    }
    const wait = async (ms = 320) => step(ms);
    async function tap(id) {
        const loc = target(id);
        if (!(await loc.count())) {
            await wait(260);
        }
        if (!(await loc.count()))
            throw Error(
                'Missing visible ' +
                    id +
                    ' at ' +
                    (await player()) +
                    ' | ' +
                    (await page.locator('.morning-caption').innerText()) +
                    ' | handles ' +
                    (await page.locator('[data-act]:visible').evaluateAll((es) => es.map((e) => e.dataset.act))),
            );
        const [x, y] = await center(loc);
        await page.touchscreen.tap(x, y);
        await wait(110);
        log.push(id);
    }
    async function drag(id, dest) {
        const [x, y] = await center(target(id));
        await finger('touchStart', x, y);
        for (let i = 1; i <= 5; i++)
            await finger('touchMove', x + ((dest[0] - x) * i) / 5, y + ((dest[1] - y) * i) / 5);
        await finger('touchEnd');
        await wait(140);
        log.push('drag-' + id);
    }
    async function go(name, ox = 0, oz = 0.6) {
        const [x, z] = await pin(name);
        await walk(x + ox, z + oz);
        await wait(240);
    }
    async function trail(dest, back = false, upper = false) {
        const k = { 'Stone pier': 0, 'Spring mound': 1, 'Under the flume': 2, 'Mill brake': 3 }[dest];
        const points = await page.locator('.morning-map polyline').nth(k).getAttribute('points');
        let path = points.split(' ').map((v) => v.split(',').map(Number));
        if (dest === 'Under the flume' && !upper)
            path = [path[0], [-90, -40.6], [-81, -40.4], [-76.5, -44], [-75.7, -52], path.at(-1)];
        if (back) path.reverse();
        for (let i = 0; i < path.length; i++) {
            const point = path[i],
                last = path[i - 1];
            // The high route has two ladders and a gap. Climb with the pad, jump across with Space.
            if (last && point[0] === last[0] && point[1] === last[1]) {
                if (dest === 'Mill brake' || (upper && ((!back && point[0] < -80) || (back && point[0] > -80)))) {
                    await page.keyboard.down('w');
                    await step(2500);
                    await page.keyboard.up('w');
                }
                continue;
            }
            const overGap =
                upper &&
                last &&
                Math.abs(last[0] - point[0]) > 3 &&
                Math.abs(last[1] + 61.35) < 0.1 &&
                Math.abs(point[1] + 61.35) < 0.1;
            if (overGap) {
                await page.locator('.morning-jump').tap();
                log.push('jump');
            }
            await walk(point[0], point[1] + (i === path.length - 1 ? 0.36 : 0));
            if (overGap) await wait(440);
        }
        await wait(300);
    }
    const marks = async (key) =>
        page
            .locator('.morning-notch[data-on="' + key + '"]:visible')
            .evaluateAll((es) => es.map((e) => ({ x: e.offsetLeft, y: e.offsetTop })));
    async function rack() {
        await go('Mara’s rack', -0.23, 0.6);
        const pieces = [];
        for (const id of ['ash', 'oak', 'elm']) {
            const ticks = await marks(id);
            if (ticks.length > 1)
                pieces.push({ id, length: ticks.length - 1, top: Math.min(...ticks.map((t) => t.y)) });
        }
        assert.equal(pieces.length, 3, 'All three real spares in view');
        return pieces;
    }
    async function tassel() {
        const names = ['world', 'attention', 'strategy', 'scaffold', 'steps', 'together'];
        for (const name of names.slice(1)) {
            await tap('help');
            assert.equal(await page.locator('.morning-ui').getAttribute('data-help'), name);
        }
    }
    async function part(name, fn) {
        const wall = performance.now(),
            start = await page.evaluate(() => window.__game.now());
        await fn();
        times.push({
            part: name,
            wallSeconds: (performance.now() - wall) / 1000,
            gameSeconds: ((await page.evaluate(() => window.__game.now())) - start) / 1000,
        });
    }
    const helped = (style) => (style === 'help' ? tassel() : Promise.resolve());
    async function mill(style = 'alone') {
        await part('rack-show', async () => {
            await go('Mara’s rack', -0.65, 0.25);
            await tap('watch');
            await wait(3650);
            await go('Sorting rail', 0.35, 0.24);
            await tap('next');
        });
        for (const name of ['rack-order', 'rack-stone'])
            await part(name, async () => {
                for (let attempt = 0; attempt < 2; attempt++) {
                    const pieces = await rack();
                    if (attempt === 0) await helped(style);
                    const wrong = style === 'ends-not-lined-up' && name === 'rack-stone' && !attempt;
                    pieces.sort((a, b) => (wrong ? b.top - a.top : a.length - b.length));
                    for (const [i, p] of pieces.entries()) {
                        await go('Mara’s rack', 0, 0.45);
                        await tap(p.id);
                        if (i === 0 && name === 'rack-stone' && !wrong) {
                            await tap('align');
                            await tap(p.id);
                        }
                        if (name === 'rack-order' && i === 0) assert.equal(await visible('align'), false);
                        await go('Sorting rail', 0, 0.35);
                        await tap('rail');
                    }
                    await tap('releaseRack');
                    await observe(name);
                    if (!wrong) {
                        await tap('next');
                        break;
                    }
                    assert.match(await page.locator('.morning-caption').innerText(), /ends/);
                    await tap('return');
                    await go('Mara’s rack');
                    await tap('retry');
                }
            });
        for (const [round, dest] of [
            ['pier', 'Stone pier'],
            ['mound', 'Spring mound'],
            ['flume', 'Under the flume'],
        ])
            await part(round, async () => {
                const upper = round === 'flume' && style !== 'help';
                let wanted, sorted;
                await go('Mara’s rack');
                await helped(style);
                for (let attempt = 0; attempt < 4; attempt++) {
                    const exploratory = style === 'every';
                    if (round === 'pier' && attempt === 0 && !exploratory) {
                        await trail(dest);
                        await tap('inspect');
                        wanted = (await marks('gap')).length - 1;
                        assert.ok(wanted > 1);
                        await trail(dest, true);
                    }
                    if (round === 'mound' && style === 'every' && !attempt) {
                        await rack();
                        await tap('ash');
                        await tap('shelf');
                        assert.ok(await visible('stick'), 'A returned trial lets the child measure');
                    }
                    const wrongMeasure = style === 'stick-off-bolt' && round === 'mound' && attempt === 0;
                    if (round !== 'pier' && !exploratory) {
                        await go('Mara’s rack');
                        await tap('stick');
                        await trail(dest, false, upper);
                        await tap('measure');
                        await wait(300);
                        const ticks = (await marks('gap')).sort((a, b) => a.x - b.x);
                        assert.ok(ticks.length >= 4);
                        const ring = await center(target('collar')),
                            stepX = ticks[1].x - ticks[0].x;
                        if (wrongMeasure) {
                            const foot = await center(target('start'));
                            await drag('start', [foot[0] + stepX, foot[1]]);
                        }
                        await drag('collar', [ticks.at(-1).x, ring[1]]);
                        wanted = ticks.length - 1 - (wrongMeasure ? 1 : 0);
                        await tap('takeMeasure');
                        await trail(dest, true, upper);
                        await tap('park');
                        if (round === 'mound' && style === 'stick-off-bolt' && attempt === 1) {
                            await tap('stick');
                            await trail(dest);
                            await tap('measure');
                            await tap('takeMeasure');
                            await trail(dest, true);
                            await tap('park');
                        }
                    }
                    sorted = (await rack()).sort((a, b) => a.length - b.length);
                    const bad = round === 'pier' && attempt === 0 && ['too-short', 'too-long'].includes(style);
                    const pick = exploratory
                        ? sorted[[0, 2, 1][attempt]]
                        : sorted.find((v) => v.length === wanted + (bad ? (style === 'too-short' ? -1 : 1) : 0));
                    assert.ok(pick, 'Measured length ' + wanted + ' against ' + JSON.stringify(sorted));
                    await tap(pick.id);
                    await trail(dest, false, upper);
                    await tap('hold');
                    await tap('releaseFit');
                    await observe(round);
                    if (await visible('next')) {
                        await tap('next');
                        if (round !== 'flume') await trail(dest, true, upper);
                        break;
                    }
                    assert.ok(
                        exploratory || bad || wrongMeasure,
                        'Unexpected fit: ' + (await page.locator('.morning-caption').innerText()),
                    );
                    await tap('return');
                    await trail(dest, true, upper);
                    await tap('retry');
                    if (wrongMeasure)
                        assert.equal(await visible('ash'), false, 'Remeasure a committed stick miss');
                }
            });
        await part('brake', async () => {
            await trail('Under the flume', true, false);
            await trail('Mill brake');
            await go('Mill brake', 0.62, 0.56);
            await helped(style);
            for (let attempt = 0; attempt < 2; attempt++) {
                const braces = (await marks('installed')).length;
                assert.ok(braces > 0);
                const goal = braces - Number(style === 'counted-the-start' && !attempt);
                const value = Number(await page.locator('.morning-hint').innerText()),
                    c = await center(target('dial'));
                await drag('dial', [c[0] + 24 * (goal - value), c[1]]);
                assert.equal(await page.locator('.morning-hint').innerText(), String(goal));
                await tap('brake');
                await observe('brake');
                if (goal === 7) {
                    await wait(4800);
                    await tap('next');
                    break;
                }
                await tap('return');
                await go('Stone pier');
                await tap('retry');
                await go('Mara’s rack');
                await trail('Mill brake');
            }
        });
        return { log, times };
    }
    async function bea(style = 'alone', rounds = 5) {
        const stockSeen = new Map();
        await part('seven-balances', async () => {
            await walk(-63.53, 5.22);
            await wait(300);
            await tap('watch');
            await wait(450);
            await observe('seven-left');
            await wait(1050);
            await observe('seven-three');
            await wait(2200);
            await observe('seven-level');
            await tap('next');
        });
        for (const [i, round] of [
            'match-five',
            'five-is-two-plus',
            'box-plus-three',
            'covered-sack',
            'both-sides',
        ]
            .slice(0, rounds)
            .entries())
            await part(round, async () => {
                await helped(style);
                for (let attempt = 0; attempt < 2; attempt++) {
                    const terms = (await page.locator('.morning-hint').innerText())
                        .split(' = ')
                        .map((side) => side.split(' + '));
                    const unknown = terms.find((side) => side.includes('?')),
                        known = terms.find((side) => !side.includes('?'));
                    const sum = (terms) => terms.reduce((n, t) => n + (Number(t) || 0), 0);
                    let wanted = sum(known) - sum(unknown);
                    if (!attempt && round === 'match-five')
                        wanted += style === 'pan-light' ? -1 : style === 'pan-heavy' ? 1 : 0;
                    if (!attempt && round === 'five-is-two-plus' && style === 'answer-comes-next')
                        wanted = sum(known);
                    const pins = await page
                        .locator('.morning-map circle[aria-label^="Weight stand "]')
                        .evaluateAll((es) =>
                            es.map((e, j) => ({
                                id: 'weight-' + j,
                                x: +e.getAttribute('cx'),
                                z: +e.getAttribute('cy'),
                            })),
                        );
                    for (const piece of pins) {
                        if (!stockSeen.has(piece.id)) {
                            await walk(piece.x - 0.28, piece.z + 0.88);
                            await wait(100);
                            const seams = await marks(piece.id);
                            assert.ok(seams.length, 'Count the visible stack');
                            stockSeen.set(piece.id, seams.length);
                        }
                        piece.n = stockSeen.get(piece.id);
                    }
                    if (style === 'every' && !attempt) wanted = pins.reduce((s, v) => s + v.n, 0);
                    pins.sort((a, b) => b.n - a.n);
                    while (wanted > 0) {
                        const j = pins.findIndex((p) => p.n <= wanted);
                        assert.ok(j >= 0);
                        const [piece] = pins.splice(j, 1);
                        await walk(piece.x - 0.28, piece.z + 0.88);
                        await wait(270);
                        await tap(piece.id);
                        await walk(-63.55, 5.24);
                        await wait(290);
                        await tap(round === 'covered-sack' ? 'sack' : 'pan');
                        wanted -= piece.n;
                    }
                    await tap('releaseScale');
                    await wait(420);
                    await observe(round);
                    if (await visible('next')) {
                        await tap('next');
                        break;
                    }
                    assert.ok(style !== 'alone' && style !== 'help', 'Unexpected mismatch');
                    await tap('return');
                    await go('Weight baskets', -0.2, 0.8);
                    await tap('retry');
                    await walk(-63.55, 5.24);
                    await wait(300);
                }
            });
        return { log, times };
    }
    return { tap, walk, go, trail, mill, bea, wait, visible, log, times };
}
