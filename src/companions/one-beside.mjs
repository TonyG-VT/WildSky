// One friend beside the boy: the travel rule from the option the owner picked on 13 December 2026, about 3:28 PM:
// "One travels beside the boy, and a second joins when a job needs two."
//
// Plain code with no engine, no timers and no wall clock, so it runs in Node and in the game alike. Who may walk
// the road and who waits at a job come from the crew roster (content/game/crew-roster.json), read through
// readRoster(): no friend is named in this file. A Beside answers requests and keeps a log of them. It never
// moves a friend: nothing that comes out of it is a position.
//
// - At most one friend is on the road with the boy (ROAD_LIMIT). A road request for a second friend is refused
//   while one is beside him.
// - A second friend is active only inside a named job, and never becomes a road follower.
// - A travel count above one (the flock's counts 3, 4 and 10 among them) is refused as this demo's travel mode.
//   The game's own setting (src/game/morning/companion-settings.ts) still accepts 1, 3, 4 and 10 so the game
//   runs. That setting is temporary, and it is not this rule.
// - Friends yield: a request to push the boy, stop him, trip him or carry him is refused.
// - An empty road id leaves nobody beside him.
// - The roster's stand_in flag is read, never written. Only the lead clears it, in the file.
// - A road friend more than rejoinDistance metres behind the boy and out of view for more than rejoinOutOfViewS
//   seconds (src/companions/settings.mjs: 8 m and 1 s) is a failed route. The rule records the failure. It does
//   not bring the friend back. The live route check is later work.
//
// This file proves the rule in code and tests only. It is not wired into the live walker, its physics or its
// navigation (src/companions/gearlings.mjs and the files beside it).
import { GEARLING_SETTINGS } from './settings.mjs';
import { dirOf, distanceH, dot, sub } from './math.mjs';

/** The schema name the roster file carries. */
export const ROSTER_SCHEMA = 'wildsky-crew-roster/1';
/** At most this many friends are on the road with the boy. */
export const ROAD_LIMIT = 1;
/** What a friend never does to the boy. Friends yield instead. */
export const ACTS_ON_THE_BOY = Object.freeze(['push', 'stop', 'trip', 'carry']);
/** The one act toward the boy this rule accepts: getting out of his way. */
export const YIELD = 'yield';
/**
 * A road friend is a failed route when it is further behind the boy than `behindM` and has been out of view for
 * longer than `outOfViewS`. Both numbers are the follow settings' rejoin figures, read here, never copied.
 */
export const ROUTE_FAIL = Object.freeze({
    behindM: GEARLING_SETTINGS.rejoinDistance,
    outOfViewS: GEARLING_SETTINGS.rejoinOutOfViewS,
});

const ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const isId = (x) => typeof x === 'string' && ID.test(x);
const isPlainObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isPoint = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);

function deepFreeze(value) {
    if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const inner of Object.values(value)) deepFreeze(inner);
    }
    return value;
}

/**
 * Every problem with a parsed roster, in plain words; an empty list means it can be read.
 * A period is `{ road, jobs }`: `road` is one friend's id, or "" for nobody, and never a list; `jobs` maps a job's
 * name to the one friend's id that is active inside that job.
 */
