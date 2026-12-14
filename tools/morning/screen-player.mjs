// Playwright steers the same thumb pad and touches the same visible handles as a child.
// The map dot, seams in the timber, marked bolt spacing and Bea's slate are the bot's observations.
import assert from 'node:assert/strict';
export function screenPlayer(page, step, observe = async (_name) => {}, realTime = false) {
    const object = (id) => '[data-act="' + id + '"]:not(.morning-action)';
    const target = (id) => page.locator(object(id) + ':visible');
    const hand = (id) => '.morning-action[data-act="' + id + '"]:visible';
    const visible = async (id) => (await target(id).count()) > 0;
    const center = async (locator) => {
        const b = await locator.boundingBox();
        assert.ok(b, 'Visible object required');
        return [b.x + b.width / 2, b.y + b.height / 2];
    };
    const pin = async (name) => {
        const at = await page.evaluate((n) => window.__game.morning.read().places.byName[n], name);
        assert.ok(at, 'No place named ' + name);
        return at;
    };
    const player = () => page.evaluate(() => {
        const p = window.__game.morning.read().position;
        return [p[0], p[2]];
    });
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
    async function touchPad(fn) {
        // Start on clear ground. A lifted thumb has no pad, and a tap on an object would use it.
        const origin = await page.evaluate(() => {
            for (const fraction of [0.12, 0.22, 0.32]) {
                const x = Math.round(innerWidth * fraction), y = Math.round(innerHeight * 0.8);
                if (document.elementFromPoint(x, y) instanceof HTMLCanvasElement) return [x, y];
            }
        });
        assert.ok(origin, 'Room for the left thumb');
        const [cx, cy] = origin;
        await finger('touchStart', cx, cy);
        const box = await page.locator('.morning-pad[data-active]').boundingBox();
        assert.ok(box, 'Visible left thumb control');
        const radius = 44;
        let x = cx, y = cy, ax = 0, ay = 0;
        const sendMove = async () => {
            await finger('touchMove', x, y);
            // Chromium can acknowledge the touch before delivering the coalesced pointer move.
            // Let the game receive this direction before advancing hundreds of simulated ms.
            await page.waitForFunction(([dx, dy]) => {
                const knob = document.querySelector('.morning-thumb');
                const shift = new DOMMatrixReadOnly(knob.style.transform || undefined);
                return Math.hypot(shift.m41 - dx, shift.m42 - dy) < 1;
            }, [ax, ay], { timeout: 2500 });
        };
        const move = async (turn, walk) => {
            const norm = Math.max(1, Math.hypot(turn, walk));
            const dx = radius * turn / norm, dy = -radius * walk / norm;
            if (Math.hypot(dx - ax, dy - ay) < 0.25) return;
            ax = dx;
            ay = dy;
            // Travel through the same 8 px tap tolerance before moving the knob.
            const length = Math.hypot(ax, ay);
            const scale = length ? (radius - 8) / radius + 8 / length : 0;
            x = cx + ax * scale;
            y = cy + ay * scale;
            await sendMove();
        };
        const press = async (button) => {
            const [jx, jy] = await center(page.locator(button));
            await touchSession.send('Input.dispatchTouchEvent', {
                type: 'touchStart', touchPoints: [
                    { x, y, id: 1, radiusX: 6, radiusY: 6 },
                    { x: jx, y: jy, id: 2, radiusX: 6, radiusY: 6 },
                ],
            });
            await finger('touchEnd');
            // The browser lifts both fingers together. Replant at the same centre, then push again.
            await finger('touchStart', cx, cy);
            if (ax || ay) await sendMove();
        };
        try {
            return await fn(move, () => press('.morning-jump'), (id) => press(hand(id)));
        } finally {
            await finger('touchEnd');
        }
    }
    async function walk(xx, zz) {
        const [fromX, fromZ] = await player();
        const atWell = zz > 16 && xx > -58;
        // From the roost, use the village lane between the closed houses, then the hill trail.
        // This is the playtester's itinerary. The game never drives the child along it.
        if (fromX > -15 && xx < -85) {
            const throughTown = [
                [-34.4, -14.2], [-56, -14.2], [-66.8, -22.2], [-69.7, -24.6],
                [-72, -29], [-75, -32.7], [-82.8, -37.4],
            ];
            for (const [x, z] of throughTown) await walkLeg(x, z);
        } else if (fromZ < -35 && zz > 0 && xx < -55) {
            // Leave Mara's hill on the southern path, and come to Bea from the west of her stall.
            if (await page.evaluate(() => window.__game.morning.read().position[1] > 14)) {
                // Pass the road arrow and take the brake ladder back down.
                await walkLeg(-91.59, -45.78);
                await walkLeg(-92, -45.72);
                await climb(0, 15, true);
                await walkLeg(-90.8, -44.85);
                await walkLeg(-90.85, -42.4);
            }
            const toMarket = [
                [-88.5, -40.7], [-82.8, -37.4], [-75, -32.7], [-72, -29], [-69.7, -24.6],
                [-68.4, -22.6], [-72.8, 1], [-72.8, 2.2], [-65.2, 4.6],
            ];
            for (const [x, z] of toMarket) await walkLeg(x, z);
        } else if (fromZ < 8 && atWell) {
            // From the scales, pass stand 4 on the way to stand 5. The
            // straight line to the last stack cuts across the v38 well.
            await walkLeg(-64.4, 7);
            await walkLeg(-61.68, 11.88);
        }
        await walkLeg(xx, zz);
        // Turn towards the stack on the lip. Arriving facing away backs
        // the camera into the well and leaves the stack outside the view.
        if (atWell) {
            await face(115);
            await wait(450);
        }
    }
    async function walkLeg(xx, zz, { pullUp = false } = {}) {
        const read = () => page.evaluate(() => {
            const { child: m, camera: { pos, look } } = window.__game.morning.read().movement;
            return { position: m.position, facing: m.facing, view: Math.atan2(look[0] - pos[0], look[2] - pos[2]) };
        });
        // On longer paths, look along the route so the next landmark is
        // ahead of the camera even when the last turn was a sideways walk.
        const { position: [startX, , startZ] } = await read();
        if (Math.hypot(xx - startX, zz - startZ) > 5)
            await lineUp(Math.atan2(xx - startX, zz - startZ) * 180 / Math.PI);
        let best = Infinity, stall = 0, hops = 0;
        await touchPad(async (move, jump, action) => {
            for (let attempt = 0; attempt < 500; attempt++) {
                const { position: [x, , z], facing, view } = await read();
                const dx = xx - x, dz = zz - z, dist = Math.hypot(dx, dz);
                if (dist < 0.16) break;
                // Push toward the mark in screen space. Re-aim as the view turns.
                const angle = Math.atan2(dx, dz) - view;
                const push = Math.min(1, Math.max(0.22, dist / 1.4));
                await move(-Math.sin(angle) * push, Math.cos(angle) * push);
                if (pullUp && await page.locator(hand('mantle')).isVisible()) {
                    await action('mantle');
                    pullUp = false;
                    stall = 0;
                }
                const ms = dist < 1.4 ? 110 : Math.min(Math.abs(Math.sin(angle)) > 0.3 ? 200 : 550, 175 * dist);
                await step(ms);
                if (realTime && dist < 1.4) await move(0, 0);
                if (dist < best - 0.035) { best = dist; stall = 0; }
                else stall += ms;
                if (stall > 1400 && hops < 2) {
                    await jump();
                    await step(500);
                    stall = 0;
                    hops++;
                }
                if (stall > 4500 || attempt === 499) throw Error('Thumb pad stopped short of ' + [xx, zz] + ' at ' + [x, z] + ' facing ' + facing);
            }
        });
    }
    // Looking at an object without walking now takes a right-thumb drag.
    async function face(heading) {
        const origin = await page.evaluate(() => {
            for (const fx of [0.74, 0.68, 0.8]) for (const fy of [0.32, 0.5, 0.65, 0.2]) {
                const x = Math.round(innerWidth * fx), y = Math.round(innerHeight * fy);
                if (document.elementFromPoint(x, y) instanceof HTMLCanvasElement) return [x, y];
            }
        });
        assert.ok(origin, 'Room for the right thumb');
        const [x, y] = origin;
        for (let i = 0; i < 8; i++) {
            const yaw = await page.evaluate(() => window.__game.morning.read().movement.camera.yaw);
            const error = ((heading - yaw + 900) % 360) - 180;
            if (Math.abs(error) < 2) return;
            const dx = Math.sign(error) * (8 + Math.min(Math.abs(error) / 0.30, 165));
            await finger('touchStart', x, y);
            await finger('touchMove', x + dx, y);
            await finger('touchEnd');
            await step(80);
        }
        throw Error('Could not face ' + heading);
    }
    // At a post or a beam, the camera can take longer than the swipe to
    // reach the requested view. Line up before committing to a straight push.
    async function lineUp(heading) {
        await face(heading);
        await step(1000);
    }
    async function hold(turn, forward, ms) {
        await touchPad(async (move) => {
            await move(turn, forward);
            await step(ms);
        });
    }
    async function climb(yaw, top, descending = false) {
        await lineUp(yaw);
        await touchPad(async (move, _jump, action) => {
            if (!descending) await move(0, 0.8);
            let pressed = false, joined = false;
            for (let i = 0; i < 110; i++) {
                if (descending && !joined) {
                    const view = await page.evaluate(() => {
                        const { pos, look } = window.__game.morning.read().movement.camera;
                        return Math.atan2(look[0] - pos[0], look[2] - pos[2]);
                    });
                    const angle = yaw * Math.PI / 180 - view;
                    await move(-0.5 * Math.sin(angle), 0.5 * Math.cos(angle));
                }
                if (!pressed && (!descending || i > 0) && await page.locator(hand('climb')).isVisible()) {
                    await action('climb');
                    pressed = true;
                }
                await step(220);
                const child = await page.evaluate(() => window.__game.morning.read().movement.child);
                assert.ok(pressed || child.mode !== 'climb', 'Walking cannot mount the ladder');
                // Pull down only once he has taken the ladder.
                if (descending && !joined && child.mode === 'climb') await move(0, -0.8);
                joined ||= child.mode === 'climb';
                if (joined && child.mode === 'ground' &&
                    (descending ? child.position[1] < top - 0.5 : child.position[1] > top - 0.08)) return;
            }
            throw Error('Did not finish the ladder at ' + top + ' m');
        });
    }
    const wait = async (ms = 320) => step(ms);
    async function tap(id) {
        const loc = target(id);
        if (!(await loc.count())) {
            await wait(260);
        }
        if (!(await loc.count()) && id === 'exit' && await page.evaluate(() => window.__game.morning.read().visit === 'mill-morning')) {
            // The road arrow is at the east end of the panel. Step across to look at it.
            await walkLeg(-91.59, -45.78);
            await face(180);
            await wait(400);
        }
        if (!(await loc.count()) && await page.locator(object(id)).count()) {
            // A reached object can still be outside the child's view. Look around for its handle.
            const yaw = await page.evaluate(() => window.__game.morning.read().movement.camera.yaw);
            for (let i = 1; i <= 18 && !(await loc.count()); i++) await face(yaw - 20 * i);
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
        if (name === 'Mara’s rack' || name === 'Sorting rail') await face(180);
        if (name === 'Mill brake') await face(-75);
        await wait(240);
    }
    async function trail(dest, back = false, upper = false) {
        const k = { 'Stone pier': 0, 'Spring mound': 1, 'Under the flume': 2, 'Mill brake': 3 }[dest];
        const points = await page.evaluate((i) => window.__game.morning.read().places.trails[i], k);
        let path = points.split(' ').map((v) => v.split(',').map(Number));
        const besideBench = [[-97.55, -42.1], [-97.55, -49.5], [-96, -52], [-91, -56]];
        if (dest === 'Spring mound') path.splice(1, 3, ...besideBench);
        if (dest === 'Under the flume' && upper && !back) {
            const approach = [
                ...besideBench, [-85, -56.5], [-86.56, -59.04], [-87.76, -60],
                [-89.36, -61.92], [-89.92, -63.36], [-90.64, -65.28], [-91.04, -67.2], [-90.48, -69.12],
                [-89.92, -71.04], [-89.28, -72.96], [-88, -72.6], [-87.2, -73.2], [-83.2, -69.2],
                [-83, -67.2], [-82.25, -66.3], [-82.25, -65],
            ];
            for (const [x, z] of approach) await walkLeg(x, z);
            // Square up on the upper bank before stepping off it onto the narrow footboard.
            await face(-10);
            await walkLeg(-82.6, -62.98);
            await climb(0, 18.45);
            await walkLeg(-82.18, -61.35);
            await lineUp(90);
            await touchPad(async (move, jump) => {
                await move(0, 1);
                // The built trough crosses the gap. Land inside it, hop its far lip, and reach the second board.
                await jump();
                await step(800);
                // Wait for solid footing at the far lip. The first grounded tick
                // can still have enough speed to overshoot the next board.
                const read = () => page.evaluate(() => window.__game.morning.read().movement.child);
                let at = await read();
                for (let i = 0; i < 12 && at.position[0] < -79.45; i++) {
                    if (at.grounded && Math.abs(at.velocity[0]) < 0.05 && at.position[0] > -81.2) break;
                    await step(65);
                    at = await read();
                }
                if (at.position[0] < -79.45 && at.grounded) {
                    // The second jump lands lower. Ease off the rim to leave room for braking.
                    await move(0, 0.84);
                    await jump();
                    await step(250);
                    for (let i = 0; i < 20; i++) {
                        at = await read();
                        if (at.position[0] > -79.05) break;
                        await step(60);
                    }
                }
            });
            await wait(430);
            const child = await page.evaluate(() => window.__game.morning.read().movement.child);
            assert.ok(child.grounded && Math.abs(child.position[0] + 78.75) < 0.59 &&
                Math.abs(child.position[1] - 18.45) < 0.22, 'Crossed the gap onto the far landing at ' + child.position);
            log.push('jump');
            // Look out past the end of the trough toward the open bank.
            // Carry enough speed off the board to land beyond the steep slope.
            await lineUp(22);
            await hold(0, 1, 1300);
            await wait(1300);
            await walkLeg(path.at(-1)[0], path.at(-1)[1] + 0.36);
            await face(180);
            await wait(300);
            return;
        }
        if (dest === 'Under the flume')
            path = [path[0], ...besideBench, [-85, -56.5], [-86.4, -57.6], [-85.425, -57.625], [-80.925, -56.725], [-79.575, -57.175], path.at(-1)];
        if (dest === 'Mill brake') {
            const approach = [[-90.85, -42.4], [-90.8, -44.85], [-92, -44.84]];
            if (back) {
                await walkLeg(-91.65, -45.6);
                await lineUp(0);
                await hold(0, 0.8, 1750);
                await wait(1000);
                path = [...approach.toReversed().slice(1), path[0]];
            } else {
                // The middle leg crosses a low ledge on the way to the brake ladder.
                for (const [i, [x, z]] of approach.entries()) await walkLeg(x, z, { pullUp: i === 1 });
                await climb(180, 15);
                path = [path.at(-1)];
            }
        } else if (back) {
            path.reverse();
        }
        // Use the dial's standing point at the top of the ladder. The usual
        // 36 cm approach puts the child's shoulder inside the v32 timber.
        const reach = dest === 'Mill brake' && !back ? 0.56 : 0.36;
        for (const [i, point] of path.entries()) {
            await walk(point[0], point[1] + (i === path.length - 1 ? reach : 0));
        }
        await face(180);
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
    async function mill(style = 'alone', { clockEnding = false, step = part } = {}) {
        await step('rack-show', async () => {
            await go('Mara’s rack', -0.65, 0.25);
            await tap('watch');
            await wait(3650);
            await go('Sorting rail', 0.35, 0.24);
            await tap('next');
        });
        for (const name of ['rack-order', 'rack-stone'])
            await step(name, async () => {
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
            await step(round, async () => {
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
                        const ticks = await marks('gap');
                        assert.ok(ticks.length >= 4);
                        const first = ticks[0], last = ticks.at(-1);
                        const dx = last.x - first.x, dy = last.y - first.y, span = ticks.length - 1;
                        if (wrongMeasure) {
                            const foot = await center(target('start'));
                            await drag('start', [foot[0] + dx / span, foot[1] + dy / span]);
                        }
                        const ring = await center(target('collar'));
                        const fraction = wrongMeasure ? (span - 1) / span : 1;
                        await drag('collar', [ring[0] + dx * fraction, ring[1] + dy * fraction]);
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
        await step('brake', async () => {
            await trail('Under the flume', true, false);
            await trail('Mill brake');
            await go('Mill brake', 0, 0.56);
            await helped(style);
            for (let attempt = 0; attempt < 2; attempt++) {
                // Count from a view of the whole panel. A close camera can put the driver's shoulder
                // between the mill and the screen, or leave some of the sockets outside the picture.
                let braces = 0;
                // Look between the v32 ladder and the diagonal brace. Let the
                // camera finish moving outward before reading the sockets.
                for (const yaw of [150, 145, 155, 140, 160, 170, 180, 120]) {
                    await face(yaw);
                    await wait(1200);
                    if (await page.locator('.morning-notch[data-on="installed"][hidden]').count()) continue;
                    if (!(await visible('dial')) || !(await visible('brake'))) continue;
                    if (!(await page.evaluate(() => window.__game.morning.read().picture.clear))) continue;
                    braces = (await marks('installed')).length;
                    if (braces) break;
                }
                assert.ok(braces > 0, 'The whole brake panel is readable');
                const goal = braces - Number(style === 'counted-the-start' && !attempt);
                const value = Number(await page.locator('.morning-hint').innerText()),
                    c = await center(target('dial'));
                await drag('dial', [c[0] + 24 * (goal - value), c[1]]);
                assert.equal(await page.locator('.morning-hint').innerText(), String(goal));
                await tap('brake');
                await observe('brake');
                if (goal === 7) {
                    if (clockEnding) break;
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
                    const pins = await page.evaluate(() => window.__game.morning.read().places.weights);
                    for (const piece of pins) {
                        if (!stockSeen.has(piece.id)) {
                            await walk(piece.x - 0.28, piece.z + 0.88);
                            // The view may still be looking back down the path.
                            // Turn toward the stack before counting its seams.
                            if (piece.z < 16) await lineUp(160);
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
