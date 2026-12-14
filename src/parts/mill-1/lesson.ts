// The visit is a sequence of child actions, lines and timed movements. Distances
// on this side of the renderer are centimetres. No answer is a screen label.
import {
    assessList, chooseExtra, createAttemptRules, createHelpRules, createInterruptionRules,
    createSupplyRules, EIGHT_SKILLS, factKey, independentMeasurementCredit, seededList, validateFixedList,
    type CountedSlot, type HelpSnapshot, type ListAssessment, type SaveSink, type SkillProgress,
} from '../../../packages/gearling-lessons/src/index.ts';

export type Phase =
    | 'guess' | 'stone' | 'align' | 'crawler' | 'rope' | 'tie' | 'take'
    | 'workers' | 'ladder' | 'climb' | 'stub' | 'hook' | 'stretch' | 'pinch'
    | 'down' | 'slide' | 'rack' | 'block' | 'groove' | 'lay' | 'send'
    | 'basket' | 'hoist' | 'raise' | 'lift' | 'first' | 'swing' | 'second' | 'insert'
    | 'inspect' | 'unfasten' | 'return' | 'lower' | 'crank' | 'rotate' | 'frame'
    | 'woodOffer' | 'hatch' | 'brake' | 'scan' | 'recount' | 'result' | 'sumOffer'
    | 'release' | 'clock' | 'payoff' | 'done';
export type Obstacle = 'stub' | 'plain' | 'oldPeg' | 'slack' | 'post' | 'cloth';
export type MillAction = {
    type: Phase | 'next' | 'help' | 'easier' | 'replay' | 'liftCloth' | 'clearPeg' | 'tighten'
        | 'straighten' | 'slip' | 'count' | 'pull' | 'back' | 'skipString';
    value?: number;
    index?: number;
};
export type MillState = {
    version: 1;
    seed: number;
    phase: Phase;
    lines: string[];
    hint: string | null;
    hintStep: number;
    offerEasier: boolean;
    pendingEasier: boolean;
    easier: boolean;
    helped: string[];
    help: HelpSnapshot;
    skills: SkillProgress[];
    facts: string[];
    predictions: number;
    replayTo: Phase | null;
    guess: number;                 // -1 none, 0 raised piece, 1 other
    stone: boolean;
    starts: number[];              // two offsets from the block
    tied: boolean;
    taken: boolean;
    workers: number;               // folded machines delivered (0..2)
    level: number;                 // 0 ground, 1 mid ladder, 2 deck, 3 frame
    job: number;                   // 0 example, 1..5 solo, 6..8 fresh, 9 optional
    kind: Obstacle;
    bar: boolean;
    target: number;
    rack: number[];
    choice: number;                // -1 none, otherwise rack index
    stub: boolean;
    cloth: boolean;                // covering the far bolt
    hook: number;                  // cm from near bolt, -1 unset
    reach: number;                 // horizontal endpoint from near bolt
    sag: number;                   // extra string in cm
    bend: boolean;                 // around post
    peg: number;                   // cm of string from hook, 0 unset
    oldPeg: boolean;               // mark from previous trip remains
    surplus: number;               // string sliding past far bolt on tightening
    offset: number;                // wood from stop
    stringOffset: number;          // string from stop (-1 unset)
    laid: boolean;
    cargo: boolean;                // choice sent to basket
    lucky: boolean;                // stays fitted for the remeasure
    slip: boolean;                 // grip lost, same piece retained
    miss: 'short' | 'long' | null;
    previousMiss?: 'short' | 'long' | null;
    cause: string | null;
    tries: number;                 // committed choices on current joint or load
    bars: number;                  // installed on frame
    braces: number;                // installed on rotor, not counting four old
    wood: CountedSlot[];
    measured: ListAssessment;
    sum: number;                   // 0 rotor, 1..4 rail, 5 extra, 6 practice
    dark: number;
    pale: number;
    rings: number[];               // lamp indices, in order selected
    touches: number[];             // all touches in order, including repeats
    lit: number;
    passed: number;                // number of pieces past sensor, lit or not
    sums: CountedSlot[];
    added: ListAssessment;
    running: boolean;
    strokes: number;
    branch: boolean;
    beads: number;
};

const timber: readonly [Obstacle, number, number][] = [
    // obstacle, span, shortest piece. All racks have six lengths 5 cm apart.
    ['stub', 100, 90], ['plain', 90, 85], ['oldPeg', 85, 65],
    ['slack', 80, 70], ['post', 95, 90], ['cloth', 105, 85],
];
const spare: readonly [number, number][] = [[75, 60], [110, 95], [115, 100], [100, 80]];
const loads: readonly [number, number][] = [[4, 3], [2, 3], [5, 2], [3, 3], [5, 3], [2, 2], [5, 3]];
const measuring = timber.slice(1).map(([kind], i) => ({ id: 'joint-' + (i + 1), kind }));
const adding = loads.slice(0, 5).map(([d, p], i) => ({ id: 'load-' + i, kind: d + '+' + p }));
validateFixedList('mill', measuring);
validateFixedList('addition', adding);