export function rosterProblems(data) {
    if (!isPlainObject(data)) return ['the roster must be an object'];
    const problems = [];
    if (data.schema !== ROSTER_SCHEMA) problems.push(`schema must be "${ROSTER_SCHEMA}", not ${JSON.stringify(data.schema)}`);
    if (typeof data.stand_in !== 'boolean') problems.push('stand_in must be true or false, and may not be left out');
    if (!isPlainObject(data.periods) || Object.keys(data.periods).length === 0) {
        problems.push('periods must name at least one period');
        return problems;
    }
    for (const [name, period] of Object.entries(data.periods)) {
        if (!isId(name)) problems.push(`period name ${JSON.stringify(name)} is not an id`);
        if (!isPlainObject(period)) {
            problems.push(`period ${name} must be an object with road and jobs`);
            continue;
        }
        const unknown = Object.keys(period).filter((key) => key !== 'road' && key !== 'jobs');
        if (unknown.length) problems.push(`period ${name}: unknown field ${unknown.join(', ')}`);
        if (Array.isArray(period.road)) {
            problems.push(`period ${name}: road holds one id or "", not a list (at most ${ROAD_LIMIT} friend walks the road)`);
        } else if (period.road !== '' && !isId(period.road)) {
            problems.push(`period ${name}: road must be one id, or "" for nobody`);
        }
        if (!isPlainObject(period.jobs)) {
            problems.push(`period ${name}: jobs must be an object of job name to one id`);
            continue;
        }
        for (const [job, id] of Object.entries(period.jobs)) {
            if (!isId(job)) problems.push(`period ${name}: job name ${JSON.stringify(job)} is not an id`);
            if (Array.isArray(id)) problems.push(`period ${name}, job ${job}: one id, not a list`);
            else if (!isId(id)) problems.push(`period ${name}, job ${job}: ${JSON.stringify(id)} is not an id`);
        }
    }
    return problems;
}

/**
 * Reads a parsed roster (the JSON of content/game/crew-roster.json) into a frozen object:
 * `{ schema, standIn, periods: { [name]: { road, jobs } } }`. Throws with every problem at once.
 */
export function readRoster(data) {
    const problems = rosterProblems(data);
    if (problems.length) throw new Error(`crew roster: ${problems.join('; ')}`);
    const periods = {};
    for (const [name, period] of Object.entries(data.periods)) periods[name] = { road: period.road, jobs: { ...period.jobs } };
    return deepFreeze({ schema: data.schema, standIn: data.stand_in, periods });
}

/** Whether a travel count fits the rule: a whole number from 0 to ROAD_LIMIT. */
export function travelCountProblem(count) {
    if (!Number.isInteger(count) || count < 0) return 'not-a-count';
    if (count > ROAD_LIMIT) return 'at-most-one-on-the-road';
    return null;
}

/**
 * Watches one road friend for a failed route: further than ROUTE_FAIL.behindM behind the boy (measured flat, and
 * behind the way he faces) and out of view for longer than ROUTE_FAIL.outOfViewS. Each time that happens it records
 * one failure. It returns no position and moves nothing.
 */
export class RouteWatch {
    #id = null;
    #outSince = null;
    #recorded = false;
    #lastT = null;
    #failures = [];

