// The one-beside travel rule (src/companions/one-beside.mjs) and the crew roster it reads
// (content/game/crew-roster.json). Roster logic only: these tests call the rule module. They do not start
// GearlingFlock, and they are not a physics, walker or navigation pass.
//
//   PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node --test engine-tests/companions/test/one-beside.test.mjs
//
// (The game's `npm test` runs vitest on test/**/*.test.ts only, so it does not run this file. The command above
// does, and so does engine-tests/companions/beside-proof/check.mjs.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { GEARLING_SETTINGS } from '../../../src/companions/settings.mjs';
import {
    ACTS_ON_THE_BOY, ROAD_LIMIT, ROSTER_SCHEMA, ROUTE_FAIL, RouteWatch, YIELD,
    createBeside, readRoster, rosterProblems, travelCountProblem,
} from '../../../src/companions/one-beside.mjs';

const ROSTER_FILE = fileURLToPath(new URL('../../../content/game/crew-roster.json', import.meta.url));
const MODULE_FILE = fileURLToPath(new URL('../../../src/companions/one-beside.mjs', import.meta.url));
const shipped = () => JSON.parse(readFileSync(ROSTER_FILE, 'utf8'));

// A roster with made-up ids, so the rule's own tests name no real friend. The shipped file is read as well.
function sample({ standIn = true, mill = 'friend-b' } = {}) {
    return {
        schema: ROSTER_SCHEMA,
        stand_in: standIn,
        periods: {
            'before-roost': { road: '', jobs: {} },
            'after-roost': { road: 'friend-a', jobs: { mill } },
            'week-later': { road: '', jobs: {} },
        },
    };
}

const besideIn = (period, data = sample()) => createBeside(readRoster(data), { period });

test('the shipped roster: one road id after the roost, one job id active only at the mill, nobody on the road before the roost or a week later', () => {
    const roster = readRoster(shipped());
    assert.deepEqual(Object.keys(roster.periods).sort(), ['after-roost', 'before-roost', 'week-later']);
    const after = roster.periods['after-roost'];
    assert.notEqual(after.road, '', 'after the roost the roster names one road friend');
    assert.equal(typeof after.road, 'string', 'one id, not a list');
    assert.deepEqual(Object.keys(after.jobs), ['mill'], 'one named job: the mill');
    assert.notEqual(after.jobs.mill, after.road, 'the job friend is a second identity, not the road friend');
    for (const period of ['before-roost', 'week-later']) {
        assert.equal(roster.periods[period].road, '', `${period}: the road id is empty`);
        assert.deepEqual(roster.periods[period].jobs, {}, `${period}: no job friend`);
    }
});

test('stand_in: true stays true until the lead clears it', () => {
    const data = shipped();
    // The lead clears the flag by editing the file, and this one assertion with it. Nothing else may.
    assert.equal(data.stand_in, true, 'the shipped roster is a stand-in until the lead clears stand_in in the file');
    const roster = readRoster(data);
    assert.equal(roster.standIn, true);

    // Nothing the rule does changes it.
    const after = roster.periods['after-roost'];
    const b = createBeside(roster, { period: 'after-roost' });
    b.requestRoad(after.road);
    b.requestRoad(after.jobs.mill);
    b.enterJob('mill');
    b.requestJob(after.jobs.mill);
    b.requestTravelCount(10);
    for (const act of [...ACTS_ON_THE_BOY, YIELD]) b.requestAct(act);
    b.observeRoute({ t: 0, friend: [0, 0, -20], boy: [0, 0, 0], boyYawDeg: 0, onScreen: false });
    b.observeRoute({ t: 2, friend: [0, 0, -20], boy: [0, 0, 0], boyYawDeg: 0, onScreen: false });
    b.leaveJob();
    b.leaveRoad();
    assert.equal(b.standIn, true);
    assert.equal(roster.standIn, true);

    // The roster is frozen all the way down, and the Beside has no way to set the flag.
    assert.throws(() => { roster.standIn = false; }, TypeError);
    assert.throws(() => { roster.periods['after-roost'].road = 'friend-x'; }, TypeError);
    assert.throws(() => { roster.periods['after-roost'].jobs.mill = 'friend-x'; }, TypeError);
    assert.throws(() => { b.standIn = false; }, TypeError);

    // The flag can't be dropped or blurred: a roster without a true-or-false stand_in is refused.
    for (const value of [undefined, 'true', 1, null]) {
        const bad = sample();
        if (value === undefined) delete bad.stand_in;
        else bad.stand_in = value;
        assert.throws(() => readRoster(bad), /stand_in must be true or false/);
    }
    // Only the file changes it: a roster the lead has cleared reads false.
    assert.equal(readRoster(sample({ standIn: false })).standIn, false);
});