function list(kind: 'mill' | 'addition', slots: CountedSlot[]) {
    const fixedItems = kind === 'mill' ? measuring : adding;
    const extraCap = kind === 'mill' ? 3 : 1;
    const hardest = kind === 'addition' ? '5+3' : slots.slice(0, 5).reverse().find(slot => !slot.independentFirstSuccess)?.kind;
    return { kind, fixedItems, slots, extraCap, ...(hardest ? { hardestMissedKind: hardest } : {}) };
}

// Each extra keeps the original obstruction, but changes both the gap and the rack.
function fresh(s: MillState) {
    const job = s.wood.length + 1;
    const pick = chooseExtra({
        ...list('mill', s.wood), seed: s.seed, usedVariantIds: [], missedExtraIds: [],
        variants: measuring.map(item => ({ originalItemId: item.id, kind: item.kind, id: item.id + '/spare-' + job })),
    });
    if (!pick) throw new Error('no spare joint pending');
    return pick;
}

function joint(seed: number, job: number, obstacle?: Obstacle) {
    const [kind, target, shortest] = obstacle
        ? [obstacle, ...spare[job - 6]] as const
        : timber[job];
    const pieces = Array.from({ length: 6 }, (_, i) => shortest + 5 * i);
    return {
        job, kind, target, rack: seededList(pieces, seed + ':mill-1:' + job),
        bar: kind === 'plain' || kind === 'oldPeg' || kind === 'slack',
    };
}

function say(...ids: (number | string)[]): string[] {
    return ids.map(id => '6.' + String(id).padStart(2, '0'));
}

export function isTimed(phase: Phase) {
    return ['rope', 'workers', 'climb', 'slide', 'hoist', 'lift', 'lower', 'rotate', 'scan', 'clock', 'payoff'].includes(phase);
}

export function newMill(seed: number): MillState {
    return {
        version: 1, seed, phase: 'guess', lines: say(1, 2, 3, 4, 5, 6, 7, 8, 9, 10),
        hint: null, hintStep: 0, offerEasier: false, pendingEasier: false, easier: false, helped: [], help: createHelpRules().snapshot(),
        skills: EIGHT_SKILLS.map(skill => ({ skill, finish: null, lastWork: null, delayedPasses: [], completedSetIds: [] })),
        facts: [], predictions: 0, replayTo: null, guess: -1, stone: true, starts: [15.5, 0], tied: false, taken: false, workers: 0, level: 0,
        ...joint(seed, 0), choice: -1, stub: true, cloth: false, hook: -1, reach: 0, sag: 0, bend: false,
        peg: 0, oldPeg: false, surplus: 0, offset: 0, stringOffset: -1, laid: false, cargo: false,
        lucky: false, slip: false, miss: null, cause: null, tries: 0, bars: 0, braces: 0,
        wood: [], measured: assessList(list('mill', [])),
        sum: 0, dark: 4, pale: 3, rings: [], touches: [], lit: 0, passed: 0,
        sums: [], added: assessList(list('addition', [])),
        running: false, strokes: 0, branch: false, beads: 0,
    };
}

const atBolt = (distance: number) => Math.abs(distance) <= 2;
const atStop = (offset: number) => offset === 0;
const precision = ['stub', 'hook', 'stretch', 'pinch'];
const board = ['rack', 'block', 'groove', 'lay', 'send'];
const brake = ['brake', 'scan', 'recount', 'result', 'sumOffer'];
const inspecting = ['inspect', 'unfasten', 'return'];

