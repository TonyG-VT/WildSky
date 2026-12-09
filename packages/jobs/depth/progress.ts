import { hours } from './types.ts';
import type { Help, Plan, Result, Round, Sitting, Skill, Slip, Strategy } from './types.ts';
import { credit } from './help.ts';

import type { BalanceDraw } from './content.ts';

export type Stage = 'encountered' | 'supported' | 'applied' | 'independent' | 'secure' | 'transferred';
export interface Evidence {
  task: string;
  mission: string;
  context: string;
  skill: Skill;
  check: boolean;
  cuesOff: boolean;
  first: Plan;
  firstResult: Result;
  firstSkillCorrect: boolean;
  highest: Help;
  credit: number;
  heldOut: Round['heldOut'];
  plain: boolean;
  strategy?: Strategy;
}
type Milestone = Sitting;
interface SkillLog {
  stage: Stage;
  rows: Evidence[];
  misses: number;
  streak: { task: string; mission: string }[];
  independent: Milestone | null;
  firstSecure: Milestone | null;
  transfer: ('context' | 'numerals')[];
}
export interface FirstRelease {
  plan: Plan;
  result: Result;
  highest: Help;
  strategy?: Strategy;
}
export type CueSettings = Partial<Record<Skill, boolean>>;
export interface Ledger {
  balanceDraws?: Record<string, BalanceDraw[]>;
  open: Record<string, {
    first: FirstRelease | null;
    highest: Help;
    explored: boolean;
    cuesOff: boolean;
    cuesOffBySkill?: CueSettings;
    balanceDraft?: BalanceDraw & { template: string };
  }>;
  finishedTasks: string[];
  skills: Partial<Record<Skill, SkillLog>>;
  seen: Partial<Record<Skill, string[]>>;
  slipTasks: Partial<Record<Skill, Partial<Record<Slip, string[]>>>>;
  sideMissions: { skill: Skill; slip: Slip; tasks: string[] }[];
}
export function newLedger(): Ledger {
  return { open: {}, finishedTasks: [], skills: {}, seen: {}, slipTasks: {}, sideMissions: [] };
}
export function isApplied(stage: Stage | undefined): boolean {
  return !!stage && stage !== 'encountered' && stage !== 'supported';
}

export function score(firstRight: boolean, highest: Help, form: 'plan' | 'three-picture' = 'plan'): number {
  if (!firstRight && form === 'three-picture') return 0;
  return Math.min(credit[highest], firstRight ? 10 : credit['self-corrected']);
}

function startSkill(): SkillLog {
  return {
    stage: 'encountered',
    rows: [],
    misses: 0,
    streak: [],
    independent: null,
    firstSecure: null,
    transfer: [],
  };
}

export function encounter(ledger: Ledger, skill: Skill): SkillLog {
  return (ledger.skills[skill] ??= startSkill());
}

// Replayable per-skill transition. A visit label never supplies a session or advances the real clock.
export function record(ledger: Ledger, row: Evidence, at: Sitting, allowSecondSecure = true): void {
  const log = encounter(ledger, row.skill);
  if (log.rows.some((r) => r.task === row.task)) return;
  const previous = log.stage;
  log.rows.push(row);
  const freshContext = !(ledger.seen[row.skill] ?? []).includes(row.context);
  if (previous === 'encountered' && log.rows.length >= 2) log.stage = 'supported';
  if (previous === 'supported') {
    const last = log.rows.slice(-4);
    if (
      last.length === 4 &&
      last.reduce((n, r) => n + r.credit, 0) >= 20 &&
      last.filter((r) => r.credit >= 6).length >= 2
    ) {
      log.stage = 'applied';
    }
  }
  if (previous === 'secure' && row.credit === 10 && row.heldOut) {
    const eligible = row.heldOut === 'context' ? freshContext : row.plain;
    if (eligible && !log.transfer.includes(row.heldOut)) log.transfer.push(row.heldOut);
    if (log.transfer.length === 2) log.stage = 'transferred';
  }
  if (!row.check || !row.cuesOff || !isApplied(previous)) return;
  const alone = row.credit === 10;
  if (previous === 'applied') {
    log.streak = alone ? [...log.streak, { task: row.task, mission: row.mission }].slice(-3) : [];
    if (log.streak.length === 3 && new Set(log.streak.map((r) => r.mission)).size >= 2) {
      log.stage = 'independent';
      log.independent = { ...at };
    }
    return;
  }
  if (previous === 'transferred') return;
  log.misses = alone ? 0 : log.misses + 1;
  if (log.misses >= 2) {
    log.stage = 'applied';
    log.streak = [];
    log.independent = log.firstSecure = null;
    log.misses = 0;
    log.transfer = [];
  } else if (alone && previous === 'independent' && log.independent) {
    if (
      !log.firstSecure &&
      at.session > log.independent.session &&
      at.realMs >= log.independent.realMs + hours(20)
    ) {
      log.firstSecure = { ...at };
    } else if (allowSecondSecure && secondSecureDue(row.skill, ledger, at)) {
      log.stage = 'secure';
    }
  }
}
export function noteContext(ledger: Ledger, skill: Skill, context: string): void {
  const seen = (ledger.seen[skill] ??= []);
  if (!seen.includes(context)) seen.push(context);
}

export function noteSlip(ledger: Ledger, skill: Skill, slip: Slip, task: string): void {
  if (slip === 'unknown' || ledger.sideMissions.some((t) => t.skill === skill && t.slip === slip)) return;
  const bySlip = (ledger.slipTasks[skill] ??= {});
  const tasks = (bySlip[slip] ??= []);
  if (tasks.includes(task)) return;
  tasks.push(task);
  if (tasks.length === 2) ledger.sideMissions.push({ skill, slip, tasks: [...tasks] });
}

// The scheduler and the release use the same sitting and elapsed-time requirements.
export function secondSecureDue(skill: Skill, ledger: Ledger, at: Sitting): boolean {
  const log = ledger.skills[skill];
  return (
    log?.stage === 'independent' &&
    !!log.firstSecure &&
    at.session > log.firstSecure.session &&
    at.realMs >= log.firstSecure.realMs + hours(6 * 24)
  );
}