test('a road request for a second friend is rejected while one is already beside the boy', () => {
    const b = besideIn('after-roost');
    assert.equal(b.beside(), null, 'nobody is beside him until a road request names the road friend');
    const first = b.requestRoad('friend-a');
    assert.equal(first.ok, true);
    assert.equal(first.reason, 'beside');
    for (const other of ['friend-b', 'friend-c']) {
        const second = b.requestRoad(other);
        assert.equal(second.ok, false, other);
        assert.equal(second.reason, 'one-already-beside');
        assert.deepEqual(b.roadFollowers(), ['friend-a']);
    }
    const again = b.requestRoad('friend-a');
    assert.equal(again.ok, true);
    assert.equal(again.reason, 'already-beside');
    assert.equal(b.roadFollowers().length, ROAD_LIMIT);

    // With nobody beside him, an id the roster does not name for the road is refused too.
    const fresh = besideIn('after-roost');
    assert.equal(fresh.requestRoad('friend-c').reason, 'not-the-road-friend');
    assert.deepEqual(fresh.roadFollowers(), []);

    // The same with the shipped roster's own ids, whichever the lead puts there.
    const roster = readRoster(shipped());
    const ids = roster.periods['after-roost'];
    const live = createBeside(roster, { period: 'after-roost' });
    assert.equal(live.requestRoad(ids.road).ok, true);
    const refused = live.requestRoad(ids.jobs.mill);
    assert.equal(refused.ok, false);
    assert.equal(refused.reason, 'one-already-beside');
    assert.deepEqual(live.roadFollowers(), [ids.road]);
});

test('a second id is accepted only inside a named job, and it does not become a road follower', () => {
    const b = besideIn('after-roost');
    b.requestRoad('friend-a');

    // Outside any job.
    let r = b.requestJob('friend-b');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'not-inside-a-named-job');
    assert.equal(b.isActive('friend-b'), false);

    // Inside a job the roster names no second friend for.
    assert.equal(b.enterJob('bridge').ok, true);
    r = b.requestJob('friend-b');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'this-job-names-no-second-friend');
    assert.equal(b.leaveJob().ok, true);

    // Inside the named job: only the roster's friend for that job.
    const entered = b.enterJob('mill');
    assert.equal(entered.ok, true);
    assert.equal(entered.second, 'friend-b');
    r = b.requestJob('friend-c');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'not-this-jobs-friend');
    r = b.requestJob('friend-b');
    assert.equal(r.ok, true);
    assert.equal(r.reason, 'at-the-job');
    assert.deepEqual(b.jobFriends(), ['friend-b']);
    assert.equal(b.isActive('friend-b'), true);
    assert.equal(b.beside(), 'friend-a');
    assert.deepEqual(b.roadFollowers(), ['friend-a'], 'the second friend is at the job, not on the road');

    // Even inside the job it can't take the road.
    r = b.requestRoad('friend-b');
    assert.equal(r.ok, false);
    assert.deepEqual(b.roadFollowers(), ['friend-a']);

    // Leaving the job: the second friend is no longer active and does not join the road.
    assert.equal(b.leaveJob().ok, true);
    assert.deepEqual(b.jobFriends(), []);
    assert.equal(b.isActive('friend-b'), false);
    assert.deepEqual(b.roadFollowers(), ['friend-a']);

    // With the road empty, the job friend still can't take it.
    assert.equal(b.leaveRoad().ok, true);
    r = b.requestRoad('friend-b');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'not-the-road-friend');
    assert.deepEqual(b.roadFollowers(), []);

    // A week later the roster names no job friend, so the mill has no second friend.
    const later = besideIn('week-later');
    assert.equal(later.enterJob('mill').second, null);
    r = later.requestJob('friend-b');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'this-job-names-no-second-friend');
});