// Point to something the child can act on. Never pick a length, set a lamp,
// or make a mark on the child's behalf.
export function pointFor(s: MillState): string | null {
    const joint = s.measured.finishTogether && s.tries > 0;
    const count = s.added.finishTogether && s.tries > 0;
    if ((s.phase === 'brake' || s.phase === 'recount') && (count || s.hint === '6.T46')) {
        for (let i = 0; i < s.dark + s.pale; i++) if (!s.touches.includes(i)) return 'brace' + i;
    }
    if (inspecting.includes(s.phase) && s.hint === '6.T22') return 'bolt2';
    if (board.includes(s.phase) && (joint || s.hint === '6.T13')) {
        return s.laid && s.peg ? 'peg' : 'stop';
    }
    if (precision.includes(s.phase) && (joint || ['6.T07','6.T33','6.T39'].includes(s.hint ?? ''))) {
        if (s.stub) return 'stub';
        if (s.oldPeg) return 'oldPeg';
        if (s.cloth && s.hint) return 'cloth';
        if (s.bend) return 'post';
        return s.hook < 0 ? 'bolt1' : 'bolt2';
    }
    return null;
}
const oldMark = (s: MillState) => s.oldPeg && s.peg > 0;
export const POST_CM = 42;
export function markedLength(s: MillState, value = s.reach): number {
    const end = Math.min(s.reach, Math.max(s.hook, value));
    return end - s.hook + s.sag + (s.bend && end > POST_CM ? 10 : 0);
}
const straight = (s: MillState) => !s.bend && !s.sag;
const started = (s: MillState) => !s.stub && s.hook >= 0 && atBolt(s.hook);
const pinned = (s: MillState) => !s.oldPeg && !s.cloth && s.reach >= s.target - 2
    && atBolt(s.peg + s.hook - s.target) && atBolt(s.peg - s.target);
const measured = (s: MillState) => started(s) && straight(s) && pinned(s);
const compared = (s: MillState) => s.laid && atStop(s.offset) && atStop(s.stringOffset);

function woodCause(s: MillState, short: boolean): string | null {
    if (!s.laid || !s.peg) return short ? 'unused' : null;
    if (s.oldPeg) return 'oldPeg';
    if (short) {
        if (s.stub) return 'stub';
        if (s.cloth || s.reach < s.target - 2 || s.peg + s.hook < s.target - 2) return 'reach';
        if (s.offset > 0) return 'offset';
    } else {
        if (s.bend && s.peg + s.hook > POST_CM + 10) return 'post';
        if (s.sag > 0) return 'slack';
        if (s.peg + s.hook > s.target + 2) return 'past';
    }
    return null;
}

function countCause(s: MillState): string | null {
    if (!s.touches.length) return null;
    if (new Set(s.touches).size < s.touches.length) return 'duplicate';
    // A wrong total alone gives no evidence of where the child began.
    if (s.touches.length === s.pale && s.touches.every(i => i >= s.dark)
        && s.rings.length === s.pale) return 'countOn';
    return null;
}

const specific: Record<string, string | number> = {
    reach: 52, stub: 53, offset: 54, unused: 55, slack: 59, past: 60,
    post: 61, oldPeg: 'peg', duplicate: 'once', countOn: 82,
};
const thinking: Record<string, number> = {
    reach: 15, stub: 16, offset: 17, unused: 18, slack: 24, past: 25, post: 26, oldPeg: 35,
};

function hintFor(s: MillState): string[] {
    if (brake.includes(s.phase)) return ['T41', 'T42', 'T43', 'T44', 'T45', 'T46'];
    if (inspecting.includes(s.phase)) {
        const think = thinking[s.cause ?? ''];
        const rackFault = s.cause === 'unused' || s.cause === 'offset';
        return [s.miss === 'short' ? 'T14' : 'T23', ...(think ? ['T' + think] : []),
            s.miss === 'short' ? 'T19' : 'T27', rackFault ? 'T21' : 'T20', 'T22'];
    }
    if (board.includes(s.phase)) return ['T08', 'T09', 'T10', 'T11', s.bar ? 'T38' : 'T12', 'T13'];
    if (!precision.includes(s.phase)) return [];
    if (s.sag) return ['T28', 'T29', 'T30', 'T31', 'T32', 'T33'];
    const path = s.bar
        ? ['T34', ...(oldMark(s) ? ['T35'] : ['T02']), 'T36', 'T04', 'T37', 'T06', 'T39']
        : ['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07'];
    return s.cloth ? ['T40', ...path] : path;
}

function ask(s: MillState): MillState {
    const choices = hintFor(s);
    if (!choices.length) return s;
    const index = Math.min(s.hintStep, choices.length - 1);
    const id = choices[index];
    const pattern = createHelpRules(s.help).requestedHint().observedPattern;
    const prompt = pattern && pattern === s.cause && s.hintStep === 0 ? specific[pattern] : null;
    const specificFirst = prompt && !s.helped.includes(say(prompt)[0]);
    const lines = say(specificFirst ? prompt : id);
    return { ...s, lines, hint: lines[0], helped: [...s.helped, ...lines], hintStep: specificFirst ? 0 : index + 1 };
}

