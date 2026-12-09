import { draw, visitById, visits } from './content.ts';
import type { BalanceDraw } from './content.ts';
import { evaluate } from './rules.ts';
import { credit, helpAt, ladder, slipHint } from './help.ts';
import {
  encounter,
  isApplied,
  newLedger,
  noteContext,
  noteSlip,
  record,
  secondSecureDue,
  score,
} from './progress.ts';
import type { CueSettings, Evidence, FirstRelease, Ledger } from './progress.ts';
import { copy, defaultSwitches, freeze } from './types.ts';
import type {
  Block,
  Help,
  Plan,
  Problem,
  Result,
  Round,
  Sitting,
  Skill,
  Slip,
  Strategy,
  Switches,
  Visit,
} from './types.ts';

interface Attempt {
  cuesOffBySkill?: CueSettings;
  pendingBalanceDraw?: BalanceDraw;
  unmarkedBlocks?: readonly Block[];
  stick: { start: number; collar: number } | null;
  plan: Plan | null;
  first: FirstRelease | null;
  level: Help;
  highest: Help;
  explored: boolean;
  complete: boolean;
  world: Result | null;
  trace: { touches: string[]; start: number | null; settings: number };
}
function newAttempt(): Attempt {
  return {
    stick: null,
    plan: null,
    first: null,
    level: 'world',
    highest: 'world',
    explored: false,
    complete: false,
    world: null,
    trace: { touches: [], start: null, settings: 0 },
  };
}
export interface JobSave {
  version: 1;
  visit: Visit;
  seed: string;
  switches: Switches;
  sitting: Sitting;
  ledger: Ledger;
  index: number;
  braces: number;
  millRunning: boolean;
  attempt: Attempt;
  sideTargets?: Ledger['sideMissions'];
}
export interface JobOptions {
  seed: string;
  sitting: Sitting;
  switches?: Partial<Switches>;
  ledger?: Ledger;
  // A scheduler may ask for a particular skill's due check. This only selects a visit.
  secureFor?: Skill;
}
// A helped draft pins its equation for a ledger-only return. Only a release enters draw history.
function drawForLedger(template: string, seed: string, ledger: Ledger, draft?: BalanceDraw) {
  const history = ledger.balanceDraws?.[template] ?? [];
  const choices = [...history];
  if (!history.some((pick) => pick.seed === seed)) {
    const assisted = draft ?? Object.values(ledger.open).find(
      ({ balanceDraft }) => balanceDraft?.template === template && balanceDraft.seed === seed,
    )?.balanceDraft;
    if (assisted) choices.push({ seed, index: assisted.index });
  }
  const { round } = draw(template, seed, choices, true);
  return { round, pending: choices[history.length] };
}

export function createJob(id: string | Visit, options: JobOptions) {
  const switches = { ...defaultSwitches, ...options.switches };
  const ledger = copy(options.ledger ?? newLedger());
  const requested = typeof id === 'string' ? visitById(id) : id;
  let visit = requested;
  let seed = options.seed;
  if (switches.mixedSecureCheck) {
    const targets = options.secureFor
      ? [options.secureFor]
      : requested.rounds.map(
          (slot) => draw(typeof slot === 'string' ? slot : slot.template, seed).round.skill,
        );
    const due = targets.filter((skill) => secondSecureDue(skill, ledger, options.sitting));
    const mixed = visits.find(
      (v) =>
        v.mixed &&
        v.rounds.some((slot) => {
          const r = draw(typeof slot === 'string' ? slot : slot.template, seed).round;
          return r.graded && due.includes(r.skill);
        }),
    );
    if (mixed) {
      visit = mixed;
      // A scheduled return may reuse the sitting seed. Prefer a fresh task in the mixed order.
      for (let n = 0; n < 64; n++) {
        const candidate = n === 0 ? seed : options.seed + '/return/' + n;
        const fresh = mixed.rounds.some((slot) => {
          const template = typeof slot === 'string' ? slot : slot.template;
          const r = drawForLedger(template, candidate, ledger).round;
          return (
            r.graded && due.includes(r.skill) && !ledger.finishedTasks.includes(r.task) && !ledger.open[r.task]
          );
        });
        if (fresh) {
          seed = candidate;
          break;
        }
      }
    }
  }
  return resumeJob({
    version: 1,
    visit,
    seed,
    switches,
    sitting: options.sitting,
    ledger,
    index: 0,
    braces: 0,
    millRunning: false,
    attempt: newAttempt(),
  });
}

