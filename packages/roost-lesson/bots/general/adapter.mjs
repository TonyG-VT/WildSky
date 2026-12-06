// An adapter for the game-mechanics skill's general bot runner (scripts/bot-scenarios.mjs), so the studio's own
// runner plays the real roost lesson. The asks are the lesson's told counts (the dawn, the check, the last two),
// answered on the bell bar; everything between them (counting up, finding, the count of ten) is played by a child
// who knows the way. The bots act through the lesson's own input layer: answer() taps a bell twice and pulls the
// bar; the dodger's touchables() and touch() are the lesson's.
import { toldCodes } from '../../src/index.ts';
import { Driver, autopilotStep, BARREL, GRASS, ROOF } from '../../test/helpers.ts';

let jolt = null;
function joltSave() {
  if (jolt) return jolt;
  const d = new Driver({ seed: 'general-setup' });
  d.checks = false;
  d.dawn();
  for (const trip of [ROOF, BARREL, GRASS]) {
    d.until(() => d.phase() === 'finding');
    d.bring(trip);
    while (d.waitTurn()) d.playTurn('board');
  }
  d.ten();
  d.until(() => d.phase() === 'jolt');
  jolt = d.saves.find((s) => s.reason === 'jolt').data;
  return jolt;
}

const TOLD = { 'dawn-tell': 'dawn', check: 'check', 'last-two': 'last-two' };

export async function startSitting({ scenario, seed }) {
  const setup = scenario.setup ?? {};
  const d = setup.start === 'check' ? new Driver({ save: joltSave(), t: 0, seed: `g${seed ?? 1}` }) : new Driver({ seed: `g${seed ?? 1}` });
  d.checks = false;
  const tries = { dawn: 0, check: 0, 'last-two': 0 };
  const askNow = () => {
    const s = d.snap();
    const which = TOLD[s.phase];
    if (!which || !s.bar.open || d.busy()) return null;
    const home = s.perches.filter((p) => p.gearling).length;
    return { id: which, tries: tries[which], home: which === 'dawn' ? 3 : home, waiting: which === 'dawn' ? 0 : s.line.length, fence: s.fence.length };
  };
  return {
    now: () => d.t,
    advance(ms) {
      // between asks, the child who knows the way plays on; while an ask is open, time passes
      if (askNow() || d.phase() === 'done') d.step(ms);
      else autopilotStep(d);
    },
    state() {
      const ended = d.phase() === 'done' || (setup.stopAfter === 'check' && d.L.record().attempts.some((a) => a.id === 'roost.check' && a.outcome === 'done'));
      return { ended, ask: askNow() };
    },
    answer(n) {
      const ask = askNow();
      if (!ask) return { accepted: false, reason: 'nothing is being asked' };
      if (!Number.isInteger(n) || n < 1 || n > 10) return { accepted: false, reason: `the bar has no bell ${n}` };
      tries[ask.id] += 1;
      const s = d.snap();
      if (s.bar.set !== n) {
        d.L.touch(`bell.${n}`);
        d.L.touch(`bell.${n}`);
      }
      const pulled = d.L.touch('bar');
      return pulled.ok ? { accepted: true } : { accepted: false, reason: pulled.refused };
    },
    touchables: () => d.L.touchables().map((t) => t.id),
    touch: (id) => d.L.touch(id).ok,
    events: () => d.events.map((e) => ({ ...e, data: undefined })),
  };
}

export function right(ask) {
  return ask.home + ask.waiting;
}

/** The number a named mistake tells on this ask, from the lesson's own told rules (src/rules.ts toldCodes). */
export function mistake(ask, id) {
  for (let n = 1; n <= 10; n++) if (toldCodes(ask.id === 'dawn' ? 'dawn' : 'told', ask.home, ask.waiting, ask.fence, n).includes(id)) return n;
  return undefined;
}

export const range = () => [1, 10];
/** The real work of a told count is pulling the bar with a number set: the dodger never does it. */
export const realWork = () => ['bar'];

export const predicates = {
  'check-settled': (play) => play.events.some((e) => e.type === 'attempt' && e.id === 'roost.check' && e.state === 'end'),
  'check-right-first': (play) => {
    const first = play.events.find((e) => e.type === 'bar' && e.pulled === true && play.events.some((x) => x.type === 'phase' && x.phase === 'check' && x.at <= e.at));
    return first?.set === 8;
  },
  'hollow-chime': (play) => play.events.some((e) => e.type === 'ring' && e.calls === null),
  'someone-left-waiting': (play) => play.events.some((e) => e.type === 'chirp' && e.why === 'left-waiting'),
};