function recordOutcome(s: MillState, jobId: string, attemptId: string, correct: boolean, cause: string | null) {
    const rules = createHelpRules(s.help);
    const decision = rules.recordFirstOutcome({
        jobId, attemptId, correct, ...(cause ? { slipKey: cause, observedEvidence: cause } : {}),
    });
    s.help = decision.snapshot;
    // A change to the controls during cargo travel would reveal a wrong
    // choice before it reaches the child's joint.
    s.pendingEasier = decision.offerEasierView;
    s.cause = cause;
    s.tries++;
}

function correction(s: MillState) {
    const rules = createHelpRules(s.help);
    rules.repair();
    s.help = rules.snapshot();
    s.hint = null;
    s.hintStep = 0;
    s.helped = [];
    s.cause = null;
    s.offerEasier = false;
}

// The same journal entry can be replayed across an interrupted save. A prior
// result restores its historical disposition. It never awards a second point.
async function predict(s: MillState, choice: number, save: SaveSink) {
    const attemptId = 'mill-1/prediction/' + s.predictions;
    const attempts = createAttemptRules(save === preview ? async () => {} : save);
    const first = await attempts.recordBefore({
        attemptId, holder: null, pendingMove: null, answer: choice, aid: null, earlierHelp: [],
        objects: [{ id: 'pair', place: 'board', state: { starts: s.starts, stone: s.stone, lengths: [90, 100] } }],
    });
    if (!first.saved) throw new Error('mill prediction has not been saved');
    const result = await attempts.credit({
        attemptId, kind: 'prediction', first: !s.predictions, correct: choice === 1, help: 'none', result: choice,
    });
    if (!result.saved) throw new Error('mill prediction result has not been saved');
    s.predictions++;
}

async function commitChoice(s: MillState, add: boolean, save: SaveSink) {
    const attempts = createAttemptRules(save === preview ? async () => {} : save);
    const jobId = 'mill-1/' + (add ? 'sum/' + s.sum : 'joint/' + s.job);
    const attemptId = jobId + '/' + s.tries;
    const practice = add ? s.sum === 6 : s.job === 9;
    const example = !add && !s.job;
    const length = s.rack[s.choice];
    const count = s.rings.length;
    const fits = add ? count === s.dark + s.pale : length === s.target;
    const evidence = {
        correctStart: started(s), tautPath: straight(s), peg: pinned(s),
        commonComparison: compared(s), matchingFirstChoice: length === s.target && atBolt(length - s.peg),
        luckyFit: fits && (!measured(s) || !compared(s)),
    };
    const before = await attempts.recordBefore({
        attemptId, holder: add ? 'brake' : 'board',
        pendingMove: add ? { sensor: s.sum, rings: s.rings } : { from: 'board', to: 'basket', piece: s.choice },
        answer: add ? count : length,
        aid: { easier: s.easier, shown: s.helped },
        earlierHelp: s.helped.map(id => ({ choiceId: id, taughtChoiceIds: [jobId], kind: 'requested' })),
        objects: add ? [
            { id: 'load', place: s.sum ? 'rail' : 'rotor', state: { dark: s.dark, pale: s.pale, touches: s.touches } },
            { id: 'rings', place: 'brake', state: s.rings },
        ] : [
            { id: 'rack', place: 'board', state: { rack: s.rack, choice: s.choice, offset: s.offset, target: s.target } },
            { id: 'line', place: 'board', state: { hook: s.hook, reach: s.reach, sag: s.sag, bend: s.bend,
                peg: s.peg, oldPeg: s.oldPeg, stub: s.stub, cloth: s.cloth, stringOffset: s.stringOffset, laid: s.laid } },
        ],
    });
    if (!before.saved) throw new Error('mill choice has not been saved');
    const correct = fits && (add || independentMeasurementCredit(evidence));
    const luckyFit = !add && evidence.luckyFit;
    const result = await attempts.credit({
        attemptId,
        kind: example || practice ? 'example' : s.tries ? 'correction' : add ? 'build' : 'selection',
        first: s.tries === 0, correct, help: s.helped.length ? 'requested' : 'none',
        result: add ? { dark: s.dark, pale: s.pale, count } : { fits, length, evidence },
        ...(!add ? { choiceCount: s.rack.length, matchedToMeasurement: correct, luckyFit } : {}),
    });
    if (!result.saved) throw new Error('mill result has not been saved');
    if (!s.tries && !example && !practice) {
        const independentFirstSuccess = result.record.point === 1;
        if (add) {
            const item = adding[s.sum];
            s.sums = [...s.sums, item
                ? { itemId: item.id, kind: item.kind, origin: 'fixed', independentFirstSuccess }
                : { itemId: 'extra-2+2', kind: '2+2', origin: 'hardest', independentFirstSuccess }];
            s.added = assessList(list('addition', s.sums));
        } else {
            const slot = s.job <= 5 ? { itemId: measuring[s.job - 1].id, origin: 'fixed' as const } : (() => {
                const { variant, origin } = fresh(s);
                return { itemId: variant.originalItemId!, variantId: variant.id, origin };
            })();
            s.wood = [...s.wood, { ...slot, kind: s.kind, independentFirstSuccess }];
            s.measured = assessList(list('mill', s.wood));
        }
    }
    const reason = fits ? null : add ? countCause(s) : woodCause(s, length < s.target);
    recordOutcome(s, jobId, attemptId, correct, reason);
    s.lucky = luckyFit;
}