function countableIds(p: Problem, blocks: readonly Block[]): readonly string[] {
  if (p.mode === 'squares') return p.squares;
  if (p.mode === 'blocks') return [...blocks].sort((a, b) => a.x - b.x).map((b) => b.id);
  return [];
}

function strategyOf(a: Attempt, plan: Plan, p: Problem): Strategy | undefined {
  const { touches, start, settings } = a.trace;
  if (p.mode !== 'blocks' && p.mode !== 'squares')
    return plan.move === 'dial' && settings === 1 ? 'set-at-once' : undefined;
  const ordered = countableIds(p, plan.move === 'blocks' ? plan.blocks : []);
  if (!ordered.length) return;
  const touched = new Set(touches);
  if (touches.length !== touched.size) return;
  if (start === null && ordered.length === touched.size && ordered.every((id) => touched.has(id)))
    return 'touched-every-block';
  if (
    start !== null &&
    start > 0 &&
    start < ordered.length &&
    touches.length === ordered.length - start &&
    ordered.slice(start).every((id) => touched.has(id))
  )
    return 'counted-on';
  if (!touches.length && start === null && settings === 1) return 'set-at-once';
  return undefined;
}

function slipSkill(slip: Slip, target: Skill): Skill {
  if (slip === 'counting-slip') return 'CN1';
  return slip === 'counted-the-start' ? 'AS1' : target;
}
function skillForMove(p: Problem): Skill {
  if (p.kind === 'balance')
    return p.mode === 'slate' || (p.left.length === 1 && p.right.length === 1) ? 'EQ1' : 'EQ2';
  if (p.mode === 'numeral-order' || p.mode === 'order' || p.mode === 'stick' || p.mode === 'fit')
    return 'ME1';
  return p.mode === 'gauge' ? 'AM1' : 'ME2';
}
function evidenceFor(round: Round, first: FirstRelease, byMove: boolean): { skill: Skill; right: boolean }[] {
  const right = first.result.correct;
  if (!byMove) return [{ skill: round.skill, right }];
  if (round.problem.mode === 'blocks' && (right || first.result.slips.includes('counting-slip')))
    return [{ skill: 'ME2', right: true }, { skill: 'CN1', right }];
  return [{ skill: skillForMove(round.problem), right }];
}

function checkClock(at: Sitting) {
  if (
    !Number.isSafeInteger(at.session) ||
    at.session < 0 ||
    !Number.isSafeInteger(at.realMs) ||
    at.realMs < 0
  ) {
    throw new RangeError('Invalid real clock or session');
  }
}
function ended(): never {
  throw new RangeError('Visit is over');
}