test('asking for the job first never leaves the same friend active twice when the road opens', () => {
    const b = besideIn('after-roost', sample({ mill: 'friend-a' }));
    assert.equal(b.enterJob('mill').ok, true);
    assert.equal(b.requestJob('friend-a').ok, true);
    assert.deepEqual(b.jobFriends(), ['friend-a']);
    assert.deepEqual(b.roadFollowers(), []);
    assert.equal(b.requestRoad('friend-a').ok, true);
    assert.deepEqual(b.roadFollowers(), ['friend-a']);
    assert.deepEqual(b.jobFriends(), []);
    assert.equal(b.job(), 'mill');
    assert.equal(b.leaveRoad().ok, true);
    assert.equal(b.isActive('friend-a'), false, 'leaving the road does not silently reassign the friend');
    assert.equal(b.requestJob('friend-a').ok, true);
    assert.deepEqual(b.jobFriends(), ['friend-a']);

    // A different job friend must stay at work when the road friend is requested.
    const pair = besideIn('after-roost');
    pair.enterJob('mill');
    assert.equal(pair.requestJob('friend-b').ok, true);
    assert.equal(pair.requestRoad('friend-a').ok, true);
    assert.deepEqual(pair.roadFollowers(), ['friend-a']);
    assert.deepEqual(pair.jobFriends(), ['friend-b']);
});

test('a friend already on the road can work at the job without becoming a second friend', () => {
    const b = besideIn('after-roost', sample({ mill: 'friend-a' }));
    assert.equal(b.requestRoad('friend-a').ok, true);
    assert.equal(b.enterJob('mill').ok, true);
    const answer = b.requestJob('friend-a');
    assert.equal(answer.ok, true);
    assert.equal(answer.reason, 'the-road-friend-works-here');
    assert.deepEqual(b.jobFriends(), []);
    assert.equal(b.leaveJob().ok, true);
    assert.deepEqual(b.roadFollowers(), ['friend-a']);
});

test('a job named constructor has no friend unless the roster explicitly names one', () => {
    for (const period of ['before-roost', 'after-roost', 'week-later']) {
        const b = besideIn(period, shipped());
        const entered = b.enterJob('constructor');
        assert.equal(entered.ok, true);
        assert.equal(entered.second, null);
        assert.deepEqual(JSON.parse(JSON.stringify(entered)), entered);
        const request = b.requestJob('friend-b');
        assert.equal(request.ok, false);
        assert.equal(request.reason, 'this-job-names-no-second-friend');
        assert.deepEqual(b.jobFriends(), []);
    }
    const data = sample();
    data.periods['after-roost'].jobs.constructor = 'friend-b';
    const b = besideIn('after-roost', data);
    assert.equal(b.enterJob('constructor').second, 'friend-b');
    assert.equal(b.requestJob('friend-b').ok, true);
    assert.deepEqual(b.jobFriends(), ['friend-b']);
});

test('invalid job names and friend ids are refused without changing the active job or friends', () => {
    const b = besideIn('after-roost');
    const bad = ['', 'Bad Job', 'bad--id', null, undefined, 1, ['mill']];
    const refused = (answer, reason) => {
        assert.equal(answer.ok, false);
        assert.equal(answer.reason, reason);
    };
    for (const id of bad) {
        refused(b.enterJob(id), 'not-a-job-name');
        refused(b.requestRoad(id), 'not-an-id');
        assert.equal(b.job(), null);
        assert.deepEqual(b.roadFollowers(), []);
    }
    assert.equal(b.enterJob('mill').ok, true);
    for (const id of bad) {
        refused(b.requestJob(id), 'not-an-id');
        assert.deepEqual(b.jobFriends(), []);
        assert.equal(b.job(), 'mill');
    }
});

test('only zero travellers are allowed in a period with an empty road id', () => {
    assert.equal(travelCountProblem(1), null, 'one fits the general limit');
    for (const period of ['before-roost', 'week-later']) {
        const b = besideIn(period, shipped());
        assert.equal(b.requestTravelCount(0).ok, true);
        const answer = b.requestTravelCount(1);
        assert.equal(answer.ok, false);
        assert.equal(answer.reason, 'nobody-on-the-road-in-this-period');
        assert.deepEqual(b.roadFollowers(), []);
    }
    assert.equal(besideIn('after-roost').requestTravelCount(1).ok, true);
});