function go(s: MillState, phase: Phase, ...ids: (string | number)[]): MillState {
    if (s.phase !== phase) {
        s.hint = null;
        s.hintStep = 0;
    }
    s.phase = phase;
    s.lines = say(...ids);
    return s;
}

function setString(s: MillState, old = false) {
    s.hook = -1;
    s.reach = s.sag = s.surplus = 0;
    s.bend = s.kind === 'post';
    s.cloth = s.kind === 'cloth';
    s.oldPeg = old && s.kind === 'oldPeg';
    s.peg = s.oldPeg ? s.peg || s.target + 5 : 0;
}

function resetBoard(s: MillState) {
    s.choice = -1;
    s.cargo = s.slip = s.laid = false;
    s.miss = null;
    s.offset = 0;
    s.stringOffset = -1;
}

function startJoint(s: MillState, job: number, ...ids: (number | string)[]) {
    const spareKind = job === 9 ? s.measured.unscoredHardestOffer?.kind : job > 5 ? fresh(s).variant.kind : null;
    Object.assign(s, joint(s.seed, job, spareKind as Obstacle | undefined));
    s.tries = 0;
    s.lucky = false;
    s.helped = [];
    s.cause = null;
    s.offerEasier = s.easier = false;
    s.level = job === 4 ? 3 : 2;
    s.previousMiss = null;
    setString(s, true);
    resetBoard(s);
    return go(s, 'hook', ...ids);
}

function closeWood(s: MillState) {
    s.level = 2;
    s.tries = 0;
    s.helped = [];
    s.help = createHelpRules().snapshot();
    s.cause = null;
    s.offerEasier = s.easier = false;
    return go(s, 'hatch');
}

function afterFit(s: MillState) {
    resetBoard(s);
    s.lucky = false;
    switch (s.job) {
        case 0: case 4: return go(s, 'crank');
        case 1: case 2: return startJoint(s, s.job + 1);
        case 3: return go(s, 'frame', 70, 71);
    }
    const fixed = s.job === 5 ? [73] : [];
    if (!s.measured.stopCountedWork) return startJoint(s, s.job + 1, ...fixed, 'spare');
    if (s.job !== 9 && s.measured.unscoredHardestOffer) return go(s, 'woodOffer', ...fixed, 'offer');
    closeWood(s);
    s.lines = say(...fixed);
    return s;
}

function missHints(s: MillState, add = false): (string | number)[] {
    if (!add && s.kind === 'cloth') return [];
    if (s.cause && s.help.matchingSlipCount >= 2 && specific[s.cause]) return [specific[s.cause]];
    return [];
}

function fit(s: MillState) {
    s.offerEasier = s.pendingEasier;
    s.pendingEasier = false;
    const length = s.rack[s.choice];
    if (length !== s.target) {
        const short = length < s.target;
        s.miss = short ? 'short' : 'long';
        const ids = s.bar ? [short ? 69 : 68] : s.previousMiss === s.miss ? [short ? 51 : 58]
            : short ? [48, 49, 50] : [56, 57, 50];
        s.previousMiss = s.miss;
        return go(s, 'inspect', ...ids, ...missHints(s));
    }
    if (s.job <= 5) {
        if (s.bar) s.bars++;
        else s.braces++;
    }
    if (s.lucky) {
        // A fortunate pick stays installed, but the child must still measure beside it.
        s.cargo = false;
        setString(s);
        return go(s, s.stub ? 'stub' : 'hook', 'T20');
    }
    return afterFit(s);
}

function load(s: MillState, i: number) {
    s.sum = i;
    [s.dark, s.pale] = loads[i];
    s.rings = [];
    s.touches = [];
    s.lit = s.passed = s.tries = 0;
    s.offerEasier = s.easier = false;
    s.helped = [];
    s.cause = null;
    return i ? go(s, 'brake', 'rail') : go(s, 'brake', 75, 76, 77, 78);
}

function nextLoad(s: MillState) {
    if (s.sum < 4) return load(s, s.sum + 1);
    if (!s.added.stopCountedWork) return load(s, 5);
    if (s.sum !== 6 && s.added.unscoredHardestOffer) return go(s, 'sumOffer', 'offer');
    return go(s, 'release');
}

