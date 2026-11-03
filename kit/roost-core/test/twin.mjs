// kit/roost-core/test/twin.mjs: roost-core's independent twin. node/test/property.mjs plays the same random call
// sequences through it and roost-core and compares them call by call (DESIGN.md, Changes during build 9).
//
// Kimi wrote it from the spec alone on 2026-11-02: kimi-code/k3.1-pro at thinking effort max, through the Kimi
// Code CLI, run headless inside the studio sandbox (tools/sandbox/run.sh), in its own clone of the repo, which
// held no roost-core code. Its prompt, made by node/tools/twin-prompt.mjs, copies word for word the roost_core
// section and the other parts of kit/m1-roost.yaml that roost-core serves; from this unit's DESIGN.md its rules,
// API, snapshot, setups, log, replay and golden-case parts and its first five changes during build; the harness
// design's roost_core gaps; and the slice contract's roost mission and Tassel's timings, ladder and help rules.
// It never saw src/, the built files or golden/.
// Kimi's own notes follow this header as it wrote them: the spec passages it relied on and every ambiguity it
// met, with the reading it chose.
//
// Kimi's file was 37,639 bytes, sha256 9c57b467fc6f9e5f764b3aad15a7b54e40a21a485f1c98e72f37d34b3106545b. Its
// roosts matched roost-core in every call of the property test's runs. Where the test, or the lead's checks with
// jobs, cases and logs of the wrong shape, found the two disagreeing, in the log, replay, logToCase, runCase, runJob
// and SETUPS, the lead settled each disagreement against the spec (DESIGN.md, Changes during build 12 to 14). The
// changes made to the twin are marked "lead fix N" where they are:
//   1. SETUPS lists the setups in test_hook.setups.list's order, edge-walk last.
//   2. A logged number is null unless it is a safe integer (Kimi's logged any finite number, 0.5 and 2^53 too).
//   3. replay's steps counts the log's entries replayed, not the advances put back before them.
//   4. replay reports its mismatches as settled where Changes during build 3 leaves them open: the shapes, how seq
//      counts on, the advance put back, the order within one entry, and the createRoost entry.
//   5. logToCase gives about and covers, leaves out other roosts' entries and puts advances back as replay does.
//   6. runCase and runJob read a job or case of the wrong shape as missing, so they never throw, and give '' for a
//      name or id that isn't a string.
//   7. replay compares answers as JSON values, so key order doesn't count, and reports an entry that isn't an
//      object as one of another roost.
//   8. logToCase writes a step's call as '?' when the entry's isn't a string and its args as [] when they aren't a
//      list, and leaves out an entry that isn't an object.
// roost-core changed too: replay's t mismatch and its report of an entry that isn't an object (12), and logToCase's
// cases for a log it can't replay and the clock and quiet it puts advances back from (13).

/*
Written by Kimi (kimi-code/k3.1-pro) from the specification alone.

Spec passages relied on for decisions that were not obvious:
- Part 1, Rules; Arguments; Order of checks; Changes during build 1 and 4: argument
  validation, T_MAX, canonical JSON arguments, refusal bookkeeping, and error types.
- Part 1, API and the call table; Part 2, gaps 1-3; Part 3, gearlings.who_is_where,
  roost.perches.what and gearlings.going_home: ids, follow order, perch assignment,
  landing order, refusal details, and found groups.
- Part 1, Time; Help; Lines; Part 2, gaps 5-7; Part 3, tassel.help.offers,
  tassel.quiet_during.paused_line and tassel.lines_never_overlap: timer processing,
  offer delays, line pausing, queue holding, event order, and next_at.
- Part 1, The way and helpTarget; Part 2, gap 4; Part 3,
  tassel.pointing_the_way.goal_points and tassel.help.levels: lost-position checks,
  squared-distance ties, goal points, and lasting targets.
- Part 1, Snapshot; Setups; Logging; Changes during build 2-5; Part 3,
  test_hook.event_types[type=roost-core-call] and test_hook.setups: snapshot shape,
  setup calls, log suppression, entry times, roost numbering, replay, and logToCase.
- Part 1, Golden case files and The golden route; Part 3, test_hook.golden: case and
  job result shapes. Part 3, audio.lines.ids supplies the seven known line ids.

Ambiguities, gaps, and contradictions encountered, with the reading chosen:
- Part 1, Snapshot: `core` is not expanded. It is the exported core version, "1.0.0";
  `spec` is "0.12.0".
- Part 1, Snapshot perches: `full` means physically perched, while `gearling` also
  names a going-home reservation. Thus a reserved perch can have full false, and the
  level-2 "not yet full" search may select it. goHome instead uses unreserved perches.
- Part 1, Setups vs Part 3, test_hook.setups.list: SETUPS follows the design table's
  key order (start, at-roost, edge-walk, at-roost-help, grass-four-following,
  all-following, seven-at-roost); the YAML supplies the same calls and offers values.
- Part 1, createRoost and Part 2, gap 1: arrays and null are not option objects;
  wrong array lengths and exact-value failures are RangeErrors, while absent fields,
  non-array collections, and wrongly typed members are TypeErrors. All type checks
  precede all value checks. An explicitly undefined onCall is treated as absent.
- Part 1, Arguments and Changes during build 4: finite numbers of the right JS type
  are retained in logged args even when their value is invalid; non-finite numbers
  and wrong types become null. Unknown keys in where.lost make the whole lost value
  null, preserving the bad-argument refusal when the JSON log is replayed. Extra
  keys elsewhere are dropped. Missing lost ids remain absent for missing-position.
- Part 1, Calls never throw and Logging: exceptions from the external onCall callback
  are swallowed so they cannot change roost behavior or make a roost call throw.
- Part 1, Order of checks: unknown-gearling and unknown-line are semantic argument
  checks, before state checks, but all bad-argument checks come before either one.
- Part 1, landed/found: found contains only roof, barrel, and long-grass, in landing
  completion order; the three initially perched home Gearlings do not add `home`.
- Part 1, Help/next_offer_at: quiet suppresses the timer in next_at but does not erase
  help.next_offer_at. Offers open only from advance, never directly from another call;
  an immediately due next_offer_at/next_at is not clamped to the current clock.
- Part 1, Help/helpTarget/Snapshot: done clears an offer and lasting levels but keeps
  help.level as the highest used. At together on ground, a roof target has point
  anchor.trellis_bottom while its gearling field still names the selected runaway.
- Part 1, Time steps 1-4 vs Events: transitions are processed in the stated steps,
  then the emitted event list is stably ordered by time and the explicit equal-time
  priority, so a pause at t precedes an offer event at t.
- Part 1, replay: `steps` counts calls actually replayed, including put-back advances
  and excluding wrong-roost entries. Entry sequence expectations follow positions in
  the supplied log. A put-back-event mismatch uses call "advance", the associated
  entry's seq, expected null, and the complete actual advance answer. A trailing
  suppressed advance has no later entry from which to recover its clock, so replay
  necessarily finishes at the last logged call rather than inventing that advance.
- Part 1, Changes during build 3: createRoost answer and t are checked like other
  entries. A create throw has expected {ok:true} and actual {threw}. A missing create
  entry reports expected {seq:0,call:"createRoost"} and the actual seq/call pair.
  Metadata mismatches precede the answer mismatch for the same entry.
- Part 1, logToCase and Golden case files: the generated case has format, name,
  create, create_throws, steps (no unspecified about or covers keys). It preserves
  logged answers and inserts answer-null advance steps using the same rule as replay.
- Part 1, runCase/runJob/replay: their inputs otherwise follow the declared TypeScript
  shapes. Their internally created roosts have roost number 0 and do not increment
  the page counter. JSON comparison means JSON.stringify text, including key order.
*/