test('counts 3, 4 and 10 are rejected as travel mode', () => {
    const b = besideIn('after-roost');
    b.requestRoad('friend-a');
    for (const count of [3, 4, 10]) {
        const r = b.requestTravelCount(count);
        assert.equal(r.ok, false, `count ${count}`);
        assert.equal(r.reason, 'at-most-one-on-the-road');
    }
    assert.equal(b.requestTravelCount(2).ok, false, 'two on the road is a second road friend');
    assert.equal(b.requestTravelCount(1).ok, true);
    assert.equal(b.requestTravelCount(0).ok, true);
    for (const bad of [1.5, -1, '1', NaN, Infinity, null, undefined]) {
        assert.equal(b.requestTravelCount(bad).reason, 'not-a-count', String(bad));
        assert.equal(travelCountProblem(bad), 'not-a-count');
    }
    assert.deepEqual(b.roadFollowers(), ['friend-a'], "a travel count moves nobody");

    // The roster can't hold a list of road friends, or of job friends.
    for (const road of [['friend-a', 'friend-b'], ['friend-a']]) {
        const bad = sample();
        bad.periods['after-roost'].road = road;
        assert.throws(() => readRoster(bad), /road holds one id or "", not a list/);
    }
    const bad = sample();
    bad.periods['after-roost'].jobs.mill = ['friend-b', 'friend-c'];
    assert.throws(() => readRoster(bad), /one id, not a list/);
});

test('a request to push the boy, stop him, trip him, or carry him is rejected', () => {
    const b = besideIn('after-roost');
    b.requestRoad('friend-a');
    b.enterJob('mill');
    b.requestJob('friend-b');
    assert.deepEqual([...ACTS_ON_THE_BOY].sort(), ['carry', 'push', 'stop', 'trip']);
    for (const by of ['friend-a', 'friend-b']) {
        for (const act of ['push', 'stop', 'trip', 'carry']) {
            const r = b.requestAct(act, { by });
            assert.equal(r.ok, false, `${by} ${act}`);
            assert.equal(r.reason, 'friends-yield');
        }
        assert.equal(b.requestAct(YIELD, { by }).ok, true, 'friends yield');
    }
    assert.equal(b.requestAct('hug').ok, false, 'an act this rule does not know is refused');
    assert.deepEqual(b.roadFollowers(), ['friend-a']);
    assert.deepEqual(b.jobFriends(), ['friend-b']);
});

test('an empty road id leaves nobody beside him', () => {
    for (const data of [sample(), shipped()]) {
        const roster = readRoster(data);
        const everyone = [...new Set(Object.values(roster.periods).flatMap((p) => [p.road, ...Object.values(p.jobs)]).filter(Boolean))];
        assert.ok(everyone.length >= 2);
        for (const period of ['before-roost', 'week-later']) {
            const b = createBeside(roster, { period });
            assert.equal(b.roadId, '');
            assert.equal(b.beside(), null);
            for (const id of everyone) {
                const r = b.requestRoad(id);
                assert.equal(r.ok, false, `${period} ${id}`);
                assert.equal(r.reason, 'nobody-on-the-road-in-this-period');
            }
            assert.equal(b.beside(), null);
            assert.deepEqual(b.roadFollowers(), []);
            assert.equal(b.requestTravelCount(0).ok, true);
            // Nobody on the road, so there is no route to watch and nothing can fail.
            assert.deepEqual(b.observeRoute({ t: 0, friend: [0, 0, -20], boy: [0, 0, 0], boyYawDeg: 0, onScreen: false }), { t: 0, watched: false, failed: false });
            assert.deepEqual(b.routeFailures(), []);
        }
    }
});