async function beginMove(save: SaveSink, moveId: string, objectId: string, from: string, to: string, chime = false) {
    if (save === preview) return;
    const moves = createInterruptionRules(save);
    const result = await moves.begin({ moveId, resource: chime ? 'chime' : 'repair', objectId, from, to, amount: 1 });
    if (!result.saved) throw new Error('mill movement has not been saved');
}

async function finishMove(save: SaveSink, moveId: string) {
    if (save === preview) return;
    const moves = createInterruptionRules(save);
    // The visit restores an already applied transfer without adding a second unit.
    if (moves.snapshot().completed.some(move => move.moveId === moveId)) return;
    if (await moves.finish(moveId) !== 1) throw new Error('mill movement has not finished');
}

const timberMove = (s: MillState) => 'mill-1/wood/' + s.job + '/' + s.tries;
const workerMove = (s: MillState) => 'mill-1/worker/' + s.workers;
const worker = (s: MillState) => s.workers === 0 ? 'lift' : 'grabber';
const stroke = (n: number) => 'mill-1/chime/' + n;
const beginStroke = (save: SaveSink, n: number) => beginMove(save, stroke(n), 'brace-' + n, 'sails', 'clock', true);

async function next(s: MillState, save: SaveSink) {
    if (s.lines.length) {
        s.lines = s.lines.slice(1);
        if (s.phase === 'crawler' && !s.lines.length && s.replayTo) {
            const prior = s.replayTo;
            s.replayTo = null;
            return go(s, prior);
        }
        if (s.phase === 'clock' && s.lines.length === 0) await beginStroke(save, 1);
        if (s.phase === 'payoff') {
            if (s.lines[0] === '6.89') s.branch = true;
            if (s.lines[0] === '6.90') {
                const ids = Array.from({ length: 10 }, (_, i) => 'mill/' + (i + 1));
                const { snapshot } = await createSupplyRules(save === preview ? async () => {} : save).feed(ids, 'mill');
                if (!ids.every(id => snapshot.beads.some(bead => bead.id === id && bead.origin === 'mill'))) {
                    throw new Error('mill spool could not be delivered');
                }
                s.beads = ids.length;
            }
            if (!s.lines.length) return go(s, 'done');
        }
        return s;
    }
    switch (s.phase) {
        case 'rope': return go(s, 'tie', 'tie');
        case 'workers':
            await finishMove(save, workerMove(s));
            s.workers++;
            if (s.workers === 2) return go(s, 'ladder');
            await beginMove(save, workerMove(s), worker(s), 'apron', 'deck');
            return s;
        case 'climb':
            s.level++;
            if (s.level < 2) return go(s, 'ladder');
            if (s.job === 4) return go(s, 'frame');
            if (s.cargo) return go(s, s.bar ? 'insert' : 'raise');
            if (s.stub) return go(s, 'stub', 27);
            return go(s, 'hook', ...(!s.job ? [28] : []));
        case 'slide':
            s.level = 0;
            resetBoard(s);
            return go(s, 'rack', ...(!s.job ? [35] : []));
        case 'hoist':
            await finishMove(save, timberMove(s));
            return go(s, 'ladder');
        case 'lift':
            s.slip = false;
            return go(s, 'first', ...(!s.job ? [47] : []));
        case 'lower': {
            await finishMove(save, timberMove(s) + '/return');
            correction(s);
            resetBoard(s);
            setString(s, true);
            const guide = s.measured.finishTogether ? ['T22'] : [];
            return go(s, s.stub ? 'stub' : 'hook', ...guide);
        }
        case 'rotate':
            if (!s.job) return startJoint(s, 1, 65, 66, 67, '67a');
            return startJoint(s, 5, 72);
        case 'scan':
            s.passed++;
            s.lit = Math.min(s.rings.length, s.passed);
            if (s.passed < s.dark + s.pale && s.passed <= s.rings.length) return s;
            if (s.rings.length === s.dark + s.pale) {
                const fact = factKey({ addends: [s.dark, s.pale], total: s.lit });
                if (!s.facts.includes(fact)) s.facts = [...s.facts, fact];
                return go(s, 'result', ...(!s.sum ? [83] : []));
            }
            s.offerEasier = s.pendingEasier;
            s.pendingEasier = false;
            // The previous touches are already part of the recorded pull.
            // Start the recount with clean marks, leaving the lamp result.
            s.touches = [];
            return go(s, 'recount', s.passed > s.rings.length ? 79 : 80, 81, ...missHints(s, true));
        case 'clock':
            await finishMove(save, stroke(s.strokes + 1));
            s.strokes++;
            if (s.strokes === 7) return go(s, 'payoff', 87, 88, 89, '89a', 90);
            await beginStroke(save, s.strokes + 1);
            return s;
        default: return s;
    }
}

