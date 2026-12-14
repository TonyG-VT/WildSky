import { DEG, STEP, dirOf, distance, distanceH, dot, lengthH, unit, unitH } from '../../../src/companions/math.mjs';
import { visibilityOf } from '../../../src/companions/visibility.mjs';

const mean = (values) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
export function standardDeviation(values) {
    if (!values.length) return 0;
    const m = mean(values);
    return Math.sqrt(mean(values.map((v) => (v - m) ** 2)));
}

export function correlation(a, b) {
    const n = Math.min(a.length, b.length);
    if (!n) return 0;
    const aa = a.slice(0, n), bb = b.slice(0, n), ma = mean(aa), mb = mean(bb);
    let numerator = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) {
        const x = aa[i] - ma, y = bb[i] - mb;
        numerator += x * y; da += x * x; db += y * y;
    }
    return da < 1e-12 || db < 1e-12 ? 0 : numerator / Math.sqrt(da * db);
}

function seriesFor(log, id) {
    return log.map((frame) => id === 'tassel' ? frame.tassel : frame.gearlings.find((g) => g.id === id));
}

function speedSeries(frames) {
    return frames.map((f) => f?.speed ?? 0);
}

export function bestSpeedLag(log, id, { maxLagS = 1.5 } = {}) {
    const companion = speedSeries(seriesFor(log, id));
    const child = log.map((f) => lengthH(f.child.vel));
    const maxLag = Math.round(maxLagS / STEP);
    let best = { lagS: 0, correlation: -Infinity };
    for (let lag = 0; lag <= maxLag; lag++) {
        const a = [], b = [];
        for (let i = maxLag; i < log.length; i++) { a.push(child[i - lag]); b.push(companion[i]); }
        const value = correlation(a, b);
        if (value > best.correlation) best = { lagS: lag * STEP, correlation: value };
    }
    return best;
}

function verticalAccelerations(log, id) {
    const frames = id === 'child' ? log.map((f) => ({ pos: f.child.pos })) : seriesFor(log, id);
    const velocity = frames.map((f, i) => i ? (f.pos[1] - frames[i - 1].pos[1]) / STEP : 0);
    return velocity.map((v, i) => i ? (v - velocity[i - 1]) / STEP : 0);
}

function startDelay(log, frames, eventFrame) {
    const index = log.findIndex((f) => f.event === 'start' && log.indexOf(f) >= eventFrame);
    if (index < 0) return null;
    for (let i = index; i < Math.min(log.length, index + 90); i++) if ((frames[i].driveSpeed ?? frames[i].speed) >= 0.05) return log[i].t - log[index].t;
    return null;
}

function settleDelay(log, frames, eventFrame) {
    const index = log.findIndex((f) => f.event === 'stop' && log.indexOf(f) >= eventFrame);
    if (index < 0) return null;
    for (let i = index; i < Math.min(log.length - 15, index + 150); i++) {
        let settled = true;
        for (let j = i; j < i + 15; j++) if (frames[j].speed >= 0.05) { settled = false; break; }
        if (settled) return log[i].t - log[index].t;
    }
    return null;
}

export function measureC10(log, id) {
    const frames = seriesFor(log, id);
    const gaps = log.map((f, i) => distance(frames[i].pos, f.child.pos));
    const windows = [];
    log.forEach((frame, index) => {
        if (!frame.event || !['start', 'stop', 'turn', 'turnRound'].includes(frame.event)) return;
        const selected = gaps.slice(Math.max(0, index - 60), Math.min(log.length, index + 120));
        if (selected.length >= 120) windows.push({ event: frame.event, t: frame.t, gapStd: standardDeviation(selected) });
    });
    const starts = [], stops = [];
    log.forEach((frame, index) => {
        if (frame.event === 'start') starts.push(startDelay(log, frames, index));
        if (frame.event === 'stop') stops.push(settleDelay(log, frames, index));
    });
    const lag = bestSpeedLag(log, id);
    const minGapStd = windows.length ? Math.min(...windows.map((w) => w.gapStd)) : 0;
    const startMin = id === 'tassel' ? 0.1 : 0.15;
    const pass = minGapStd >= 0.15 && lag.lagS >= 0.15 && lag.lagS <= 1
        && starts.every((v) => v !== null && v >= startMin && v <= 0.5)
        && stops.every((v) => v !== null && v >= 0.3 && v <= 1.5);
    return { pass, minGapStd, windows, bestLagS: lag.lagS, speedCorrelation: lag.correlation, startDelaysS: starts, settleDelaysS: stops };
}

export function measureC11(log, id) {
    const child = verticalAccelerations(log, 'child');
    const companion = verticalAccelerations(log, id);
    const measured = child.slice(2).some((value) => Math.abs(value) > 0.05);
    const value = measured ? correlation(child.slice(2), companion.slice(2)) : null;
    return { pass: !measured || Math.abs(value) <= 0.2, measured, verticalAccelerationCorrelation: value };
}