test('a follower more than 8 m behind and off screen for more than 1 s is a failed route: recorded, not brought back', () => {
    // The two numbers are the follow settings' rejoin figures on the join.
    assert.equal(ROUTE_FAIL.behindM, GEARLING_SETTINGS.rejoinDistance);
    assert.equal(ROUTE_FAIL.outOfViewS, GEARLING_SETTINGS.rejoinOutOfViewS);
    assert.equal(ROUTE_FAIL.behindM, 8);
    assert.equal(ROUTE_FAIL.outOfViewS, 1);

    const b = besideIn('after-roost');
    b.requestRoad('friend-a');
    const boy = [0, 0, 0];
    const friend = [0.5, 0, -9];                       // 9.01 m behind a boy facing +Z
    const friendBefore = JSON.stringify(friend);
    const seen = (t, onScreen = false) => b.observeRoute({ t, friend, boy, boyYawDeg: 0, onScreen });

    assert.equal(seen(0).failed, false);
    assert.equal(seen(0.5).failed, false);
    assert.equal(seen(1).failed, false, 'exactly 1 s out of view is not more than 1 s');
    const failed = seen(1.125);
    assert.equal(failed.failed, true);
    assert.deepEqual(failed.record, { kind: 'failed-route', id: 'friend-a', since: 0, at: 1.125, behindM: Math.hypot(0.5, 9), outOfViewS: 1.125 });
    assert.equal(seen(3).failed, true);
    assert.equal(b.routeFailures().length, 1, 'one failure for one spell out of view');

    // Recorded, not brought back: no position comes out, the friend's own point is untouched, and it is still
    // the one beside him.
    assert.equal(JSON.stringify(friend), friendBefore);
    assert.equal(b.beside(), 'friend-a');
    for (const key of ['pos', 'position', 'point', 'to', 'rejoin', 'teleport', 'teleported']) {
        assert.equal(key in failed, false, key);
        assert.equal(key in failed.record, false, key);
    }

    // Back in view ends the spell. A new spell out of view records a new failure.
    assert.equal(seen(3.25, true).away, false);
    assert.equal(seen(4).failed, false);
    assert.equal(seen(5).failed, false);
    assert.equal(seen(5.125).failed, true);
    assert.equal(b.routeFailures().length, 2);
    assert.deepEqual(b.routeFailures().map((f) => [f.since, f.at]), [[0, 1.125], [4, 5.125]]);
});

test('the failed-route edges: 8 m is not more than 8 m, ahead is not behind, height does not count, a glance on screen or a rewind restarts the count', () => {
    const watchFor = (seconds, observation) => {
        const watch = new RouteWatch();
        let last = null;
        for (let t = 0; t <= seconds; t += 0.25) last = watch.observe({ t, id: 'friend-x', ...observation(t) });
        return { last, failures: watch.failures() };
    };
    const at = (friend, boyYawDeg = 0) => () => ({ friend, boy: [0, 0, 0], boyYawDeg, onScreen: false });

    assert.equal(watchFor(5, at([0, 0, -8])).failures.length, 0, 'exactly 8 m is not more than 8 m');
    assert.equal(watchFor(5, at([0, 0, -8.25])).failures.length, 1);
    assert.equal(watchFor(5, at([0, 0, 9])).failures.length, 0, '9 m ahead of him is not behind him');
    assert.equal(watchFor(5, at([0, 0, 9], 180)).failures.length, 1, 'turned round, the same spot is behind him');
    assert.equal(watchFor(5, at([0, 30, -7.9])).failures.length, 0, 'distance is measured flat: 30 m up does not count');
    assert.equal(watchFor(5, () => ({ friend: [0, 0, -9], boy: [0, 0, 0], boyYawDeg: 0, onScreen: true })).failures.length, 0, 'on screen is never a failed route');

    // A glance on screen at 0.75 s restarts the count: the failure comes more than 1 s after 1 s.
    const glance = new RouteWatch();
    const spell = [[0, false], [0.5, false], [0.75, true], [1, false], [1.5, false], [2, false], [2.125, false]];
    assert.deepEqual(spell.map(([t, onScreen]) => glance.observe({ t, id: 'friend-x', friend: [0, 0, -9], boy: [0, 0, 0], boyYawDeg: 0, onScreen }).failed),
        [false, false, false, false, false, false, true]);

    // A rewind (an earlier time) starts the watch again.
    const rewind = new RouteWatch();
    const far = { id: 'friend-x', friend: [0, 0, -9], boy: [0, 0, 0], boyYawDeg: 0, onScreen: false };
    assert.equal(rewind.observe({ t: 5, ...far }).failed, false);
    assert.equal(rewind.observe({ t: 5.75, ...far }).failed, false);
    assert.equal(rewind.observe({ t: 2, ...far }).failed, false, 'after a rewind the spell starts again');
    assert.equal(rewind.observe({ t: 3, ...far }).failed, false);
    assert.equal(rewind.observe({ t: 3.125, ...far }).failed, true);

    // Bad observations are refused, never guessed at.
    for (const bad of [{ t: NaN }, { friend: [0, 0] }, { boy: 'here' }, { boyYawDeg: undefined }, { onScreen: 1 }]) {
        assert.throws(() => new RouteWatch().observe({ t: 0, ...far, ...bad }));
    }
});