const version = '1.0.0';
const spec = '0.12.0';
const T_MAX = 1000000000;
const POSITION_MAX = 10000000;

const IDS = {
  gearlings: [
    'gearling.01', 'gearling.02', 'gearling.03', 'gearling.04', 'gearling.05',
    'gearling.06', 'gearling.07', 'gearling.08', 'gearling.09', 'gearling.10'
  ],
  perches: [
    'perch.01', 'perch.02', 'perch.03', 'perch.04', 'perch.05',
    'perch.06', 'perch.07', 'perch.08', 'perch.09', 'perch.10'
  ],
  groups: {
    home: ['gearling.01', 'gearling.02', 'gearling.03'],
    roof: ['gearling.04', 'gearling.05'],
    barrel: ['gearling.06'],
    'long-grass': ['gearling.07', 'gearling.08', 'gearling.09', 'gearling.10']
  },
  lines: [
    'line.rafi.roost.intro',
    'line.rafi.roost.found-roof',
    'line.rafi.roost.found-barrel',
    'line.rafi.roost.found-grass',
    'line.rafi.roost.cheer',
    'line.tassel.roost.attention',
    'line.tassel.roost.strategy'
  ]
};

const TIMINGS = {
  first_cue_ms: 8000,
  stuck_ms: 20000,
  offer_open_ms: 10000,
  declined_quiet_ms: 90000,
  tap_gap_ms: 4000
};

// lead fix 1: the setups come in test_hook.setups.list's order, edge-walk last; DESIGN.md's table puts at-roost and
// edge-walk in one row, so it fixes no order between them, and the YAML wins (roost_core.design).
const SETUPS = {
  start: { offers: true, calls: [] },
  'at-roost': { offers: false, calls: [['reachRoost']] },
  'at-roost-help': { offers: true, calls: [['reachRoost']] },
  'grass-four-following': {
    offers: false,
    calls: [
      ['reachRoost'],
      ['follow', 'gearling.07'], ['follow', 'gearling.08'],
      ['follow', 'gearling.09'], ['follow', 'gearling.10']
    ]
  },
  'all-following': {
    offers: false,
    calls: [
      ['reachRoost'],
      ['follow', 'gearling.04'], ['follow', 'gearling.05'],
      ['follow', 'gearling.06'], ['follow', 'gearling.07'],
      ['follow', 'gearling.08'], ['follow', 'gearling.09'],
      ['follow', 'gearling.10']
    ]
  },
  'seven-at-roost': {
    offers: false,
    calls: [
      ['reachRoost'],
      ['follow', 'gearling.04'], ['follow', 'gearling.05'],
      ['follow', 'gearling.06'], ['follow', 'gearling.07'],
      ['follow', 'gearling.08'], ['follow', 'gearling.09'],
      ['follow', 'gearling.10']
    ]
  },
  'edge-walk': { offers: false, calls: [['reachRoost']] }
};

const GROUP_OF = new Map();
for (const group of ['home', 'roof', 'barrel', 'long-grass']) {
  for (const id of IDS.groups[group]) GROUP_OF.set(id, group);
}
const KNOWN_GEARLING = new Set(IDS.gearlings);
const KNOWN_LINE = new Set(IDS.lines);
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isRecord = value => typeof value === 'object' && value !== null && !Array.isArray(value);
const isSafe = value => Number.isSafeInteger(value);
const validPositionNumber = value => isSafe(value) && Math.abs(value) <= POSITION_MAX;
const isTassel = id => id.startsWith('line.tassel.');

