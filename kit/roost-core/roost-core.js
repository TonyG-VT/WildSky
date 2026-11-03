// roost-core 1.0.0 (classic script: sets globalThis.M1RoostCore), from kit/m1-roost.yaml 0.12.0. src/ sha256 1674bab7b3b8497d376d1c4db82d59dd71edbc9e723595a004bb06c88f2f391f
// Built from kit/roost-core/src/ by kit/roost-core/node/tools/build.mjs; do not edit. kit/roost-core/DESIGN.md is the design.
(() => {
  // src/spec-data.ts
  var SPEC_VERSION = "0.12.0";
  var PERCH_COUNT = 10;
  var GEARLING_IDS = ["gearling.01", "gearling.02", "gearling.03", "gearling.04", "gearling.05", "gearling.06", "gearling.07", "gearling.08", "gearling.09", "gearling.10"];
  var PERCH_IDS = ["perch.01", "perch.02", "perch.03", "perch.04", "perch.05", "perch.06", "perch.07", "perch.08", "perch.09", "perch.10"];
  var HOME_AT_START = ["gearling.01", "gearling.02", "gearling.03"];
  var GROUPS = {
    "home": ["gearling.01", "gearling.02", "gearling.03"],
    "roof": ["gearling.04", "gearling.05"],
    "barrel": ["gearling.06"],
    "long-grass": ["gearling.07", "gearling.08", "gearling.09", "gearling.10"]
  };
  var RUNAWAY_GROUPS = ["roof", "barrel", "long-grass"];
  var ROOF_GROUP = "roof";
  var LINE_IDS = ["line.rafi.roost.intro", "line.rafi.roost.found-roof", "line.rafi.roost.found-barrel", "line.rafi.roost.found-grass", "line.rafi.roost.cheer", "line.tassel.roost.attention", "line.tassel.roost.strategy"];
  var TASSEL_LINE_PREFIX = "line.tassel.";
  var TIMINGS_MS = {
    first_cue_ms: 8e3,
    stuck_ms: 2e4,
    offer_open_ms: 1e4,
    declined_quiet_ms: 9e4,
    tap_gap_ms: 4e3
  };
  var LEVELS = {
    attention: 2,
    strategy: 3,
    scaffold: 4,
    steps: 5,
    together: 6
  };
  var ANCHOR_ROOST = "anchor.roost";
  var ANCHOR_TRELLIS_BOTTOM = "anchor.trellis_bottom";
  var PLAYER_PLACES = ["ground", "roof", "trellis"];
  var REFUSALS_KEPT = 16;
  var SETUP_DATA = {
    "start": { offers: true, calls: [] },
    "at-roost": { offers: false, calls: [["reachRoost"]] },
    "at-roost-help": { offers: true, calls: [["reachRoost"]] },
    "grass-four-following": { offers: false, calls: [["reachRoost"], ["follow", "gearling.07"], ["follow", "gearling.08"], ["follow", "gearling.09"], ["follow", "gearling.10"]] },
    "all-following": { offers: false, calls: [["reachRoost"], ["follow", "gearling.04"], ["follow", "gearling.05"], ["follow", "gearling.06"], ["follow", "gearling.07"], ["follow", "gearling.08"], ["follow", "gearling.09"], ["follow", "gearling.10"]] },
    "seven-at-roost": { offers: false, calls: [["reachRoost"], ["follow", "gearling.04"], ["follow", "gearling.05"], ["follow", "gearling.06"], ["follow", "gearling.07"], ["follow", "gearling.08"], ["follow", "gearling.09"], ["follow", "gearling.10"]] },
    "edge-walk": { offers: false, calls: [["reachRoost"]] }
  };

  // src/guide.ts
  function nextOfferAt(S) {
    if (!S.offersOn || S.begunAt === null || isDone(S) || S.level >= LEVELS.together || S.offer !== null) return null;
    let at = S.begunAt + TIMINGS_MS.first_cue_ms;
    const progress = S.lastProgressAt === null ? S.begunAt : maxInt(S.begunAt, S.lastProgressAt);
    at = maxInt(at, progress + TIMINGS_MS.stuck_ms);
    if (S.noOfferUntil !== null) at = maxInt(at, S.noOfferUntil);
    if (S.lastOfferTakenAt !== null) at = maxInt(at, S.lastOfferTakenAt);
    return at;
  }
  function nextAt(S) {
    let at = null;
    const take = (v) => {
      if (v !== null) at = at === null ? v : minInt(at, v);
    };
    if (S.line !== null) take(S.line.endsAt);
    if (S.offer !== null) take(S.offer.closesAt);
    if (!S.quiet) take(nextOfferAt(S));
    return at;
  }
  function lastingLevels(S) {
    const out = [];
    if (isDone(S)) return out;
    for (let l = LEVELS.scaffold; l <= minInt(S.level, LEVELS.together); l++) out.push(l);
    return out;
  }
  function isTassel(line) {
    return line.slice(0, TASSEL_LINE_PREFIX.length) === TASSEL_LINE_PREFIX;
  }
  var RANK = { "line-end": 0, "line-start": 1, "line-pause": 2, "line-resume": 3, "offer-declined": 4, "help-offer": 5 };
  function before(a, b) {
    return a.at < b.at || a.at === b.at && RANK[a.type] < RANK[b.type];
  }
  function sortEvents(events) {
    for (let i = 1; i < events.length; i++) {
      const e = events[i];
      let j = i - 1;
      while (j >= 0 && before(e, events[j])) {
        events[j + 1] = events[j];
        j -= 1;
      }
      events[j + 1] = e;
    }
  }
  function startHead(S, at, events) {
    const q = S.lineQueue.shift();
    if (q === void 0) return;
    S.line = { id: q.id, startedAt: at, endsAt: at + q.lengthMs, remainingMs: null };
    events.push({ at, type: "line-start", line: q.id });
  }
  function endLine(S, at, quiet, events) {
    if (S.line === null) return;
    events.push({ at, type: "line-end", line: S.line.id });
    S.line = null;
    const head = S.lineQueue[0];
    if (head !== void 0 && !(quiet && isTassel(head.id))) startHead(S, at, events);
  }
  function declineOffer(S, at, events) {
    if (S.offer === null) return;
    events.push({ at, type: "offer-declined", level: S.offer.level });
    S.offer = null;
    S.noOfferUntil = at + TIMINGS_MS.declined_quiet_ms;
  }
  function openOffer(S, at, events) {
    const level = maxInt(LEVELS.attention, S.level + 1);
    S.offer = { level, openedAt: at, closesAt: at + TIMINGS_MS.offer_open_ms };
    events.push({ at, type: "help-offer", level });
  }
  function advanceCall(S, t, quiet) {
    if (!okTime(t) || typeof quiet !== "boolean") return refuse("bad-argument");
    if (t < S.clock) return refuse("time-backwards", S.clock);
    const events = [];
    const wasQuiet = S.quiet;
    for (; ; ) {
      const lineEnd = S.line !== null ? S.line.endsAt : null;
      const close = S.offer !== null ? S.offer.closesAt : null;
      const open = wasQuiet ? null : nextOfferAt(S);
      let at = null;
      let which = 0;
      if (lineEnd !== null && lineEnd <= t) {
        at = lineEnd;
        which = 1;
      }
      if (close !== null && close <= t && (at === null || close < at)) {
        at = close;
        which = 2;
      }
      if (open !== null && open <= t && (at === null || open < at)) {
        at = open;
        which = 3;
      }
      if (at === null) break;
      if (which === 1) endLine(S, at, wasQuiet, events);
      else if (which === 2) declineOffer(S, at, events);
      else openOffer(S, at, events);
    }
    S.clock = t;
    S.quiet = quiet;
    if (!wasQuiet && quiet && S.line !== null && S.line.endsAt !== null && isTassel(S.line.id)) {
      S.line.remainingMs = S.line.endsAt - t;
      S.line.endsAt = null;
      events.push({ at: t, type: "line-pause", line: S.line.id });
    }
    if (wasQuiet && !quiet) {
      if (S.line !== null && S.line.endsAt === null && S.line.remainingMs !== null) {
        S.line.endsAt = t + S.line.remainingMs;
        S.line.remainingMs = null;
        events.push({ at: t, type: "line-resume", line: S.line.id });
      } else if (S.line === null && S.lineQueue.length > 0) {
        startHead(S, t, events);
      }
      const due = nextOfferAt(S);
      if (due !== null && due <= t) openOffer(S, t, events);
    }
    sortEvents(events);
    return { ok: true, events, next_at: nextAt(S) };
  }
  var ROOST_POINT = (S) => ({ point: ANCHOR_ROOST, at: xz(S.places.roost) });
  function onGround(w) {
    return w.player.on === PLAYER_PLACES[0];
  }
  function goalPoint(S, w, group) {
    const lost = membersOf(group).filter((i) => S.gState[i] === "lost");
    if (lost.length === 0) return null;
    if (group === ROOF_GROUP && onGround(w)) return { point: ANCHOR_TRELLIS_BOTTOM, at: xz(S.places.trellis_bottom) };
    const player = playerXZ(w);
    let best = null;
    let bestD = 0;
    for (const i of lost) {
      const at = xz(w.lost[GEARLING_IDS[i]]);
      const d = dist2(player, at);
      if (best === null || d < bestD) {
        best = { point: GEARLING_IDS[i], at };
        bestD = d;
      }
    }
    return best;
  }
  function wayAfterReach(S, w) {
    const player = playerXZ(w);
    let best = null;
    let bestD = 0;
    for (const g of RUNAWAY_GROUPS) {
      const p = goalPoint(S, w, g);
      if (p === null) continue;
      const d = dist2(player, p.at);
      if (best === null || d < bestD) {
        best = { goal: g, point: p.point, at: p.at };
        bestD = d;
      }
    }
    if (best !== null) return best;
    const r = ROOST_POINT(S);
    return { goal: "roost", point: r.point, at: r.at };
  }
  function askWayCall(S, where) {
    if (!okWhere(where)) return refuse("bad-argument");
    if (S.begunAt === null) {
      const r = ROOST_POINT(S);
      return { ok: true, goal: "roost", point: r.point, at: r.at };
    }
    const missing = firstMissing(S, where);
    if (missing !== null) return refuse("missing-position", missing);
    const way = wayAfterReach(S, where);
    return { ok: true, goal: way.goal, point: way.point, at: way.at };
  }
  function nearestOpenPerch(S, w) {
    const player = playerXZ(w);
    let best = null;
    let bestD = 0;
    for (let p = 0; p < PERCH_IDS.length; p++) {
      const g = S.perchG[p];
      if (g !== null && S.gState[g] === "perched") continue;
      const d = dist2(player, S.places.perches[p]);
      if (best === null || d < bestD) {
        best = p;
        bestD = d;
      }
    }
    return best === null ? null : PERCH_IDS[best];
  }
  function tapTasselCall(S, where) {
    if (!okWhere(where)) return refuse("bad-argument");
    if (S.begunAt === null) return refuse("not-begun");
    if (isDone(S)) return refuse("done");
    if (S.lastTapAt !== null && S.clock - S.lastTapAt < TIMINGS_MS.tap_gap_ms) {
      return { ok: true, level: S.level, merged: true, took_offer: false, climbed: false, perch: null };
    }
    S.lastTapAt = S.clock;
    if (S.level >= LEVELS.together) {
      return { ok: true, level: LEVELS.together, merged: false, took_offer: false, climbed: false, perch: null };
    }
    const level = maxInt(LEVELS.attention, S.level + 1);
    S.level = level;
    let tookOffer = false;
    if (S.offer !== null && S.offer.level === level) {
      tookOffer = true;
      S.offer = null;
      S.lastOfferTakenAt = S.clock;
    }
    const perch = level === LEVELS.attention ? nearestOpenPerch(S, where) : null;
    return { ok: true, level, merged: false, took_offer: tookOffer, climbed: true, perch };
  }
  function targetLevel(S) {
    if (isDone(S) || S.level < LEVELS.scaffold) return 0;
    return minInt(S.level, LEVELS.together);
  }
  function togetherTarget(S, w) {
    const player = playerXZ(w);
    let best = null;
    let bestD = 0;
    for (const g of RUNAWAY_GROUPS) {
      for (const i of membersOf(g)) {
        if (S.gState[i] !== "lost") continue;
        const id = GEARLING_IDS[i];
        const p = g === ROOF_GROUP && onGround(w) ? { point: ANCHOR_TRELLIS_BOTTOM, at: xz(S.places.trellis_bottom) } : { point: id, at: xz(w.lost[id]) };
        const d = dist2(player, p.at);
        if (best === null || d < bestD) {
          best = { goal: g, point: p.point, at: p.at, gearling: id };
          bestD = d;
        }
      }
    }
    if (best !== null) return best;
    const r = ROOST_POINT(S);
    return { goal: "roost", point: r.point, at: r.at, gearling: null };
  }
  function helpTargetCall(S, where) {
    if (!okWhere(where)) return refuse("bad-argument");
    const level = targetLevel(S);
    if (level >= LEVELS.steps) {
      const missing = firstMissing(S, where);
      if (missing !== null) return refuse("missing-position", missing);
    }
    let target = null;
    if (level === LEVELS.together) target = togetherTarget(S, where);
    else if (level === LEVELS.steps) {
      const way = wayAfterReach(S, where);
      target = { goal: way.goal, point: way.point, at: way.at, gearling: null };
    }
    return { ok: true, level, target };
  }
  function sayCall(S, line, lengthMs) {
    if (typeof line !== "string" || !okLength(lengthMs)) return refuse("bad-argument");
    if (LINE_IDS.indexOf(line) < 0) return refuse("unknown-line");
    if (S.line === null && S.lineQueue.length === 0 && !(S.quiet && isTassel(line))) {
      S.line = { id: line, startedAt: S.clock, endsAt: S.clock + lengthMs, remainingMs: null };
      return { ok: true, starts_at: S.clock, queued: 0 };
    }
    S.lineQueue.push({ id: line, lengthMs });
    return { ok: true, starts_at: null, queued: S.lineQueue.length };
  }

  // src/core.ts
  var VERSION = "1.0.0";
  var POS_LIMIT = 1e7;
  var T_MAX = 1e9;
  var CALL_NAMES = ["follow", "goHome", "landed", "snapshot", "reachRoost", "advance", "askWay", "tapTassel", "helpTarget", "say"];
  function maxInt(a, b) {
    return a > b ? a : b;
  }
  function minInt(a, b) {
    return a < b ? a : b;
  }
  function dist2(a, b) {
    const dx = a.x - b.x;
    const dz = a.z - b.z;
    return dx * dx + dz * dz;
  }
  function xz(p) {
    return { x: p.x, z: p.z };
  }
  function clone(v) {
    if (Array.isArray(v)) return v.map(clone);
    if (v !== null && typeof v === "object") {
      const out = {};
      for (const k of Object.keys(v)) out[k] = clone(v[k]);
      return out;
    }
    return v;
  }
  function refuse(reason, detail) {
    return detail === void 0 ? { ok: false, refused: reason } : { ok: false, refused: reason, detail };
  }
  function groupOfId(id) {
    const all = ["home", ...RUNAWAY_GROUPS];
    for (const g of all) if (GROUPS[g].indexOf(id) >= 0) return g;
    return "home";
  }
  var GROUP_OF = GEARLING_IDS.map(groupOfId);
  function membersOf(group) {
    const out = [];
    for (let i = 0; i < GEARLING_IDS.length; i++) if (GROUP_OF[i] === group) out.push(i);
    return out;
  }
  function isDone(S) {
    return S.tally === PERCH_COUNT;
  }
  function signature(name) {
    switch (name) {
      case "follow":
      case "landed":
        return ["id"];
      case "advance":
        return ["int", "bool"];
      case "askWay":
      case "tapTassel":
      case "helpTarget":
        return ["where"];
      case "say":
        return ["id", "int"];
      default:
        return [];
    }
  }
  function isObj(v) {
    return typeof v === "object" && v !== null && !Array.isArray(v);
  }
  function hasOwn(o, k) {
    return Object.prototype.hasOwnProperty.call(o, k);
  }
  function canonInt(v) {
    return typeof v === "number" && Number.isSafeInteger(v) ? v + 0 : null;
  }
  function canonXZ(v) {
    if (!isObj(v)) return null;
    const x = v.x;
    const z = v.z;
    return { x: canonInt(x), z: canonInt(z) };
  }
  function canonWhere(v) {
    if (!isObj(v)) return null;
    const p = v.player;
    const l = v.lost;
    let player = null;
    if (isObj(p)) {
      const x = p.x;
      const z = p.z;
      const on = p.on;
      player = { x: canonInt(x), z: canonInt(z), on: typeof on === "string" ? on : null };
    }
    let lost = null;
    if (isObj(l)) {
      const keys = Object.keys(l);
      if (keys.every((k) => GEARLING_IDS.indexOf(k) >= 0)) {
        lost = {};
        for (const id of GEARLING_IDS) if (keys.indexOf(id) >= 0) lost[id] = canonXZ(l[id]);
      }
    }
    return { player, lost };
  }
  function canon(kind, v) {
    switch (kind) {
      case "id":
        return typeof v === "string" ? v : null;
      case "int":
        return canonInt(v);
      case "bool":
        return typeof v === "boolean" ? v : null;
      case "where":
        return canonWhere(v);
    }
  }
  function canonArgs(name, raw) {
    const kinds = signature(name);
    try {
      return kinds.map((k, i) => canon(k, raw[i]));
    } catch {
      return kinds.map(() => null);
    }
  }
  function okTime(v) {
    return typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= T_MAX;
  }
  function okLength(v) {
    return typeof v === "number" && Number.isSafeInteger(v) && v >= 1 && v <= T_MAX;
  }
  function okCoord(v) {
    return typeof v === "number" && Number.isSafeInteger(v) && v >= -POS_LIMIT && v <= POS_LIMIT;
  }
  function okWhere(w) {
    if (!isObj(w)) return false;
    const c = w;
    if (c.player === null || c.lost === null) return false;
    if (!okCoord(c.player.x) || !okCoord(c.player.z)) return false;
    if (c.player.on === null || PLAYER_PLACES.indexOf(c.player.on) < 0) return false;
    for (const k of Object.keys(c.lost)) {
      const v = c.lost[k];
      if (v === null || v === void 0 || !okCoord(v.x) || !okCoord(v.z)) return false;
    }
    return true;
  }
  function playerXZ(w) {
    return { x: w.player.x, z: w.player.z };
  }
  function firstMissing(S, w) {
    for (let i = 0; i < GEARLING_IDS.length; i++) {
      if (S.gState[i] === "lost" && !hasOwn(w.lost, GEARLING_IDS[i])) return GEARLING_IDS[i];
    }
    return null;
  }
  function rawXZ(v) {
    if (!isObj(v)) return { isObj: false, x: void 0, z: void 0 };
    const x = v.x;
    const z = v.z;
    return { isObj: true, x, z };
  }
  function readOptions(o) {
    let perchCount, homeAtStart, places, t, offers, onCall;
    let home = null;
    let roost = { isObj: false, x: void 0, z: void 0 };
    let trellis = roost;
    let perches = null;
    try {
      if (!isObj(o)) throw new TypeError("createRoost: the options must be an object");
      perchCount = o.perchCount;
      homeAtStart = o.homeAtStart;
      places = o.places;
      t = o.t;
      offers = o.offers;
      onCall = o.onCall;
      if (Array.isArray(homeAtStart)) home = Array.from(homeAtStart);
      if (isObj(places)) {
        roost = rawXZ(places.roost);
        trellis = rawXZ(places.trellis_bottom);
        const ps = places.perches;
        if (Array.isArray(ps)) perches = Array.from(ps, rawXZ);
      }
    } catch (e) {
      throw e instanceof TypeError ? e : new TypeError("createRoost: the options could not be read");
    }
    const typed = (v) => v.isObj && typeof v.x === "number" && typeof v.z === "number";
    if (typeof perchCount !== "number") throw new TypeError("createRoost: perchCount must be a number");
    if (home === null || !home.every((h) => typeof h === "string")) throw new TypeError("createRoost: homeAtStart must be a list of Gearling ids");
    if (!isObj(places)) throw new TypeError("createRoost: places must be an object");
    if (!typed(roost) || !typed(trellis)) throw new TypeError("createRoost: places.roost and places.trellis_bottom must each be { x, z }");
    if (perches === null || !perches.every(typed)) throw new TypeError("createRoost: places.perches must be a list of { x, z }");
    if (typeof t !== "number") throw new TypeError("createRoost: t must be a number");
    if (typeof offers !== "boolean") throw new TypeError("createRoost: offers must be true or false");
    if (onCall !== void 0 && typeof onCall !== "function") throw new TypeError("createRoost: onCall must be a function, or left out");
    if (perchCount !== PERCH_COUNT) throw new RangeError(`createRoost: perchCount must be ${PERCH_COUNT}`);
    const homeList = home;
    if (homeList.length !== HOME_AT_START.length || homeList.some((h, i) => h !== HOME_AT_START[i])) {
      throw new RangeError(`createRoost: homeAtStart must be ${HOME_AT_START.join(", ")}`);
    }
    const placed = (v) => okCoord(v.x) && okCoord(v.z);
    if (!placed(roost) || !placed(trellis) || !perches.every(placed)) {
      throw new RangeError(`createRoost: every x and z must be a whole number of mm, at most ${POS_LIMIT} either way`);
    }
    if (perches.length !== PERCH_COUNT) throw new RangeError(`createRoost: places.perches must hold ${PERCH_COUNT} spots`);
    if (!okTime(t)) throw new RangeError(`createRoost: t must be a whole number of ms from 0 to ${T_MAX}`);
    const p = (v) => ({ x: v.x + 0, z: v.z + 0 });
    return {
      opts: {
        perchCount,
        homeAtStart: [...homeList],
        places: { roost: p(roost), trellis_bottom: p(trellis), perches: perches.map(p) },
        t: t + 0,
        offers
      },
      onCall: onCall ?? null
    };
  }
  var pageRoosts = 0;
  function newRoost(options, numbered) {
    const { opts, onCall } = readOptions(options);
    const roostNo = numbered ? ++pageRoosts : 0;
    const S = {
      roostNo,
      places: opts.places,
      offersOn: opts.offers,
      onCall,
      clock: opts.t,
      quiet: false,
      begunAt: null,
      followCount: 0,
      gState: GEARLING_IDS.map((id) => HOME_AT_START.indexOf(id) >= 0 ? "perched" : "lost"),
      gOrder: GEARLING_IDS.map(() => null),
      gPerch: GEARLING_IDS.map((id) => {
        const h = HOME_AT_START.indexOf(id);
        return h >= 0 ? h : null;
      }),
      perchG: PERCH_IDS.map((_, p) => p < HOME_AT_START.length ? GEARLING_IDS.indexOf(HOME_AT_START[p]) : null),
      tally: HOME_AT_START.length,
      landing: [],
      found: [],
      level: 0,
      offer: null,
      noOfferUntil: null,
      lastProgressAt: null,
      lastTapAt: null,
      lastOfferTakenAt: null,
      line: null,
      lineQueue: [],
      seq: 0,
      refusedCalls: 0,
      refusals: []
    };
    const roost = Object.freeze({
      follow: (...a) => run(S, "follow", a),
      goHome: (...a) => run(S, "goHome", a),
      landed: (...a) => run(S, "landed", a),
      snapshot: () => snapshotOf(S),
      reachRoost: (...a) => run(S, "reachRoost", a),
      advance: (...a) => run(S, "advance", a),
      askWay: (...a) => run(S, "askWay", a),
      tapTassel: (...a) => run(S, "tapTassel", a),
      helpTarget: (...a) => run(S, "helpTarget", a),
      say: (...a) => run(S, "say", a),
      call: (name, args) => callByName(S, name, args)
    });
    if (onCall !== null) {
      const entry = { roost: roostNo, seq: 0, t: opts.t, call: "createRoost", args: [clone(opts)], answer: { ok: true } };
      try {
        onCall(entry);
      } catch {
      }
    }
    return { roost, S };
  }
  function callByName(S, name, args) {
    let raw = [];
    try {
      if (Array.isArray(args)) raw = args;
    } catch {
      raw = [];
    }
    if (typeof name !== "string" || CALL_NAMES.indexOf(name) < 0) {
      const answer = refuse("bad-argument");
      record(S, typeof name === "string" ? name : "?", [], answer);
      return answer;
    }
    return run(S, name, raw);
  }
  function run(S, name, raw) {
    if (name === "snapshot") return snapshotOf(S);
    const args = canonArgs(name, raw);
    const quietBefore = S.quiet;
    const answer = handle(S, name, args);
    const silent = name === "advance" && answer.ok && answer.events.length === 0 && S.quiet === quietBefore;
    if (!silent) record(S, name, args, answer);
    return answer;
  }
  function record(S, call, args, answer) {
    S.seq += 1;
    if (!answer.ok) {
      S.refusedCalls += 1;
      S.refusals.push({ seq: S.seq, call, refused: answer.refused });
      while (S.refusals.length > REFUSALS_KEPT) S.refusals.shift();
    }
    if (S.onCall !== null) {
      const entry = { roost: S.roostNo, seq: S.seq, t: S.clock, call, args: clone(args), answer: clone(answer) };
      try {
        S.onCall(entry);
      } catch {
      }
    }
  }
  function handle(S, name, a) {
    switch (name) {
      case "follow":
        return follow(S, a[0]);
      case "goHome":
        return goHome(S);
      case "landed":
        return landed(S, a[0]);
      case "reachRoost":
        return reachRoost(S);
      case "advance":
        return advanceCall(S, a[0], a[1]);
      case "askWay":
        return askWayCall(S, a[0]);
      case "tapTassel":
        return tapTasselCall(S, a[0]);
      case "helpTarget":
        return helpTargetCall(S, a[0]);
      case "say":
        return sayCall(S, a[0], a[1]);
      default:
        return refuse("bad-argument");
    }
  }
  function follow(S, g) {
    if (typeof g !== "string") return refuse("bad-argument");
    const i = GEARLING_IDS.indexOf(g);
    if (i < 0) return refuse("unknown-gearling");
    if (S.begunAt === null) return refuse("not-begun");
    if (S.gState[i] !== "lost") return refuse("not-lost", S.gState[i]);
    S.followCount += 1;
    S.gState[i] = "following";
    S.gOrder[i] = S.followCount;
    S.lastProgressAt = S.clock;
    return { ok: true, order: S.followCount };
  }
  function goHome(S) {
    if (S.begunAt === null) return refuse("not-begun");
    const followers = [];
    for (let i = 0; i < GEARLING_IDS.length; i++) if (S.gState[i] === "following") followers.push(i);
    if (followers.length === 0) return refuse("no-followers");
    for (let a = 1; a < followers.length; a++) {
      const g = followers[a];
      let b = a - 1;
      while (b >= 0 && S.gOrder[followers[b]] > S.gOrder[g]) {
        followers[b + 1] = followers[b];
        b -= 1;
      }
      followers[b + 1] = g;
    }
    const home = [];
    for (const g of followers) {
      const p = S.perchG.indexOf(null);
      S.perchG[p] = g;
      S.gPerch[g] = p;
      S.gState[g] = "going-home";
      S.landing.push(g);
      home.push({ gearling: GEARLING_IDS[g], perch: PERCH_IDS[p] });
    }
    return { ok: true, home };
  }
  function landed(S, g) {
    if (typeof g !== "string") return refuse("bad-argument");
    const i = GEARLING_IDS.indexOf(g);
    if (i < 0) return refuse("unknown-gearling");
    if (S.gState[i] !== "going-home") return refuse("not-going-home", S.gState[i]);
    if (S.landing[0] !== i) return refuse("out-of-order", GEARLING_IDS[S.landing[0]]);
    S.landing.shift();
    S.gState[i] = "perched";
    S.tally += 1;
    S.lastProgressAt = S.clock;
    const group = GROUP_OF[i];
    let found = null;
    if (group !== "home" && membersOf(group).every((m) => S.gState[m] === "perched")) {
      found = group;
      S.found.push(group);
    }
    const done = isDone(S);
    if (done) S.offer = null;
    return { ok: true, tally: S.tally, done, found };
  }
  function reachRoost(S) {
    if (S.begunAt !== null) return refuse("already-begun");
    S.begunAt = S.clock;
    return { ok: true };
  }
  function snapshotOf(S) {
    return {
      core: VERSION,
      spec: SPEC_VERSION,
      t: S.clock,
      perch_count: PERCH_COUNT,
      offers_on: S.offersOn,
      begun: S.begunAt !== null,
      begun_at: S.begunAt,
      done: isDone(S),
      tally: S.tally,
      follow_count: S.followCount,
      gearlings: GEARLING_IDS.map((id, i) => {
        const p = S.gPerch[i];
        return { id, group: GROUP_OF[i], state: S.gState[i], order: S.gOrder[i], perch: p === null ? null : PERCH_IDS[p] };
      }),
      perches: PERCH_IDS.map((id, p) => {
        const g = S.perchG[p];
        return { id, full: g !== null && S.gState[g] === "perched", gearling: g === null ? null : GEARLING_IDS[g] };
      }),
      landing_queue: S.landing.map((i) => GEARLING_IDS[i]),
      found: [...S.found],
      help: {
        level: S.level,
        lasting: lastingLevels(S),
        offer: S.offer === null ? null : { level: S.offer.level, opened_at: S.offer.openedAt, closes_at: S.offer.closesAt },
        no_offer_until: S.noOfferUntil,
        next_offer_at: nextOfferAt(S),
        last_progress_at: S.lastProgressAt,
        last_tap_at: S.lastTapAt,
        last_offer_taken_at: S.lastOfferTakenAt
      },
      line: S.line === null ? null : { id: S.line.id, started_at: S.line.startedAt, ends_at: S.line.endsAt, remaining_ms: S.line.remainingMs },
      line_queue: S.lineQueue.map((q) => ({ id: q.id, length_ms: q.lengthMs })),
      quiet: S.quiet,
      next_at: nextAt(S),
      refused_calls: S.refusedCalls,
      refusals: S.refusals.map((r) => ({ seq: r.seq, call: r.call, refused: r.refused }))
    };
  }

  // src/golden.ts
  function thrownKind(e) {
    return e instanceof RangeError ? "RangeError" : "TypeError";
  }
  function read(o, key) {
    try {
      return isObj(o) ? o[key] : void 0;
    } catch {
      return void 0;
    }
  }
  function hasOwn2(o, k) {
    return Object.prototype.hasOwnProperty.call(o, k);
  }
  function jsonEqual(a, b) {
    if (a === b) return true;
    if (Array.isArray(a)) {
      if (!Array.isArray(b) || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!jsonEqual(a[i], b[i])) return false;
      return true;
    }
    if (isObj(a) && isObj(b)) {
      const ka = Object.keys(a);
      const kb = Object.keys(b);
      if (ka.length !== kb.length) return false;
      for (const k of ka) if (!hasOwn2(b, k) || !jsonEqual(a[k], b[k])) return false;
      return true;
    }
    return false;
  }
  function runCase(c) {
    const rawName = read(c, "name");
    const name = typeof rawName === "string" ? rawName : "";
    let made;
    try {
      made = newRoost(read(c, "create"), false);
    } catch (e) {
      return { name, threw: thrownKind(e), answers: [] };
    }
    const answers = [];
    const steps = read(c, "steps");
    if (Array.isArray(steps)) {
      for (const s of steps) answers.push(made.roost.call(read(s, "call"), read(s, "args")));
    }
    return { name, threw: null, answers };
  }
  function runJob(job) {
    const id = read(job, "id");
    const cases = read(job, "cases");
    return {
      format: "m1-golden-result/1",
      job: typeof id === "string" ? id : "",
      impl: { name: "roost-core", version: VERSION },
      cases: Array.isArray(cases) ? cases.map((c) => runCase(c)) : []
    };
  }
  function isCreate(e) {
    return read(e, "call") === "createRoost" && read(e, "seq") === 0;
  }
  function seqOf(e) {
    const s = read(e, "seq");
    return typeof s === "number" && Number.isSafeInteger(s) ? s : -1;
  }
  function callOf(e) {
    const c = read(e, "call");
    return typeof c === "string" ? c : "?";
  }
  function acceptedAdvance(call, answer) {
    return call === "advance" && read(answer, "ok") === true;
  }
  function asJson(v) {
    return v === void 0 ? null : clone(v);
  }
  function replay(entries) {
    const list = Array.isArray(entries) ? entries : [];
    const first = list[0];
    if (!isCreate(first)) {
      const actual = first === void 0 ? null : { seq: seqOf(first), call: callOf(first) };
      return { ok: false, steps: 0, mismatches: [{ seq: seqOf(first), call: "createRoost", expected: { seq: 0, call: "createRoost" }, actual }], snapshot: null };
    }
    const args0 = read(first, "args");
    let made;
    try {
      made = newRoost(Array.isArray(args0) ? args0[0] : void 0, false);
    } catch (e) {
      return { ok: false, steps: 0, mismatches: [{ seq: 0, call: "createRoost", expected: asJson(read(first, "answer")), actual: { threw: thrownKind(e) } }], snapshot: null };
    }
    const roost = made.roost;
    const S = made.S;
    const roostNo = read(first, "roost");
    const mismatches = [];
    let steps = 0;
    let nextSeq = 1;
    for (let k = 1; k < list.length; k++) {
      const e = list[k];
      const seq = seqOf(e);
      const call = callOf(e);
      const entryRoost = read(e, "roost");
      if (!isObj(e) || entryRoost !== roostNo) {
        mismatches.push({ seq, call, expected: { roost: asJson(roostNo) }, actual: { roost: asJson(entryRoost) } });
        continue;
      }
      if (seq !== nextSeq) mismatches.push({ seq, call, expected: { seq: nextSeq }, actual: { seq } });
      nextSeq = seq >= 0 ? seq + 1 : nextSeq + 1;
      const t = read(e, "t");
      const logged = read(e, "answer");
      if (!acceptedAdvance(call, logged) && typeof t === "number" && t > S.clock) {
        const silent = roost.advance(t, S.quiet);
        if (!silent.ok || silent.events.length > 0) mismatches.push({ seq, call: "advance", expected: null, actual: silent });
      }
      const answer = roost.call(call, read(e, "args"));
      steps += 1;
      if (!jsonEqual(answer, logged)) mismatches.push({ seq, call, expected: asJson(logged), actual: answer });
      if (t !== S.clock) mismatches.push({ seq, call, expected: { t: S.clock }, actual: { t: asJson(t) } });
    }
    return { ok: mismatches.length === 0, steps, mismatches, snapshot: roost.snapshot() };
  }
  function logToCase(entries, name) {
    const list = Array.isArray(entries) ? entries : [];
    const first = list[0];
    const created = isCreate(first);
    const args0 = read(first, "args");
    const create = created && Array.isArray(args0) && args0[0] !== void 0 ? clone(args0[0]) : null;
    let made;
    try {
      made = newRoost(create, false);
    } catch (e) {
      const throws = thrownKind(e);
      const about2 = created ? `a roost-core call log whose createRoost options throw a ${throws}, so its case has no steps: ${list.length - 1} entries after createRoost` : `a roost-core call log with no createRoost entry at seq 0, so its case can only throw: ${list.length} entries`;
      return { format: "m1-roost-golden/1", name: String(name), about: about2, covers: ["gates.list[G8-math]"], create, create_throws: throws, steps: [] };
    }
    const roost = made.roost;
    const S = made.S;
    const roostNo = read(first, "roost");
    let calls = 0;
    let silent = 0;
    const steps = [];
    for (let k = 1; k < list.length; k++) {
      const e = list[k];
      if (!isObj(e) || read(e, "roost") !== roostNo) continue;
      const call = callOf(e);
      const rawArgs = read(e, "args");
      const args = Array.isArray(rawArgs) ? clone(rawArgs) : [];
      const t = read(e, "t");
      const answer = read(e, "answer");
      if (!acceptedAdvance(call, answer) && typeof t === "number" && t > S.clock) {
        const quiet = S.quiet;
        roost.advance(t, quiet);
        steps.push({ call: "advance", args: [t, quiet], answer: null });
        silent += 1;
      }
      roost.call(call, clone(args));
      steps.push({ call, args, answer: asJson(answer) });
      calls += 1;
    }
    const about = `a roost-core call log made into a case by logToCase: ${calls} logged calls after createRoost, and ${silent} skipped advances put back unchecked`;
    return { format: "m1-roost-golden/1", name: String(name), about, covers: ["gates.list[G8-math]"], create, create_throws: null, steps };
  }

  // src/index.ts
  function deepFreeze(v) {
    if (v !== null && typeof v === "object") {
      for (const k of Object.keys(v)) deepFreeze(v[k]);
      Object.freeze(v);
    }
    return v;
  }
  var version = VERSION;
  var spec = SPEC_VERSION;
  var IDS = deepFreeze({
    gearlings: [...GEARLING_IDS],
    perches: [...PERCH_IDS],
    groups: { home: [...GROUPS.home], roof: [...GROUPS.roof], barrel: [...GROUPS.barrel], "long-grass": [...GROUPS["long-grass"]] },
    lines: [...LINE_IDS]
  });
  var TIMINGS = deepFreeze({
    first_cue_ms: TIMINGS_MS.first_cue_ms,
    stuck_ms: TIMINGS_MS.stuck_ms,
    offer_open_ms: TIMINGS_MS.offer_open_ms,
    declined_quiet_ms: TIMINGS_MS.declined_quiet_ms,
    tap_gap_ms: TIMINGS_MS.tap_gap_ms
  });
  var SETUPS = deepFreeze(
    Object.fromEntries(Object.keys(SETUP_DATA).map((k) => [k, { offers: SETUP_DATA[k].offers, calls: SETUP_DATA[k].calls.map((c) => [...c]) }]))
  );
  function createRoost(options) {
    return newRoost(options, true).roost;
  }
  function runCase2(c) {
    return runCase(c);
  }
  function runJob2(job) {
    return runJob(job);
  }
  function replay2(entries) {
    return replay(entries);
  }
  function logToCase2(entries, name) {
    return logToCase(entries, name);
  }

  // src/classic-entry.ts
  globalThis.M1RoostCore = Object.freeze({ version, spec, IDS, TIMINGS, SETUPS, createRoost, runCase: runCase2, runJob: runJob2, replay: replay2, logToCase: logToCase2 });
})();