const outOfView = (t) => ({ t, friend: [0, 0, -9], boy: [0, 0, 0], boyYawDeg: 0, onScreen: false });

test('leaving and rejoining the road starts a fresh off-screen interval for the same friend', () => {
    const b = besideIn('after-roost');
    assert.equal(b.requestRoad('friend-a').ok, true);
    assert.equal(b.observeRoute(outOfView(0)).failed, false);
    assert.equal(b.observeRoute(outOfView(0.75)).failed, false);
    assert.equal(b.leaveRoad().ok, true);
    assert.equal(b.requestRoad('friend-a').ok, true);
    assert.equal(b.observeRoute(outOfView(2)).outOfViewS, 0);
    assert.equal(b.observeRoute(outOfView(3)).failed, false);
    assert.deepEqual(b.routeFailures(), []);
    assert.equal(b.observeRoute(outOfView(3.125)).record.since, 2);
});

test('switching the watched friend restarts the interval and preserves earlier records', () => {
    const w = new RouteWatch();
    const observe = (id, t) => w.observe({ id, ...outOfView(t) });
    assert.equal(observe('friend-a', 0).failed, false);
    assert.equal(observe('friend-b', 1.5).outOfViewS, 0);
    assert.equal(observe('friend-b', 2.5).failed, false);
    assert.equal(observe('friend-b', 2.625).failed, true);
    assert.equal(observe('friend-a', 3).failed, false);
    assert.equal(observe('friend-a', 4.125).failed, true);
    assert.deepEqual(w.failures().map(({ id, since }) => [id, since]), [['friend-b', 1.5], ['friend-a', 3]]);
});

test('the route watch refuses missing or invalid friend ids before changing its timer', () => {
    const w = new RouteWatch();
    w.observe({ id: 'friend-a', ...outOfView(0) });
    for (const id of [undefined, null, '', 'Bad Id', 1]) {
        assert.throws(() => w.observe({ id, ...outOfView(2) }), /id/);
    }
    assert.deepEqual(w.failures(), []);
    const { record } = w.observe({ id: 'friend-a', ...outOfView(1.125) });
    assert.equal(record.since, 0);
    assert.equal(JSON.parse(JSON.stringify(record)).id, 'friend-a');
});

test('a route observation always needs a finite time, even without a road friend', () => {
    const b = besideIn('before-roost');
    for (const t of [NaN, Infinity, -Infinity, undefined, '0']) {
        assert.throws(() => b.observeRoute({ t }), /t must be/);
    }
    assert.deepEqual(b.observeRoute({ t: 0 }), { t: 0, watched: false, failed: false });
});

test('property: no sequence of requests puts two friends on the road, puts a job friend on it, accepts an act on the boy or changes stand_in', () => {
    const ids = ['friend-a', 'friend-b', 'friend-c'];
    const step = fc.oneof(
        fc.record({ kind: fc.constant('road'), id: fc.constantFrom(...ids) }),
        fc.record({ kind: fc.constant('leave-road') }),
        fc.record({ kind: fc.constant('enter-job'), job: fc.constantFrom('mill', 'bridge') }),
        fc.record({ kind: fc.constant('leave-job') }),
        fc.record({ kind: fc.constant('job'), id: fc.constantFrom(...ids) }),
        fc.record({ kind: fc.constant('travel'), count: fc.integer({ min: -2, max: 12 }) }),
        fc.record({ kind: fc.constant('act'), act: fc.constantFrom(...ACTS_ON_THE_BOY, YIELD) }),
    );
    const apply = (b, s) => {
        switch (s.kind) {
            case 'road': return b.requestRoad(s.id);
            case 'leave-road': return b.leaveRoad();
            case 'enter-job': return b.enterJob(s.job);
            case 'leave-job': return b.leaveJob();
            case 'job': return b.requestJob(s.id);
            case 'travel': return b.requestTravelCount(s.count);
            default: return b.requestAct(s.act);
        }
    };
    const runs = Number(process.env.FC_RUNS) || 400;
    fc.assert(fc.property(fc.constantFrom('before-roost', 'after-roost', 'week-later'), fc.array(step, { maxLength: 60 }), (period, steps) => {
        const data = sample();
        data.periods['after-roost'].jobs.bridge = 'friend-a';
        const roster = readRoster(data);
        const named = roster.periods[period];
        const b = createBeside(roster, { period });
        for (const s of steps) {
            const r = apply(b, s);
            if (s.kind === 'act' && ACTS_ON_THE_BOY.includes(s.act)) assert.equal(r.ok, false);
            if (s.kind === 'travel') assert.equal(r.ok, s.count === 0 || (s.count === 1 && named.road !== ''));
            const road = b.roadFollowers();
            assert.ok(road.length <= ROAD_LIMIT);
            for (const id of road) assert.equal(id, named.road, 'only the roster\'s road friend walks the road');
            if (named.road === '') assert.deepEqual(road, []);
            for (const id of b.jobFriends()) {
                assert.notEqual(b.job(), null, 'a second friend is active only inside a job');
                assert.equal(id, named.jobs[b.job()]);
                assert.equal(road.includes(id), false, 'a job friend is never on the road');
            }
            assert.equal(b.standIn, true);
        }
    }), { seed: 20261213, numRuns: runs });
});