export function measureC12(log, world, { wheelRadius = 0.11, maxSpeed = 5.25 } = {}) {
    const ids = log[0]?.gearlings.map((g) => g.id) ?? [];
    const companions = {};
    const probeAt = (index, id) => {
        const g = seriesFor(log, id)[index];
        const probe = log[index].probe?.gearlings.find((p) => p.id === id);
        return {
            groundY: probe?.groundY ?? world?.groundAt?.(g.pos[0], g.pos[2], g.pos[1])?.y ?? null,
            frameId: probe?.frameId ?? 'world',
            ownPos: probe?.ownPos ?? g.pos,
        };
    };
    for (const id of ids) {
        const frames = seriesFor(log, id);
        let maxWheelError = 0, maxGroundError = 0, minChildGap = Infinity, minPeerGap = Infinity;
        let frontFrames = 0, stuckWindows = 0, teleportsInView = 0, overSpeedFrames = 0, maxStepM = 0;
        let lastSharpTurn = -Infinity;
        for (let i = 0; i < log.length; i++) {
            const frame = log[i], g = frames[i], probe = probeAt(i, id);
            if (i > 0) {
                const previous = frames[i - 1], before = probeAt(i - 1, id);
                const rimSpeed = Math.abs(g.wheelTurn - previous.wheelTurn) * wheelRadius / STEP;
                const ownSpeed = distanceH(probe.ownPos, before.ownPos) / STEP;
                if (g.grounded && !g.carried && probe.frameId === before.frameId && ownSpeed > 0.02) {
                    maxWheelError = Math.max(maxWheelError, Math.abs(rimSpeed - ownSpeed) / ownSpeed);
                }
                const step = distance(previous.pos, g.pos);
                maxStepM = Math.max(maxStepM, step);
                if (step > maxSpeed * STEP + 1e-6 && !g.carried && !g.teleported && (g.visible || g.wasVisible)) overSpeedFrames++;
                const turn = Math.abs(((frame.child.yaw - log[i - 1].child.yaw + 540) % 360) - 180);
                if (turn > 45) lastSharpTurn = frame.t;
            }
            if (frame.event === 'turn' || frame.event === 'turnRound') lastSharpTurn = frame.t;
            if (g.grounded && !g.carried && Number.isFinite(probe.groundY)) maxGroundError = Math.max(maxGroundError, Math.abs(probe.groundY - g.pos[1]));
            minChildGap = Math.min(minChildGap, distanceH(g.pos, frame.child.pos));
            for (const other of frame.gearlings) if (other.id !== id) minPeerGap = Math.min(minPeerGap, distanceH(g.pos, other.pos));
            if (g.teleported && (g.wasVisible || g.visible)) teleportsInView++;
            const grace = frame.t - lastSharpTurn <= 1.5;
            const offset = subHorizontal(g.pos, frame.child.pos);
            if (lengthH(frame.child.vel) > 0.1 && distanceH(g.pos, frame.child.pos) < 2 && !grace && dot(unitH(offset), dirOf(frame.child.yaw)) > Math.cos(60 * DEG)) frontFrames++;
            if (i >= 180 && i % 30 === 0) {
                const old = frames[i - 180], oldChild = log[i - 180].child;
                const targetDistance = distanceH(g.pos, g.target ?? g.pos);
                const closing = old.target && g.target ? distanceH(old.pos, old.target) - targetDistance : 1;
                const travelled = distanceH(g.pos, old.pos);
                if (travelled < 0.05 && closing < 0.05 && distanceH(frame.child.pos, oldChild.pos) > 1 && targetDistance > 0.5) stuckWindows++;
            }
        }
        const pass = maxWheelError <= 0.1 && maxGroundError <= 0.02 && minChildGap >= 0.7 - 1e-6
            && (ids.length < 2 || minPeerGap >= 0.5 - 1e-6) && frontFrames === 0 && stuckWindows === 0 && teleportsInView === 0 && overSpeedFrames === 0;
        companions[id] = { pass, maxWheelRimErrorShare: maxWheelError, maxGroundError, minChildGap, minPeerGap: Number.isFinite(minPeerGap) ? minPeerGap : null, frontFrames, stuckWindows, teleportsInView, overSpeedFrames, maxStepM };
    }
    return { pass: Object.values(companions).every((c) => c.pass), companions };
}

function subHorizontal(a, b) {
    return [a[0] - b[0], 0, a[2] - b[2]];
}