function compare(s: MillState) {
    s.laid = true;
    if (s.job) return go(s, 'send');
    const difference = s.rack[s.choice] + s.offset - (s.stringOffset + s.peg);
    if (!atBolt(difference)) {
        // The example gives feedback at the bench. A bad mark can make every
        // piece miss it, so the child may return to the slot or send this piece.
        return go(s, 'send', 39, difference > 0 ? 40 : 41, 42);
    }
    return go(s, 'send', 39, 43, ...(measured(s) && compared(s) ? [44, 45] : []), 46);
}

function inRange(n: number | undefined, count: number): n is number {
    return n !== undefined && Number.isInteger(n) && n >= 0 && n < count;
}

function stretch(s: MillState, value: number) {
    const first = s.phase === 'stretch';
    s.reach = Math.min(s.cloth ? s.target - 10 : 145, Math.max(s.hook, value));
    if (first) s.sag = !s.job && !s.tries && !s.lucky ? 5 : s.kind === 'slack' ? 10 : 0;
    if (first && !s.job && !s.tries && !s.lucky) {
        return go(s, 'pinch', ...(s.reach >= s.target - 2 ? [30] : []), 62, 63, 64);
    }
    return go(s, 'pinch');
}

function pinch(s: MillState, value?: number) {
    if (!s.job && s.sag && !s.tries && !s.lucky) return s;
    if (!oldMark(s)) {
        s.peg = markedLength(s, value);
        s.oldPeg = false;
    }
    if (s.peg <= 0) return s;
    if (s.lucky) {
        if (measured(s)) return afterFit(s);
        setString(s);
        return go(s, s.stub ? 'stub' : 'hook', 'T20');
    }
    return go(s, 'down', ...(!s.job ? [32, 33, 34] : []));
}