test('answers and the roster are frozen and survive a JSON round trip; every problem is reported at once', () => {
    const roster = readRoster(sample());
    assert.deepEqual(JSON.parse(JSON.stringify(roster)), roster);
    const b = createBeside(roster, { period: 'after-roost' });
    const answers = [b.requestRoad('friend-a'), b.enterJob('mill'), b.requestJob('friend-b'), b.requestTravelCount(3), b.requestAct('push', { by: 'friend-a' })];
    for (const answer of answers) {
        assert.ok(Object.isFrozen(answer));
        assert.deepEqual(JSON.parse(JSON.stringify(answer)), answer);
    }
    assert.deepEqual(b.log(), answers);

    assert.deepEqual(rosterProblems(sample()), []);
    assert.deepEqual(rosterProblems(shipped()), []);
    const bad = { schema: 'other', periods: { 'Not An Id': { road: 7, jobs: [], extra: true } } };
    const problems = rosterProblems(bad);
    for (const pattern of [/schema must be/, /stand_in must be/, /is not an id/, /unknown field extra/, /road must be one id/, /jobs must be an object/]) {
        assert.ok(problems.some((p) => pattern.test(p)), `${pattern} in ${JSON.stringify(problems)}`);
    }
    assert.throws(() => readRoster(bad), (error) => problems.every((p) => error.message.includes(p)));
    assert.throws(() => createBeside(roster, { period: 'next-year' }), /no period "next-year"/);
    assert.throws(() => createBeside(sample(), { period: 'after-roost' }), /readRoster/);
});

test('the rule names no friend, reads none of the follow lane\'s files and stays plain code', () => {
    const source = readFileSync(MODULE_FILE, 'utf8');
    // No friend's id, card label or name anywhere in the file, comments included: the roster says who.
    for (const word of ['crawler', 'digger', 'tractor', 'lamp', 'hopper', 'grabber', 'rover', 'paddleboat', 'boat', 'flyer', 'lift', 'crane', 'rusty', 'sunny']) {
        assert.doesNotMatch(source, new RegExp(`\\b${word}\\b`, 'i'), word);
    }
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    const imports = [...code.matchAll(/^\s*import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]).sort();
    assert.ok(imports.length >= 2, 'the import scan sees the imports');
    assert.deepEqual(imports, ['./math.mjs', './settings.mjs'], 'only the shared companion settings and maths, read only');
    assert.doesNotMatch(code, /\bimport\s*\(/);
    assert.doesNotMatch(code, /FOLLOWERS|footprints|follow-path|gearlings\.mjs|visibility|companion-settings/);
    for (const banned of [/Math\.random/, /\bDate\b/, /\bsetTimeout\b/, /\bsetInterval\b/, /\brequestAnimationFrame\b/, /\bperformance\b/,
        /\bwindow\b/, /\bdocument\b/, /\bglobalThis\b/, /\bprocess\b/, /\brequire\b/, /\bfetch\b/, /\beval\b/, /\bFunction\s*\(/, /\blocalStorage\b/, /playcanvas/i]) {
        assert.doesNotMatch(code, banned);
    }
});