export function measureC13(log, world, { faceRadius = 0.42, workPointClearance = 0.35, radius = 0.08, maxSpeed = 4.55 } = {}) {
    let solidFrames = 0, visible = 0, eligible = 0, faceFrames = 0, workFrames = 0, bankMismatch = 0, tailMismatch = 0, maxStep = 0;
    let bankEvent = null, visibleBankEvents = 0, underBankedTurns = 0;
    const errands = {};
    for (let i = 0; i < log.length; i++) {
        const frame = log[i], t = frame.tassel;
        if (world.sphereClear && !world.sphereClear(t.pos, radius)) solidFrames++;
        if (!t.errand && t.guide !== 'lead' && t.state !== 'return') {
            eligible++;
            if (visibilityOf(frame.context.camera)(t.pos, 0.15)) visible++;
        }
        const face = [frame.child.pos[0], frame.child.pos[1] + 1.25, frame.child.pos[2]];
        if (Math.abs(t.pos[1] - face[1]) <= 0.5 && distanceH(t.pos, face) < faceRadius - 1e-6) faceFrames++;
        for (const point of frame.context.work?.mustSee ?? []) if (distance(t.pos, point) < workPointClearance - 1e-6) workFrames++;
        if (i > 0) {
            const previous = log[i - 1].tassel;
            maxStep = Math.max(maxStep, distance(previous.pos, t.pos));
            const acceleration = t.vel.map((v, k) => (v - previous.vel[k]) / STEP);
            const lateral = dot(acceleration, dirOf(t.yaw + 90));
            if (Math.abs(lateral) > 3 && Math.abs(t.bank) > 1 && Math.sign(lateral) !== Math.sign(t.bank)) bankMismatch++;
            if (Math.abs(lateral) > 3 && !bankEvent) {
                bankEvent = { frames: 0, activeFrames: 0, maxBank: 0, maxLateral: 0 };
                visibleBankEvents++;
            }
            if (bankEvent) {
                bankEvent.frames++;
                if (Math.abs(lateral) > 3) bankEvent.activeFrames++;
                bankEvent.maxBank = Math.max(bankEvent.maxBank, Math.abs(t.bank));
                bankEvent.maxLateral = Math.max(bankEvent.maxLateral, Math.abs(lateral));
                if (bankEvent.frames >= 12) {
                    if (bankEvent.activeFrames >= 3 && bankEvent.maxLateral > 3 && bankEvent.maxBank < 5) underBankedTurns++;
                    bankEvent = null;
                }
            }
            if (t.speed > 1 && !t.pointTail && frame.t >= 2) {
                const tailDirection = unit(subHorizontal(t.tail.tip, t.pos));
                if (dot(unitH(t.vel), tailDirection) > 0) tailMismatch++;
            }
        }
        if (t.errand) {
            const key = `${t.errand.kind}:${t.errand.target.join(',')}`;
            const record = errands[key] ?? { minError: Infinity, reached: false, returnedError: null };
            record.minError = Math.min(record.minError, distance(t.pos, t.errand.target));
            record.reached ||= t.errand.reached;
            errands[key] = record;
        } else if (i > 0 && log[i - 1].tassel.errand) {
            const previous = log[i - 1].tassel.errand;
            const key = `${previous.kind}:${previous.target.join(',')}`;
            if (errands[key]) errands[key].returnedError = distance(t.pos, t.hover);
        }
    }
    if (bankEvent && bankEvent.activeFrames >= 3 && bankEvent.maxLateral > 3 && bankEvent.maxBank < 5) underBankedTurns++;
    const errandList = Object.values(errands);
    const errandsPass = errandList.every((e) => e.reached && e.minError <= 0.1 && (e.returnedError === null || e.returnedError <= 0.2));
    const visibilityShare = eligible ? visible / eligible : 1;
    const pass = solidFrames === 0 && visibilityShare >= 0.9 && faceFrames === 0 && workFrames === 0 && bankMismatch === 0 && underBankedTurns === 0 && tailMismatch === 0 && errandsPass && maxStep <= maxSpeed * STEP + 1e-6;
    return { pass, solidFrames, visibilityShare, faceFrames, workFrames, bankMismatch, visibleBankEvents, underBankedTurns, tailMismatch, maxStepM: maxStep, errands: errandList };
}

export function measureCompanions(run, world) {
    const ids = [...(run.log[0]?.gearlings.map((g) => g.id) ?? []), 'tassel'];
    const c10 = {}, c11 = {};
    for (const id of ids) { c10[id] = measureC10(run.log, id); c11[id] = measureC11(run.log, id); }
    const c12 = measureC12(run.log, world);
    const c13 = measureC13(run.log, world);
    return { C10: { pass: Object.values(c10).every((c) => c.pass), companions: c10 }, C11: { pass: Object.values(c11).every((c) => c.pass), companions: c11 }, C12: c12, C13: c13, cost: run.cost };
}