export function resumeJob(saved: JobSave) {
  if (saved.version !== 1) throw new RangeError('Unknown depth job save version');
  checkClock(saved.sitting);
  const s = copy(saved);
  const sideTargets = (s.sideTargets ??= s.ledger.sideMissions.filter((t) =>
    s.visit.sideFor?.includes(t.skill),
  ));

  function cueSettings(r: Round): CueSettings {
    const open = s.ledger.open[r.task];
    const off = (skill: Skill) => {
      // Older open tasks have one stored setting for the entire machine.
      const saved = open?.cuesOffBySkill?.[skill] ?? open?.cuesOff ?? s.attempt.cuesOffBySkill?.[skill];
      if (saved !== undefined) return saved;
      if (s.attempt.complete) {
        const row = s.ledger.skills[skill]?.rows.find((row) => row.task === r.task);
        if (row) return row.cuesOff;
      }
      return r.check || isApplied(s.ledger.skills[skill]?.stage);
    };
    const settings: CueSettings = { [r.skill]: off(r.skill) };
    if (s.switches.moveEvidence) {
      const skill = skillForMove(r.problem);
      settings[skill] = off(skill);
      if (r.problem.mode === 'blocks') settings.CN1 = off('CN1');
    }
    return settings;
  }
  function openRound(): Round | undefined {
    const slot = s.visit.rounds[s.index];
    if (!slot) return;
    const template = typeof slot === 'string' ? slot : slot.template;
    const { round: r, pending } = drawForLedger(template, s.seed, s.ledger, s.attempt.pendingBalanceDraw);
    if (pending) s.attempt.pendingBalanceDraw = pending;
    else delete s.attempt.pendingBalanceDraw;
    const round = typeof slot === 'string'
      ? r
      : freeze({ ...r, context: slot.context, heldOut: slot.heldOut, check: true });
    s.attempt.cuesOffBySkill = cueSettings(round);
    return round;
  }
  let current = openRound();
  function advance() {
    s.index++;
    s.attempt = newAttempt();
    current = openRound();
  }
  function active(): Round {
    if (s.attempt.complete) throw new RangeError('Advance after the world answers');
    return current ?? ended();
  }
  function laidBlocks(): readonly Block[] {
    const a = s.attempt;
    return a.plan?.move === 'blocks' ? a.plan.blocks : a.unmarkedBlocks ?? [];
  }
  function updateBlocks(blocks: readonly Block[]) {
    const a = s.attempt;
    if (a.plan?.move === 'blocks') a.plan = { ...a.plan, blocks };
    else a.unmarkedBlocks = blocks;
    a.trace.touches = [];
    a.trace.start = null;
  }
  function prepare(plan: Plan) {
    const r = active();
    if (r.problem.mode === 'stick' && plan.move !== 'stick')
      throw new RangeError('Set the stick or try a spare at the bolts');
    evaluate(r.problem, plan); // Refuse malformed inputs before changing state. Feedback stays sealed.
    if (plan.move === 'blocks') {
      if (JSON.stringify(laidBlocks()) !== JSON.stringify(plan.blocks)) {
        s.attempt.trace.touches = [];
        s.attempt.trace.start = null;
      }
      delete s.attempt.unmarkedBlocks;
      if (s.switches.recordStrategy) s.attempt.trace.settings++;
    }
    if (s.switches.recordStrategy && plan.move === 'dial') s.attempt.trace.settings++;
    if (plan.move === 'stick') s.attempt.stick = { start: plan.start, collar: plan.collar };
    s.attempt.plan = copy(plan);
  }

  function finish(r: Round) {
    const a = s.attempt;
    const first = a.first;
    if (r.brace) s.braces++;
    if (r.problem.mode === 'gauge' && s.braces === r.problem.found) s.millRunning = true;
    if (r.graded && !a.explored && first && !s.ledger.finishedTasks.includes(r.task)) {
      for (const observation of evidenceFor(r, first, s.switches.moveEvidence)) {
        const off = a.cuesOffBySkill![observation.skill]!;
        const highest = observation.right ? first.highest : a.highest;
        const corrected = score(observation.right, highest);
        const row: Evidence = {
          task: r.task,
          mission: s.visit.mission,
          context: r.context,
          skill: observation.skill,
          check: off,
          cuesOff: off,
          first: first.plan,
          firstResult: first.result,
          firstSkillCorrect: observation.right,
          highest,
          credit: corrected,
          heldOut: r.heldOut,
          plain:
            r.problem.mode === 'numeral-order' ||
            r.problem.mode === 'numeral' ||
            r.problem.mode === 'missing' ||
            r.problem.mode === 'slate',
          ...(first.strategy ? { strategy: first.strategy } : {}),
        };
        record(s.ledger, row, s.sitting, !s.switches.mixedSecureCheck || s.visit.mixed);
        noteContext(s.ledger, observation.skill, r.context);
      }
    }
    noteContext(s.ledger, r.skill, r.context);
    if (!s.ledger.finishedTasks.includes(r.task)) s.ledger.finishedTasks.push(r.task);
    delete s.ledger.open[r.task];
    a.complete = true;
    closeSideVisitIfLast();
  }
  function closeSideVisitIfLast() {
    if (s.index !== s.visit.rounds.length - 1) return;
    for (const target of sideTargets) {
      s.ledger.sideMissions = s.ledger.sideMissions.filter(
        (t) => t.skill !== target.skill || t.slip !== target.slip,
      );
      const slips = s.ledger.slipTasks[target.skill];
      if (slips) delete slips[target.slip];
    }
  }
  function rememberAttempt(r: Round) {
    const a = s.attempt;
    const saved = (s.ledger.open[r.task] ??= {
      first: a.first,
      highest: a.highest,
      explored: a.explored,
      cuesOff: a.cuesOffBySkill![r.skill]!,
      cuesOffBySkill: a.cuesOffBySkill!,
    });
    a.first = saved.first ?? a.first;
    a.explored ||= saved.explored;
    if (credit[saved.highest] < credit[a.highest]) a.highest = saved.highest;
    saved.highest = a.highest;
    saved.explored = a.explored;
    return saved;
  }
  function respond(r: Round, plan: Plan): Result {
    const a = s.attempt;
    const result = copy(evaluate(r.problem, plan));
    if (a.pendingBalanceDraw) {
      const draws = (s.ledger.balanceDraws ??= {});
      (draws[r.template] ??= []).push(a.pendingBalanceDraw);
      delete a.pendingBalanceDraw;
    }
    const saved = rememberAttempt(r);
    delete saved.balanceDraft;
    const firstPlan = !a.first && !a.explored;
    if (firstPlan) {
      const strategy = s.switches.recordStrategy ? strategyOf(a, plan, r.problem) : undefined;
      a.first = { plan: copy(plan), result, highest: a.highest, ...(strategy ? { strategy } : {}) };
      saved.first = a.first;
    }
    if (r.graded && a.first && !a.explored && !s.ledger.finishedTasks.includes(r.task)) {
      for (const observation of evidenceFor(r, a.first, s.switches.moveEvidence))
        encounter(s.ledger, observation.skill);
    }
    if (
      s.switches.repeatedSlipSideMission &&
      r.graded &&
      firstPlan &&
      !s.ledger.finishedTasks.includes(r.task)
    ) {
      for (const slip of result.slips) noteSlip(s.ledger, slipSkill(slip, r.skill), slip, r.task);
    }
    a.world = result;
    if (result.correct) finish(r);
    else {
      a.level = 'world'; // A new try starts without help. Highest help and the first plan survive.
      a.trace = newAttempt().trace;
    }
    return freeze(copy(result));
  }
  return {
    snapshot() {
      const r = current ?? null;
      return freeze({
        visit: s.visit.id,
        round: r,
        cuesOff: r ? s.attempt.cuesOffBySkill![r.skill]! : false,
        cuesOffBySkill: copy(s.attempt.cuesOffBySkill ?? {}),
        stick: copy(s.attempt.stick),
        blocks: copy(laidBlocks()),
        plan: copy(s.attempt.plan),
        world: copy(s.attempt.world?.world ?? null),
        help: s.attempt.level,
        finishedRound: s.attempt.complete,
        finished: !r,
        bracesFitted: s.braces,
        millRunning: s.millRunning,
      });
    },
    setPlan: prepare,
    placeStick(start: number) {
      const a = s.attempt;
      if (active().problem.mode !== 'stick' || !Number.isFinite(start))
        throw new RangeError('Cannot position this stick');
      const span = a.stick ? a.stick.collar - a.stick.start : 0;
      if (!Number.isFinite(start + span)) throw new RangeError('Invalid stick position');
      a.stick = { start, collar: start + span };
      if (a.plan?.move === 'stick') a.plan = { ...a.plan, ...a.stick };
    },
    slideCollar(collar: number) {
      active();
      const a = s.attempt;
      if (!a.stick || !Number.isFinite(collar) || collar < a.stick.start)
        throw new RangeError('Set the stick before sliding the collar');
      a.stick.collar = collar;
      if (a.plan?.move === 'stick') a.plan = { ...a.plan, collar };
    },
    pickSpare(piece: string) {
      const p = active().problem;
      if (p.mode === 'fit') prepare({ move: 'fit', piece });
      else if (p.mode === 'stick' && s.attempt.stick) prepare({ move: 'stick', ...s.attempt.stick, piece });
      else throw new RangeError('Measure the space before choosing the spare');
    },
    placeWeight(weight: number) {
      const prev = s.attempt.plan;
      prepare({ move: 'load', weights: [...(prev?.move === 'load' ? prev.weights : []), weight] });
    },
    liftWeight(index: number) {
      const prev = s.attempt.plan;
      if (
        prev?.move !== 'load' ||
        !Number.isSafeInteger(index) ||
        index < 0 ||
        index >= prev.weights.length
      ) {
        throw new RangeError('No weight at this position');
      }
      prepare({ move: 'load', weights: prev.weights.filter((_, i) => i !== index) });
    },
    liftBlock(id: string) {
      active();
      const blocks = laidBlocks();
      if (!blocks.some((b) => b.id === id)) throw new RangeError('Block has not been laid');
      updateBlocks(blocks.filter((b) => b.id !== id));
    },
    placeBlock(block: Block) {
      const p = active().problem;
      if (
        p.mode !== 'blocks' ||
        !p.units.some((b) => b.id === block.id) ||
        !Number.isFinite(block.x) ||
        !Number.isFinite(block.y)
      ) {
        throw new RangeError('Invalid block placement');
      }
      const blocks = [...laidBlocks()];
      const index = blocks.findIndex((b) => b.id === block.id);
      if (index < 0) blocks.push(copy(block));
      else blocks[index] = copy(block);
      updateBlocks(blocks);
    },
    setMarker(n: number) {
      if (active().problem.mode === 'blocks') {
        prepare({ move: 'blocks', blocks: laidBlocks(), dial: n });
      } else prepare({ move: 'dial', dial: n });
    },
    touchBlock(id: string) {
      const ids = countableIds(active().problem, laidBlocks());
      if (!ids.includes(id)) throw new RangeError('No such block or square to count');
      if (s.switches.recordStrategy) s.attempt.trace.touches.push(id);
    },
    countOnFrom(n: number) {
      const ids = countableIds(active().problem, laidBlocks());
      if (!Number.isInteger(n) || n < 1 || n >= ids.length)
        throw new RangeError('Invalid starting group');
      if (s.switches.recordStrategy) {
        s.attempt.trace.start = n;
        s.attempt.trace.touches = [];
      }
    },
    tassel() {
      const r = active();
      const a = s.attempt;
      a.level = ladder[Math.min(ladder.length - 1, ladder.indexOf(a.level) + 1)]!;
      if (credit[a.level] < credit[a.highest]) a.highest = a.level;
      if (r.graded && !s.ledger.finishedTasks.includes(r.task)) {
        const open = rememberAttempt(r);
        if (a.pendingBalanceDraw) open.balanceDraft = { template: r.template, ...a.pendingBalanceDraw };
      }
      const slip = a.world?.slips.find((s) => s !== 'unknown') ?? a.world?.slips[0];
      return {
        level: a.level,
        hint: a.level === 'strategy' && slip ? slipHint[slip] : helpAt(r.problem, a.level),
      };
    },
    release(at?: Sitting) {
      const r = active(),
        plan = s.attempt.plan;
      if (!plan) throw new RangeError('Set a plan before release');
      if (at) {
        checkClock(at);
        if (at.realMs < s.sitting.realMs || at.session < s.sitting.session)
          throw new RangeError('Clock precedes the sitting');
        s.sitting = { ...at };
      }
      return respond(r, plan);
    },
    // Taking one spare at a time directly to the bolts is a physical repair, available to every player.
    // Once a fit is exposed on this task it cannot subsequently be presented as an unseen first plan.
    tryPiece(id: string) {
      const r = active(),
        p = r.problem;
      if ((p.mode !== 'fit' && p.mode !== 'stick') || !p.pieces.some((b) => b.id === id))
        throw new RangeError('No such spare at these bolts');
      const plan: Plan = { move: 'fit', piece: id };
      const open = s.ledger.open[r.task];
      const first = open?.first ?? s.attempt.first;
      if (p.mode === 'stick' && first?.plan.move === 'stick') {
        // The spare can physically fit while the committed measurement is still unresolved.
        // The fit is now visible, including to a reopened copy of this task.
        s.attempt.explored = true;
        if (open) open.explored = true;
        s.attempt.plan = null;
        s.attempt.level = 'world';
        s.attempt.world = { ...evaluate(p, plan), correct: false };
        return freeze(copy(s.attempt.world));
      }
      if (!first) s.attempt.explored = true;
      s.attempt.plan = plan;
      return respond(r, plan);
    },
    leaveRack() {
      if (!active().optional) throw new RangeError('This round is required');
      // A skipped round disqualifies this visit from resolving its pending missions.
      // The ledger retains their triggers for a return visit.
      sideTargets.length = 0;
      advance();
    },
    next() {
      if (!s.attempt.complete) throw new RangeError('Finish the current round first');
      advance();
    },
    evidence(): Ledger {
      return freeze(copy(s.ledger));
    },
    sideMissions() {
      return freeze(
        s.ledger.sideMissions.flatMap((t) => {
          const visit = visits.find((v) => v.sideFor?.includes(t.skill));
          return visit ? [{ ...copy(t), visit: visit.id }] : [];
        }),
      );
    },
    save(): JobSave {
      return freeze(copy(s));
    },
  };
}