function copyJson(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return value === 0 ? 0 : value;
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map(item => copyJson(item));
  if (typeof value === 'object') {
    const result = {};
    for (const key of Object.keys(value)) {
      if (value[key] !== undefined) result[key] = copyJson(value[key]);
    }
    return result;
  }
  return null;
}

function sameJson(a, b) {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function typeError() {
  throw new TypeError('invalid roost options');
}

function rangeError() {
  throw new RangeError('invalid roost option value');
}

function readCreateOptions(raw) {
  if (!isRecord(raw)) typeError();
  let source;
  try {
    source = {
      perchCount: raw.perchCount,
      homeAtStart: raw.homeAtStart,
      places: raw.places,
      t: raw.t,
      offers: raw.offers,
      onCall: raw.onCall
    };
    if (Array.isArray(source.homeAtStart)) {
      source.homeAtStart = Array.from({ length: source.homeAtStart.length }, (_, i) => source.homeAtStart[i]);
    }
    if (isRecord(source.places)) {
      source.places = {
        roost: source.places.roost,
        trellis_bottom: source.places.trellis_bottom,
        perches: source.places.perches
      };
      for (const key of ['roost', 'trellis_bottom']) {
        if (isRecord(source.places[key])) {
          source.places[key] = { x: source.places[key].x, z: source.places[key].z };
        }
      }
      if (Array.isArray(source.places.perches)) {
        source.places.perches = Array.from(
          { length: source.places.perches.length },
          (_, i) => source.places.perches[i]
        );
        for (let i = 0; i < source.places.perches.length; i += 1) {
          if (isRecord(source.places.perches[i])) {
            source.places.perches[i] = {
              x: source.places.perches[i].x,
              z: source.places.perches[i].z
            };
          }
        }
      }
    }
  } catch {
    typeError();
  }

  const validXZType = point => isRecord(point) && typeof point.x === 'number' && typeof point.z === 'number';
  if (typeof source.perchCount !== 'number') typeError();
  if (!Array.isArray(source.homeAtStart) || source.homeAtStart.some(id => typeof id !== 'string')) typeError();
  if (!isRecord(source.places)) typeError();
  if (!validXZType(source.places.roost) || !validXZType(source.places.trellis_bottom)) typeError();
  if (!Array.isArray(source.places.perches) || source.places.perches.some(point => !validXZType(point))) typeError();
  if (typeof source.t !== 'number') typeError();
  if (typeof source.offers !== 'boolean') typeError();
  if (source.onCall !== undefined && typeof source.onCall !== 'function') typeError();

  const validXZValue = point => validPositionNumber(point.x) && validPositionNumber(point.z);
  if (source.perchCount !== 10 || !isSafe(source.perchCount)) rangeError();
  if (source.homeAtStart.length !== 3 || source.homeAtStart.some((id, i) => id !== IDS.gearlings[i])) rangeError();
  if (source.places.perches.length !== 10) rangeError();
  if (!validXZValue(source.places.roost) || !validXZValue(source.places.trellis_bottom)) rangeError();
  if (source.places.perches.some(point => !validXZValue(point))) rangeError();
  if (!isSafe(source.t) || source.t < 0 || source.t > T_MAX) rangeError();

  const copyPoint = point => ({ x: point.x === 0 ? 0 : point.x, z: point.z === 0 ? 0 : point.z });
  return {
    data: {
      perchCount: 10,
      homeAtStart: source.homeAtStart.slice(),
      places: {
        roost: copyPoint(source.places.roost),
        trellis_bottom: copyPoint(source.places.trellis_bottom),
        perches: source.places.perches.map(copyPoint)
      },
      t: source.t === 0 ? 0 : source.t,
      offers: source.offers
    },
    onCall: source.onCall
  };
}

// lead fix 2: only a safe integer is a number of the right kind, so a fraction or a whole number past 2^53 is logged
// as null like any other wrong kind (DESIGN.md, Rules: every number in and out is a safe integer; roost_core.numbers;
// Changes during build 4). Kimi's version logged any finite number, so a log entry could carry 0.5 or 2^53.
function readNumber(value) {
  if (!isSafe(value)) return null;
  return value === 0 ? 0 : value;
}

function readString(value) {
  return typeof value === 'string' ? value : null;
}

function readBoolean(value) {
  return typeof value === 'boolean' ? value : null;
}

function readXZ(value) {
  if (!isRecord(value)) return null;
  return { x: readNumber(value.x), z: readNumber(value.z) };
}

function readWhere(value) {
  if (!isRecord(value)) return null;
  const rawPlayer = value.player;
  const rawLost = value.lost;
  const player = isRecord(rawPlayer) ? {
    x: readNumber(rawPlayer.x),
    z: readNumber(rawPlayer.z),
    on: readString(rawPlayer.on)
  } : null;
  let lost = null;
  if (isRecord(rawLost)) {
    const keys = Object.keys(rawLost);
    if (keys.every(key => KNOWN_GEARLING.has(key))) {
      lost = {};
      for (const id of IDS.gearlings) {
        if (own(rawLost, id)) lost[id] = readXZ(rawLost[id]);
      }
    }
  }
  return { player, lost };
}

const ARG_READERS = {
  follow: [readString],
  goHome: [],
  landed: [readString],
  reachRoost: [],
  advance: [readNumber, readBoolean],
  askWay: [readWhere],
  tapTassel: [readWhere],
  helpTarget: [readWhere],
  say: [readString, readNumber]
};

function readArguments(name, supplied) {
  const readers = ARG_READERS[name];
  try {
    return readers.map((reader, index) => reader(supplied[index]));
  } catch {
    return readers.map(() => null);
  }
}

function validXZ(value) {
  return isRecord(value) && validPositionNumber(value.x) && validPositionNumber(value.z);
}

function validWhere(where) {
  if (!isRecord(where) || !isRecord(where.player) || !isRecord(where.lost)) return false;
  if (!validPositionNumber(where.player.x) || !validPositionNumber(where.player.z)) return false;
  if (!['ground', 'roof', 'trellis'].includes(where.player.on)) return false;
  return Object.keys(where.lost).every(id => KNOWN_GEARLING.has(id) && validXZ(where.lost[id]));
}

function distanceSquared(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

let nextPageRoost = 1;

function makeRoost(rawOptions, roostNumber, normalized = null) {
  const normalizedOptions = normalized || readCreateOptions(rawOptions);
  const options = normalizedOptions.data;
  const onCall = normalizedOptions.onCall;
  let clock = options.t;
  let quiet = false;
  let begun = false;
  let begunAt = null;
  let done = false;
  let tally = 3;
  let followCount = 0;
  let refusedCalls = 0;
  let sequence = 0;
  let line = null;
  const lineQueue = [];
  const landingQueue = [];
  const found = [];
  const refusals = [];

  const gearlings = IDS.gearlings.map((id, index) => ({
    id,
    group: GROUP_OF.get(id),
    state: index < 3 ? 'perched' : 'lost',
    order: null,
    perch: index < 3 ? IDS.perches[index] : null
  }));
  const perches = IDS.perches.map((id, index) => ({
    id,
    full: index < 3,
    gearling: index < 3 ? IDS.gearlings[index] : null
  }));
  const help = {
    level: 0,
    offer: null,
    noOfferUntil: null,
    lastProgressAt: null,
    lastTapAt: null,
    lastOfferTakenAt: null
  };

  function emit(entry) {
    if (onCall === undefined) return;
    try {
      onCall(entry);
    } catch {
      // External logging cannot alter the engine-free decisions.
    }
  }

  emit({
    roost: roostNumber,
    seq: 0,
    t: clock,
    call: 'createRoost',
    args: [copyJson(options)],
    answer: { ok: true }
  });

  function gearling(id) {
    return gearlings.find(item => item.id === id);
  }

  function nextOfferAt() {
    if (!options.offers || !begun || done || help.level === 6 || help.offer !== null) return null;
    const progress = help.lastProgressAt === null ? begunAt : help.lastProgressAt;
    let latest = Math.max(begunAt + TIMINGS.first_cue_ms, Math.max(begunAt, progress) + TIMINGS.stuck_ms);
    if (help.noOfferUntil !== null) latest = Math.max(latest, help.noOfferUntil);
    if (help.lastOfferTakenAt !== null) latest = Math.max(latest, help.lastOfferTakenAt);
    return latest;
  }

  function nextAt() {
    let result = null;
    if (line !== null && line.endsAt !== null) result = line.endsAt;
    if (help.offer !== null && (result === null || help.offer.closesAt < result)) {
      result = help.offer.closesAt;
    }
    const offerAt = nextOfferAt();
    if (!quiet && offerAt !== null && (result === null || offerAt < result)) result = offerAt;
    return result;
  }

  function missingLostPosition(where) {
    if (!begun) return null;
    for (const item of gearlings) {
      if (item.state === 'lost' && !own(where.lost, item.id)) return item.id;
    }
    return null;
  }

  function copyPoint(point) {
    return { x: point.x, z: point.z };
  }

  function nearestGroupGearling(ids, where, roofAtTrellis = false) {
    let selected = null;
    let selectedDistance = null;
    for (const id of ids) {
      const item = gearling(id);
      if (item.state !== 'lost') continue;
      const useTrellis = roofAtTrellis && where.player.on === 'ground';
      const at = useTrellis ? options.places.trellis_bottom : where.lost[id];
      const distance = distanceSquared(where.player, at);
      if (selected === null || distance < selectedDistance) {
        selected = { id, at, useTrellis };
        selectedDistance = distance;
      }
    }
    return selected;
  }

  function wayAnswer(where) {
    if (!begun) {
      return { ok: true, goal: 'roost', point: 'anchor.roost', at: copyPoint(options.places.roost) };
    }
    let selected = null;
    let selectedDistance = null;
    for (const group of ['roof', 'barrel', 'long-grass']) {
      if (!IDS.groups[group].some(id => gearling(id).state === 'lost')) continue;
      let point;
      let at;
      if (group === 'roof' && where.player.on === 'ground') {
        point = 'anchor.trellis_bottom';
        at = options.places.trellis_bottom;
      } else if (group === 'barrel') {
        point = 'gearling.06';
        at = where.lost['gearling.06'];
      } else {
        const nearest = nearestGroupGearling(IDS.groups[group], where);
        point = nearest.id;
        at = nearest.at;
      }
      const distance = distanceSquared(where.player, at);
      if (selected === null || distance < selectedDistance) {
        selected = { goal: group, point, at };
        selectedDistance = distance;
      }
    }
    if (selected === null) {
      return { ok: true, goal: 'roost', point: 'anchor.roost', at: copyPoint(options.places.roost) };
    }
    return { ok: true, goal: selected.goal, point: selected.point, at: copyPoint(selected.at) };
  }

  function togetherTarget(where) {
    let selected = null;
    let selectedDistance = null;
    for (const group of ['roof', 'barrel', 'long-grass']) {
      for (const id of IDS.groups[group]) {
        const item = gearling(id);
        if (item.state !== 'lost') continue;
        const roofAtTrellis = group === 'roof' && where.player.on === 'ground';
        const at = roofAtTrellis ? options.places.trellis_bottom : where.lost[id];
        const point = roofAtTrellis ? 'anchor.trellis_bottom' : id;
        const distance = distanceSquared(where.player, at);
        if (selected === null || distance < selectedDistance) {
          selected = { goal: group, point, at, gearling: id };
          selectedDistance = distance;
        }
      }
    }
    if (selected === null) {
      return { goal: 'roost', point: 'anchor.roost', at: copyPoint(options.places.roost), gearling: null };
    }
    return {
      goal: selected.goal,
      point: selected.point,
      at: copyPoint(selected.at),
      gearling: selected.gearling
    };
  }

  function snapshot() {
    const lasting = [];
    if (!done) {
      for (let level = 4; level <= Math.min(help.level, 6); level += 1) lasting.push(level);
    }
    return {
      core: version,
      spec,
      t: clock,
      perch_count: 10,
      offers_on: options.offers,
      begun,
      begun_at: begunAt,
      done,
      tally,
      follow_count: followCount,
      gearlings: gearlings.map(item => ({
        id: item.id,
        group: item.group,
        state: item.state,
        order: item.order,
        perch: item.perch
      })),
      perches: perches.map(perch => ({ id: perch.id, full: perch.full, gearling: perch.gearling })),
      landing_queue: landingQueue.slice(),
      found: found.slice(),
      help: {
        level: help.level,
        lasting,
        offer: help.offer === null ? null : {
          level: help.offer.level,
          opened_at: help.offer.openedAt,
          closes_at: help.offer.closesAt
        },
        no_offer_until: help.noOfferUntil,
        next_offer_at: nextOfferAt(),
        last_progress_at: help.lastProgressAt,
        last_tap_at: help.lastTapAt,
        last_offer_taken_at: help.lastOfferTakenAt
      },
      line: line === null ? null : {
        id: line.id,
        started_at: line.startedAt,
        ends_at: line.endsAt,
        remaining_ms: line.remainingMs
      },
      line_queue: lineQueue.map(item => ({ id: item.id, length_ms: item.lengthMs })),
      quiet,
      next_at: nextAt(),
      refused_calls: refusedCalls,
      refusals: refusals.map(item => ({ seq: item.seq, call: item.call, refused: item.refused }))
    };
  }

  function logged(name, args, answer) {
    sequence += 1;
    if (!answer.ok) {
      refusedCalls += 1;
      refusals.push({ seq: sequence, call: name, refused: answer.refused });
      if (refusals.length > 16) refusals.shift();
    }
    emit({
      roost: roostNumber,
      seq: sequence,
      t: name === 'advance' && answer.ok ? args[0] : clock,
      call: name,
      args: copyJson(args),
      answer: copyJson(answer)
    });
    return answer;
  }

  function refusal(name, args, reason, detail, hasDetail = false) {
    const answer = { ok: false, refused: reason };
    if (hasDetail) answer.detail = detail;
    return answer;
  }

  function startQueuedLine(at, events) {
    const next = lineQueue.shift();
    line = {
      id: next.id,
      startedAt: at,
      endsAt: at + next.lengthMs,
      remainingMs: null
    };
    events.push({ at, type: 'line-start', line: next.id });
  }

  function openOffer(at, events) {
    const level = Math.max(2, help.level + 1);
    help.offer = { level, openedAt: at, closesAt: at + TIMINGS.offer_open_ms };
    events.push({ at, type: 'help-offer', level });
  }

  function execute(name, args) {
    if (name === 'follow') {
      const id = args[0];
      if (id === null) return refusal(name, args, 'bad-argument');
      if (!KNOWN_GEARLING.has(id)) return refusal(name, args, 'unknown-gearling');
      if (!begun) return refusal(name, args, 'not-begun');
      const item = gearling(id);
      if (item.state !== 'lost') return refusal(name, args, 'not-lost', item.state, true);
      followCount += 1;
      item.state = 'following';
      item.order = followCount;
      help.lastProgressAt = clock;
      return { ok: true, order: followCount };
    }

    if (name === 'goHome') {
      if (!begun) return refusal(name, args, 'not-begun');
      const followers = gearlings.filter(item => item.state === 'following').sort((a, b) => a.order - b.order);
      if (followers.length === 0) return refusal(name, args, 'no-followers');
      const home = [];
      for (const item of followers) {
        const perch = perches.find(candidate => candidate.gearling === null);
        item.state = 'going-home';
        item.perch = perch.id;
        perch.gearling = item.id;
        landingQueue.push(item.id);
        home.push({ gearling: item.id, perch: perch.id });
      }
      return { ok: true, home };
    }

    if (name === 'landed') {
      const id = args[0];
      if (id === null) return refusal(name, args, 'bad-argument');
      if (!KNOWN_GEARLING.has(id)) return refusal(name, args, 'unknown-gearling');
      const item = gearling(id);
      if (item.state !== 'going-home') return refusal(name, args, 'not-going-home', item.state, true);
      if (landingQueue[0] !== id) return refusal(name, args, 'out-of-order', landingQueue[0], true);
      landingQueue.shift();
      item.state = 'perched';
      perches.find(perch => perch.id === item.perch).full = true;
      tally += 1;
      help.lastProgressAt = clock;
      let completed = null;
      if (item.group !== 'home' && IDS.groups[item.group].every(member => gearling(member).state === 'perched')) {
        completed = item.group;
        found.push(completed);
      }
      done = tally === 10;
      if (done) help.offer = null;
      return { ok: true, tally, done, found: completed };
    }

    if (name === 'reachRoost') {
      if (begun) return refusal(name, args, 'already-begun');
      begun = true;
      begunAt = clock;
      return { ok: true };
    }

    if (name === 'advance') {
      const t = args[0];
      const newQuiet = args[1];
      if (!isSafe(t) || t < 0 || t > T_MAX || typeof newQuiet !== 'boolean') {
        return refusal(name, args, 'bad-argument');
      }
      if (t < clock) return refusal(name, args, 'time-backwards', clock, true);

      const oldQuiet = quiet;
      const events = [];
      const priority = {
        'line-end': 0,
        'line-start': 1,
        'line-pause': 2,
        'line-resume': 3,
        'offer-declined': 4,
        'help-offer': 5
      };

      while (true) {
        let timer = null;
        let at = null;
        let timerPriority = Infinity;
        const consider = (kind, time) => {
          if (time > t) return;
          if (at === null || time < at || (time === at && priority[kind] < timerPriority)) {
            timer = kind;
            at = time;
            timerPriority = priority[kind];
          }
        };
        if (line !== null && line.endsAt !== null) consider('line-end', line.endsAt);
        if (help.offer !== null) consider('offer-declined', help.offer.closesAt);
        const offerAt = nextOfferAt();
        if (!oldQuiet && offerAt !== null) consider('help-offer', offerAt);
        if (timer === null) break;

        if (timer === 'line-end') {
          const ended = line.id;
          line = null;
          events.push({ at, type: 'line-end', line: ended });
          if (lineQueue.length > 0 && !(oldQuiet && isTassel(lineQueue[0].id))) {
            startQueuedLine(at, events);
          }
        } else if (timer === 'offer-declined') {
          const declined = help.offer;
          help.noOfferUntil = declined.closesAt + TIMINGS.declined_quiet_ms;
          events.push({ at, type: 'offer-declined', level: declined.level });
          help.offer = null;
        } else {
          openOffer(at, events);
        }
      }

      clock = t;
      quiet = newQuiet;
      if (!oldQuiet && newQuiet && line !== null && line.endsAt !== null && isTassel(line.id)) {
        line.remainingMs = line.endsAt - t;
        line.endsAt = null;
        events.push({ at: t, type: 'line-pause', line: line.id });
      }
      if (oldQuiet && !newQuiet) {
        if (line !== null && line.endsAt === null) {
          line.endsAt = t + line.remainingMs;
          line.remainingMs = null;
          events.push({ at: t, type: 'line-resume', line: line.id });
        } else if (line === null && lineQueue.length > 0 && isTassel(lineQueue[0].id)) {
          startQueuedLine(t, events);
        }
        const heldOfferAt = nextOfferAt();
        if (heldOfferAt !== null && heldOfferAt <= t) openOffer(t, events);
      }
      events.sort((a, b) => a.at - b.at || priority[a.type] - priority[b.type]);
      return { ok: true, events, next_at: nextAt() };
    }

    if (name === 'askWay') {
      const where = args[0];
      if (!validWhere(where)) return refusal(name, args, 'bad-argument');
      const missing = missingLostPosition(where);
      if (missing !== null) return refusal(name, args, 'missing-position', missing, true);
      return wayAnswer(where);
    }

    if (name === 'tapTassel') {
      const where = args[0];
      if (!validWhere(where)) return refusal(name, args, 'bad-argument');
      if (!begun) return refusal(name, args, 'not-begun');
      if (done) return refusal(name, args, 'done');
      if (help.lastTapAt !== null && clock - help.lastTapAt < TIMINGS.tap_gap_ms) {
        return { ok: true, level: help.level, merged: true, took_offer: false, climbed: false, perch: null };
      }
      help.lastTapAt = clock;
      if (help.level === 6) {
        return { ok: true, level: 6, merged: false, took_offer: false, climbed: false, perch: null };
      }
      help.level = Math.max(2, help.level + 1);
      let tookOffer = false;
      if (help.offer !== null && help.offer.level === help.level) {
        tookOffer = true;
        help.offer = null;
        help.lastOfferTakenAt = clock;
      }
      let perch = null;
      if (help.level === 2) {
        let nearestDistance = null;
        for (const candidate of perches) {
          if (candidate.full) continue;
          const index = IDS.perches.indexOf(candidate.id);
          const distance = distanceSquared(where.player, options.places.perches[index]);
          if (perch === null || distance < nearestDistance) {
            perch = candidate.id;
            nearestDistance = distance;
          }
        }
      }
      return { ok: true, level: help.level, merged: false, took_offer: tookOffer, climbed: true, perch };
    }

    if (name === 'helpTarget') {
      const where = args[0];
      if (!validWhere(where)) return refusal(name, args, 'bad-argument');
      const level = done || help.level < 4 ? 0 : Math.min(help.level, 6);
      if (level >= 5) {
        const missing = missingLostPosition(where);
        if (missing !== null) return refusal(name, args, 'missing-position', missing, true);
      }
      let target = null;
      if (level === 5) {
        const way = wayAnswer(where);
        target = { goal: way.goal, point: way.point, at: way.at, gearling: null };
      } else if (level === 6) {
        target = togetherTarget(where);
      }
      return { ok: true, level, target };
    }

    if (name === 'say') {
      const id = args[0];
      const lengthMs = args[1];
      if (id === null || !isSafe(lengthMs) || lengthMs < 1 || lengthMs > T_MAX) {
        return refusal(name, args, 'bad-argument');
      }
      if (!KNOWN_LINE.has(id)) return refusal(name, args, 'unknown-line');
      if (line === null && lineQueue.length === 0 && !(quiet && isTassel(id))) {
        line = { id, startedAt: clock, endsAt: clock + lengthMs, remainingMs: null };
        return { ok: true, starts_at: clock, queued: 0 };
      }
      lineQueue.push({ id, lengthMs });
      return { ok: true, starts_at: null, queued: lineQueue.length };
    }

    return refusal(name, args, 'bad-argument');
  }

  function invoke(name, supplied, readFailed = false) {
    if (name === 'snapshot') return snapshot();
    const args = readFailed ? ARG_READERS[name].map(() => null) : readArguments(name, supplied);
    const quietBefore = quiet;
    const answer = execute(name, args);
    if (name === 'advance' && answer.ok && answer.events.length === 0 && quiet === quietBefore) return answer;
    return logged(name, args, answer);
  }

  function call(name, supplied) {
    if (name === 'snapshot') return snapshot();
    if (typeof name !== 'string' || !own(ARG_READERS, name)) {
      const loggedName = typeof name === 'string' ? name : '?';
      return logged(loggedName, [], refusal(loggedName, [], 'bad-argument'));
    }
    let list;
    try {
      list = Array.isArray(supplied) ? supplied : [];
    } catch {
      return invoke(name, [], true);
    }
    return invoke(name, list);
  }

  return {
    follow: (...args) => invoke('follow', args),
    goHome: (...args) => invoke('goHome', args),
    landed: (...args) => invoke('landed', args),
    snapshot: () => snapshot(),
    reachRoost: (...args) => invoke('reachRoost', args),
    advance: (...args) => invoke('advance', args),
    askWay: (...args) => invoke('askWay', args),
    tapTassel: (...args) => invoke('tapTassel', args),
    helpTarget: (...args) => invoke('helpTarget', args),
    say: (...args) => invoke('say', args),
    call: (name, args) => call(name, args)
  };
}

function createRoost(options) {
  const normalized = readCreateOptions(options);
  const roostNumber = nextPageRoost;
  nextPageRoost += 1;
  return makeRoost(options, roostNumber, normalized);
}

// lead fix 6: runCase and runJob read a job or case of the wrong shape as roost-core does (DESIGN.md, Changes during
// build 14): what can't be read counts as missing, so neither throws, and a name or id that isn't a string gives ''
// (the API declares CaseResult's name and GoldenResult's job strings). Kimi's read c.name, c.steps, job.id and
// job.cases as they were, so a case with no name gave none and a job with no cases threw.
function readField(object, key) {
  try {
    return isRecord(object) ? object[key] : undefined;
  } catch {
    return undefined;
  }
}

function runCase(c) {
  const rawName = readField(c, 'name');
  const name = typeof rawName === 'string' ? rawName : '';
  let roost;
  try {
    roost = makeRoost(readField(c, 'create'), 0);
  } catch (error) {
    const threw = error && error.name === 'RangeError' ? 'RangeError' : 'TypeError';
    return { name, threw, answers: [] };
  }
  const answers = [];
  const steps = readField(c, 'steps');
  if (Array.isArray(steps)) {
    for (const step of steps) answers.push(roost.call(readField(step, 'call'), readField(step, 'args')));
  }
  return { name, threw: null, answers };
}

function runJob(job) {
  const id = readField(job, 'id');
  const cases = readField(job, 'cases');
  return {
    format: 'm1-golden-result/1',
    job: typeof id === 'string' ? id : '',
    impl: { name: 'roost-core', version },
    cases: Array.isArray(cases) ? cases.map(c => runCase(c)) : []
  };
}

function entryView(entry) {
  try {
    return {
      roost: entry.roost,
      seq: entry.seq,
      t: entry.t,
      call: entry.call,
      args: entry.args,
      answer: entry.answer
    };
  } catch {
    return { roost: null, seq: null, t: null, call: '?', args: [], answer: null };
  }
}

function acceptedLoggedAdvance(entry) {
  return entry.call === 'advance' && isRecord(entry.answer) && entry.answer.ok === true;
}

// lead fix 7: replay compares an answer with the logged one as JSON values, so the order of an object's keys doesn't
// count (replay, step 2: "compares the answer with entry.answer as JSON"; JSON objects are unordered, and a port of
// roost-core, which the golden route allows, may write its keys in another order; DESIGN.md, Changes during build
// 12). Kimi's compared JSON texts.
function sortedJson(value) {
  if (Array.isArray(value)) return value.map(item => sortedJson(item));
  if (isRecord(value)) {
    const result = {};
    for (const key of Object.keys(value).sort()) result[key] = sortedJson(value[key]);
    return result;
  }
  return value;
}

function sameJsonValue(a, b) {
  return sameJson(sortedJson(copyJson(a)), sortedJson(copyJson(b)));
}

// lead fix 3: steps counts the log's entries replayed, not the advances put back before them, as roost-core.d.ts
// declares it ("the log's entries after createRoost, each replayed and compared"); DESIGN.md doesn't say.
// lead fix 4: what replay reports, where Changes during build 3 leaves it open (DESIGN.md, Changes during build 12):
//   - a mismatch's seq is the entry's seq when that is a safe integer, else -1, and its call the entry's call when that
//     is a string, else '?' (the API declares seq a number and call a string);
//   - actual has expected's shape: { roost }, { seq } or { t };
//   - seq counts on by one from the entry before it, so after a gap or a wrong seq the count goes on from the entry's
//     own seq (one that isn't a whole number of at least 0 counts as the one expected), and an entry skipped for its
//     roost isn't counted; Kimi's version compared each seq with the entry's place in the list;
//   - the advance put back runs whenever t is a number past the clock (replay, step 2, says no more), and one that is
//     refused is reported like one that gives events, since a skipped advance can't have been refused;
//   - for one entry the order is seq, the advance put back, the answer, then t;
//   - the createRoost entry is checked only for being createRoost at seq 0 and for createRoost not throwing (replay,
//     step 2, compares the answers of the later entries); the start mismatch's call is 'createRoost', its actual null
//     for an empty log, and a createRoost that throws gives the logged answer as expected.
function replayArgs0(first) {
  return Array.isArray(first.args) ? first.args[0] : undefined;
}

function replay(entries) {
  const first = Array.isArray(entries) && entries.length > 0 ? entryView(entries[0]) : null;
  if (first === null || first.call !== 'createRoost' || first.seq !== 0) {
    return {
      ok: false,
      steps: 0,
      mismatches: [{
        seq: first !== null && isSafe(first.seq) ? first.seq : -1,
        call: 'createRoost',
        expected: { seq: 0, call: 'createRoost' },
        actual: first === null ? null : { seq: isSafe(first.seq) ? first.seq : -1, call: typeof first.call === 'string' ? first.call : '?' }
      }],
      snapshot: null
    };
  }

  let roost;
  try {
    roost = makeRoost(replayArgs0(first), 0);
  } catch (error) {
    const threw = error && error.name === 'RangeError' ? 'RangeError' : 'TypeError';
    return {
      ok: false,
      steps: 0,
      mismatches: [{ seq: 0, call: 'createRoost', expected: first.answer === undefined ? null : copyJson(first.answer), actual: { threw } }],
      snapshot: null
    };
  }

  const mismatches = [];
  let steps = 0;
  let current;
  let nextSeq = 1;

  for (let index = 1; index < entries.length; index += 1) {
    const entry = entryView(entries[index]);
    const seq = isSafe(entry.seq) ? entry.seq : -1;
    const call = typeof entry.call === 'string' ? entry.call : '?';
    // lead fix 7: an entry that isn't an object is reported as one of another roost, even when its roost reads as the
    // createRoost entry's (both missing).
    if (!isRecord(entries[index]) || entry.roost !== first.roost) {
      mismatches.push({ seq, call, expected: { roost: copyJson(first.roost) }, actual: { roost: copyJson(entry.roost) } });
      continue;
    }
    if (seq !== nextSeq) {
      mismatches.push({ seq, call, expected: { seq: nextSeq }, actual: { seq } });
    }
    nextSeq = seq >= 0 ? seq + 1 : nextSeq + 1;

    current = roost.snapshot();
    if (!acceptedLoggedAdvance(entry) && typeof entry.t === 'number' && entry.t > current.t) {
      const silent = roost.advance(entry.t, current.quiet);
      if (!silent.ok || silent.events.length > 0) {
        mismatches.push({ seq, call: 'advance', expected: null, actual: copyJson(silent) });
      }
    }

    const actual = roost.call(entry.call, entry.args);
    steps += 1;
    current = roost.snapshot();
    if (!sameJsonValue(entry.answer, actual)) {
      mismatches.push({ seq, call, expected: copyJson(entry.answer), actual: copyJson(actual) });
    }
    if (entry.t !== current.t) {
      mismatches.push({ seq, call, expected: { t: current.t }, actual: { t: copyJson(entry.t) } });
    }
  }

  return { ok: mismatches.length === 0, steps, mismatches, snapshot: roost.snapshot() };
}

// lead fix 5: logToCase gives a golden case with every key a golden case file has, about and covers included
// (DESIGN.md, Golden case files; their words are free), and it follows replay as settled in lead fix 4: an entry of
// another roost is left out, and an advance is put back whenever the entry's t is a number past the clock.
function caseOf(name, about, create, createThrows, steps) {
  return { format: 'm1-roost-golden/1', name, about, covers: ['gates.list[G8-math]'], create, create_throws: createThrows, steps };
}

function logToCase(entries, name) {
  const first = Array.isArray(entries) && entries.length > 0 ? entryView(entries[0]) : null;
  if (first === null || first.call !== 'createRoost' || first.seq !== 0) {
    return caseOf(name, 'a call log with no createRoost entry at seq 0, so its case can only throw', null, 'TypeError', []);
  }

  const create = replayArgs0(first) === undefined ? null : copyJson(replayArgs0(first));
  let roost;
  try {
    roost = makeRoost(replayArgs0(first), 0);
  } catch (error) {
    const threw = error && error.name === 'RangeError' ? 'RangeError' : 'TypeError';
    return caseOf(name, `a call log whose createRoost options throw a ${threw}`, create, threw, []);
  }

  // lead fix 8: a step's call is '?' when the entry's isn't a string, as in replay's mismatches, and its args are []
  // when the entry's aren't a list, as call() reads them, since a golden job's steps hold a string and a list (DESIGN.md,
  // The golden route; Changes during build 14); an entry that isn't an object is left out, like another roost's.
  // Kimi's wrote the entry's call and args as they were, so a step could lack its call or hold args of "x" or null.
  const steps = [];
  for (let index = 1; index < entries.length; index += 1) {
    const entry = entryView(entries[index]);
    if (!isRecord(entries[index]) || entry.roost !== first.roost) continue;
    const call = typeof entry.call === 'string' ? entry.call : '?';
    const args = Array.isArray(entry.args) ? copyJson(entry.args) : [];
    const current = roost.snapshot();
    if (!acceptedLoggedAdvance(entry) && typeof entry.t === 'number' && entry.t > current.t) {
      roost.advance(entry.t, current.quiet);
      steps.push({ call: 'advance', args: [entry.t, current.quiet], answer: null });
    }
    roost.call(call, args);
    steps.push({ call, args, answer: copyJson(entry.answer) });
  }
  return caseOf(name, `a call log made into a case, with the advances it skipped put back: ${steps.length} steps`, create, null, steps);
}

export { version, spec, IDS, TIMINGS, SETUPS, createRoost, runCase, runJob, replay, logToCase };