async function choose(s: MillState, action: MillAction, save: SaveSink) {
    const { type, value, index } = action;
    if (type === 'next') return next(s, save);
    if (s.lines.length || isTimed(s.phase) || s.phase === 'done') return s;
    if (type === 'help') return ask(s);
    if (type === 'easier' && s.offerEasier) {
        s.offerEasier = false;
        s.easier = value === 1;
        if (s.easier) s.helped = [...s.helped, 'easier'];
        return s;
    }
    if (type === 'pull') {
        if (s.braces < 3) return go(s, s.phase, 74);
        if (s.phase !== 'brake') return s;
        await commitChoice(s, true, save);
        return go(s, 'scan');
    }
    if (type === 'count' && ['brake', 'recount'].includes(s.phase) && inRange(value, s.dark + s.pale)) {
        s.touches = [...s.touches, value];
        return s;
    }
    if (type === 'ladder' && s.phase === 'take') return go(s, 'take', 26);
    if (type === 'replay' && s.level === 0 && !s.cargo) {
        if (!['guess', 'stone', 'align', 'crawler'].includes(s.phase)) s.replayTo = s.phase;
        s.stone = true;
        s.starts = [15.5, 0];
        s.guess = -1;
        return go(s, 'guess', 9, 10);
    }
    if (type === 'slip' && ['first', 'swing', 'second'].includes(s.phase)) {
        s.slip = true;
        return go(s, 'raise');
    }
    if (precision.includes(s.phase)) {
        if (type === 'liftCloth' && s.cloth) { s.cloth = false; return s; }
        if (type === 'clearPeg' && s.oldPeg) { s.oldPeg = false; s.peg = 0; return s; }
        if (type === 'straighten' && s.bend) { s.bend = false; return s; }
        if (type === 'tighten' && s.phase === 'pinch' && s.sag) {
            s.surplus = s.sag;
            s.sag = 0;
            return go(s, 'pinch', ...(!s.job && !s.lucky ? [31] : []));
        }
        if (type === 'hook' && value !== undefined && value >= 0 && value <= 15 && (!s.stub || value >= 5)) {
            s.hook = value;
            s.reach = value;
            s.surplus = 0;
            return go(s, 'stretch', ...(!s.job && !s.lucky ? [29] : []));
        }
        if (type === 'stretch' && value !== undefined && s.hook >= 0) return stretch(s, value);
        if (type === 'skipString' && s.job && !s.lucky) {
            s.peg = 0;
            return go(s, 'down');
        }
    }
    if (type === 'back' && (board.includes(s.phase) || s.phase === 'down')) {
        setString(s, true);
        resetBoard(s);
        return go(s, s.level ? s.stub ? 'stub' : 'hook' : 'ladder');
    }
    if (board.includes(s.phase)) {
        if (type === 'rack' && inRange(value, 6)) {
            s.choice = value;
            s.offset = 14;
            s.stringOffset = -1;
            s.laid = false;
            return go(s, 'block', ...(!s.job ? [36] : []));
        }
        if (s.choice < 0) return s;
        if (type === 'block' && value !== undefined) {
            s.offset = Math.max(0, Math.min(value, 35));
            if (s.phase !== 'block' || (!s.job && s.offset)) return s;
            return go(s, 'groove', ...(!s.job ? [37] : []));
        }
        if (type === 'groove' && value !== undefined && s.phase !== 'block' && s.peg > 0) {
            s.stringOffset = Math.max(0, Math.min(value, 35));
            if (!s.job && s.stringOffset) return s;
            return go(s, 'lay', ...(!s.job ? [38] : []));
        }
        if (type === 'send' && (s.job || s.phase === 'send')) {
            await commitChoice(s, false, save);
            s.cargo = true;
            return go(s, 'basket');
        }
    }
    if (type !== s.phase) return s;
    switch (type) {
        case 'guess':
            if (!inRange(value, 2)) return s;
            await predict(s, value, save);
            s.guess = value;
            return go(s, 'stone', value ? 12 : 11, 13, 14, 15);
        case 'stone':
            s.stone = false;
            s.starts = [16, 10];
            return go(s, 'align');
        case 'align':
            if (!inRange(index, 2) || value === undefined) return s;
            s.starts = s.starts.map((n, i) => i === index ? Math.min(35, Math.max(0, value)) : n);
            if (s.starts.some(Boolean)) return s;
            return go(s, 'crawler', 16, 17, 18, s.guess ? 20 : 19, 21, 22, ...(s.replayTo ? [] : ['rope']));
        case 'crawler': return go(s, 'rope');
        case 'tie':
            s.tied = true;
            return go(s, 'take', 23, 24, 25);
        case 'take':
            s.taken = true;
            await beginMove(save, workerMove(s), worker(s), 'apron', 'deck');
            return go(s, 'workers');
        case 'ladder': return go(s, 'climb');
        case 'stub':
            s.stub = false;
            return go(s, 'hook', ...(!s.lucky ? [28] : []));
        case 'pinch': return pinch(s, value);
        case 'down': return go(s, 'slide');
        case 'lay': return compare(s);
        case 'basket':
            await beginMove(save, timberMove(s), 'stock-' + s.choice, 'apron', 'deck');
            return go(s, 'hoist');
        case 'raise': return go(s, 'lift');
        case 'first': return go(s, 'swing');
        case 'swing': return go(s, 'second');
        case 'second': case 'insert': return fit(s);
        case 'inspect': return go(s, s.bar ? 'return' : 'unfasten');
        case 'unfasten': return go(s, 'return');
        case 'return':
            await beginMove(save, timberMove(s) + '/return', 'stock-' + s.choice, 'deck', 'apron');
            return go(s, 'lower');
        case 'crank': return go(s, 'rotate');
        case 'frame':
            if (s.job === 3) return startJoint(s, 4);
            s.level = 3;
            return go(s, s.cargo ? 'raise' : 'hook');
        case 'woodOffer':
            if (!inRange(value, 2)) return s;
            return value ? startJoint(s, 9, 'spare') : closeWood(s);
        case 'hatch': return load(s, 0);
        case 'brake':
            if (inRange(value, 10)) s.rings = s.rings.includes(value)
                ? s.rings.filter(n => n !== value) : [...s.rings, value];
            return s;
        case 'recount':
            correction(s);
            s.rings = [];
            s.touches = [];
            s.lit = s.passed = 0;
            return go(s, 'brake', ...(s.added.finishTogether ? ['T46'] : []));
        case 'result': return nextLoad(s);
        case 'sumOffer':
            if (!inRange(value, 2)) return s;
            return value ? load(s, 6) : go(s, 'release');
        case 'release':
            s.running = true;
            return go(s, 'clock', 84, 85, 86);
        default: return s;
    }
}

const preview: SaveSink = async () => {};

/** No browser dependencies. All causal hints and verdicts come from this same action path. */
export async function advanceMill(state: MillState, action: MillAction, save: SaveSink = preview): Promise<MillState> {
    if (action.value !== undefined && !Number.isFinite(action.value)) return state;
    const nextState = await choose({ ...state }, action, save);
    return (Object.keys(nextState) as (keyof MillState)[]).some(k => nextState[k] !== state[k]) ? nextState : state;
}