    /**
     * One observation at game time `t` (seconds): the friend's and the boy's positions ([x, y, z], metres, y up),
     * the way the boy faces (`boyYawDeg`, 0 along +Z) and whether the friend is on screen. A different friend
     * or a time earlier than the last one (a rewind) starts the watch again.
     */
    observe({ t, id, friend, boy, boyYawDeg, onScreen }) {
        if (!Number.isFinite(t)) throw new Error('RouteWatch.observe: t must be a number of seconds');
        if (!isId(id)) throw new Error('RouteWatch.observe: id must be a friend id');
        if (!isPoint(friend) || !isPoint(boy)) throw new Error('RouteWatch.observe: friend and boy must be [x, y, z]');
        if (!Number.isFinite(boyYawDeg)) throw new Error('RouteWatch.observe: boyYawDeg must be a number of degrees');
        if (typeof onScreen !== 'boolean') throw new Error('RouteWatch.observe: onScreen must be true or false');
        if (id !== this.#id || (this.#lastT !== null && t < this.#lastT)) this.reset();
        this.#id = id;
        this.#lastT = t;
        const distanceM = distanceH(friend, boy);
        const behind = dot(sub(friend, boy), dirOf(boyYawDeg)) < 0;
        const away = distanceM > ROUTE_FAIL.behindM && behind && !onScreen;
        if (!away) {
            this.#outSince = null;
            this.#recorded = false;
            return Object.freeze({ t, id, distanceM, behind, onScreen, away: false, failed: false });
        }
        if (this.#outSince === null) this.#outSince = t;
        const outOfViewS = t - this.#outSince;
        if (!this.#recorded && outOfViewS > ROUTE_FAIL.outOfViewS) {
            this.#recorded = true;
            const record = Object.freeze({ kind: 'failed-route', id, since: this.#outSince, at: t, behindM: distanceM, outOfViewS });
            this.#failures.push(record);
            return Object.freeze({ t, id, distanceM, behind, onScreen, away: true, failed: true, outOfViewS, record });
        }
        return Object.freeze({ t, id, distanceM, behind, onScreen, away: true, failed: this.#recorded, outOfViewS });
    }

    /** Every failure recorded so far, oldest first. */
    failures() {
        return this.#failures.slice();
    }

    /** Forgets the open episode (not the failures already recorded). */
    reset() {
        this.#id = null;
        this.#outSince = null;
        this.#recorded = false;
        this.#lastT = null;
    }
}

/**
 * The rule for one period of the story. Who may walk the road and who is active at a job come from the roster;
 * the boy starts with nobody beside him until a road request names the roster's road friend.
 */
export class Beside {
    #roster;
    #period;
    #road = null;
    #job = null;
    #second = null;
    #log = [];
    #watch = new RouteWatch();

    constructor(roster, { period } = {}) {
        if (!isPlainObject(roster) || roster.schema !== ROSTER_SCHEMA || !Object.isFrozen(roster)) {
            throw new Error('Beside needs a roster from readRoster()');
        }
        if (!Object.hasOwn(roster.periods, period)) {
            throw new Error(`Beside: the roster has no period ${JSON.stringify(period)} (it has ${Object.keys(roster.periods).join(', ')})`);
        }
        this.#roster = roster;
        this.#period = period;
    }

    /** The roster's stand_in flag. Read only: nothing here changes it. */
    get standIn() {
        return this.#roster.standIn;
    }

    get period() {
        return this.#period;
    }

    /** The roster's road id for this period: one id, or "" for nobody. */
    get roadId() {
        return this.#roster.periods[this.#period].road;
    }

    /** The friend beside the boy, or null. */
    beside() {
        return this.#road;
    }

    /** The friends on the road with the boy: never more than ROAD_LIMIT. */
    roadFollowers() {
        return this.#road === null ? [] : [this.#road];
    }

    /** The named job the boy is inside, or null. */
    job() {
        return this.#job;
    }

    /** The second friend active inside the current job, if any. Never on the road. */
    jobFriends() {
        return this.#second === null ? [] : [this.#second];
    }

    /** Whether a friend is active now: beside the boy on the road, or inside the current job. */
    isActive(id) {
        return id !== null && (id === this.#road || id === this.#second);
    }

    /** Every request so far with its answer, oldest first. */
    log() {
        return this.#log.slice();
    }

    #answer(request, ok, reason, extra = {}) {
        const entry = Object.freeze({ ...request, ok, reason, ...extra });
        this.#log.push(entry);
        return entry;
    }

    /** Asks for `id` to walk the road beside the boy. */
    requestRoad(id) {
        const request = { kind: 'road', id };
        if (!isId(id)) return this.#answer(request, false, 'not-an-id');
        if (this.#road === id) return this.#answer(request, true, 'already-beside');
        if (this.#road !== null) return this.#answer(request, false, 'one-already-beside');
        if (this.roadId === '') return this.#answer(request, false, 'nobody-on-the-road-in-this-period');
        if (id !== this.roadId) return this.#answer(request, false, 'not-the-road-friend');
        // A job may have activated this same friend first. Count it only on the road now.
        if (this.#second === id) this.#second = null;
        this.#road = id;
        this.#watch.reset();
        return this.#answer(request, true, 'beside');
    }

    /** The friend beside the boy leaves the road. The roster still names it, so it may be asked back. */
    leaveRoad() {
        const request = { kind: 'leave-road', id: this.#road };
        if (this.#road === null) return this.#answer(request, false, 'nobody-beside');
        this.#road = null;
        this.#watch.reset();
        return this.#answer(request, true, 'left-the-road');
    }

    #jobFriend(name) {
        const jobs = this.#roster.periods[this.#period].jobs;
        return Object.hasOwn(jobs, name) ? jobs[name] : null;
    }

    /** The boy enters a named job. The roster says whether a second friend is active there. */
    enterJob(name) {
        const request = { kind: 'enter-job', job: name };
        if (!isId(name)) return this.#answer(request, false, 'not-a-job-name');
        if (this.#job === name) return this.#answer(request, true, 'already-inside');
        if (this.#job !== null) return this.#answer(request, false, 'inside-another-job');
        this.#job = name;
        return this.#answer(request, true, 'inside', { second: this.#jobFriend(name) });
    }

    /** The boy leaves the job. Its second friend is no longer active, and it does not join the road. */
    leaveJob() {
        const request = { kind: 'leave-job', job: this.#job };
        if (this.#job === null) return this.#answer(request, false, 'not-inside-a-job');
        this.#job = null;
        this.#second = null;
        return this.#answer(request, true, 'left');
    }

    /** Asks for `id` to be active inside the current job. It stays at the job and never joins the road. */
    requestJob(id) {
        const request = { kind: 'job', id, job: this.#job };
        if (!isId(id)) return this.#answer(request, false, 'not-an-id');
        if (this.#job === null) return this.#answer(request, false, 'not-inside-a-named-job');
        const named = this.#jobFriend(this.#job);
        if (named === null) return this.#answer(request, false, 'this-job-names-no-second-friend');
        if (id !== named) return this.#answer(request, false, 'not-this-jobs-friend');
        // The roster may name the road friend for the job too. Then nobody new is active: no second identity.
        if (id === this.#road) return this.#answer(request, true, 'the-road-friend-works-here');
        this.#second = id;
        return this.#answer(request, true, 'at-the-job');
    }

    /** Zero always fits. One requires a road id in this period. Changes nobody's place. */
    requestTravelCount(count) {
        const request = { kind: 'travel-count', count };
        const problem = travelCountProblem(count);
        if (problem) return this.#answer(request, false, problem);
        if (count === 1 && this.roadId === '') return this.#answer(request, false, 'nobody-on-the-road-in-this-period');
        return this.#answer(request, true, count === 0 ? 'nobody-on-the-road' : 'one-on-the-road');
    }

    /** Asks for a friend to do `act` to the boy. Friends yield: push, stop, trip and carry are refused. */
    requestAct(act, { by = null } = {}) {
        const request = { kind: 'act', act, by };
        if (ACTS_ON_THE_BOY.includes(act)) return this.#answer(request, false, 'friends-yield');
        if (act === YIELD) return this.#answer(request, true, 'yield');
        return this.#answer(request, false, 'not-an-act-this-rule-knows');
    }

    /**
     * One observation of the road friend's route (see RouteWatch.observe). With nobody beside the boy there is no
     * route to watch. A failed route is recorded and returned. The friend stays where it is and stays beside him.
     */
    observeRoute({ t, friend, boy, boyYawDeg, onScreen }) {
        if (this.#road === null) {
            if (!Number.isFinite(t)) throw new Error('Beside.observeRoute: t must be a number of seconds');
            return Object.freeze({ t, watched: false, failed: false });
        }
        return Object.freeze({ watched: true, ...this.#watch.observe({ t, id: this.#road, friend, boy, boyYawDeg, onScreen }) });
    }

    /** Every failed route recorded for the road friends of this Beside, oldest first. */
    routeFailures() {
        return this.#watch.failures();
    }
}

/** A Beside for one period of a roster read with readRoster(). */
export function createBeside(roster, { period } = {}) {
    return new Beside(roster, { period });
}
