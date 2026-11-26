/**
 * A toy adapter for bot-scenarios.mjs: the self-test's game, and a template for a real adapter.
 * It stands for no game. A sitting asks `setup.tasks` codes (default 3) for a door; keys 0-9 are the
 * touchables; touch(key) presses one; answer(code) commits a code. Each code is drawn from a seed
 * named after what it is, never from the time. Its own clock holds the time; a hint comes 5,000 game
 * ms after an ask shows with no touch or answer. The variant (scenario setup.variant) picks the rules:
 *   fair    the door opens on the right committed code only
 *   leaky   the door also opens once every key has been pressed (the bug: the input holds the answer)
 *   sealed  a right code moves on but the door never opens (no one can win)
 *   hang    after the first answer nothing more happens (a sitting that never ends)
 * In a real game, startSitting() makes the game on its test clock and its stub stage, and the
 * functions below read its asks; see the skill's references/bot-scenarios.md.
 */
import { createRng } from '../rng.mjs';

const KEYS = Array.from({ length: 10 }, (_, i) => `key.${i}`);
const MISTAKES = { 'one-up': (code) => (code < 9 ? code + 1 : undefined), mirror: (code) => (9 - code !== code ? 9 - code : undefined) };

export const createStore = () => ({ events: [] });

export async function startSitting({ scenario, seed, day, store }) {
  const setup = scenario.setup ?? {};
  const variant = setup.variant ?? 'fair';
  const tasks = setup.tasks ?? 3;
  let now = 0;
  const timers = []; // { at, run }: the toy's own game clock, no wall-time timers
  const later = (ms, run) => { const t = { at: now + ms, run, live: true }; timers.push(t); return t; };
  const log = (e) => store.events.push({ day, ...e });
  let task = 0, tries = 0, pressed = new Set(), hint = null, ended = false, frozen = false;
  const codeOf = (i) => createRng(`${scenario.id}/${seed ?? 0}/day-${day}#task.${i}`).int(10);
  const ask = () => ({ id: `task.${task}`, tries, code: codeOf(task) });
  const showAsk = () => {
    pressed = new Set();
    log({ kind: 'ask', task });
    hint = later(5000, () => log({ kind: 'hint', task }));
  };
  const quiet = () => { if (hint) hint.live = false; hint = later(5000, () => log({ kind: 'hint', task })); };
  const done = (by) => {
    if (variant !== 'sealed') log({ kind: 'open', task, by });
    if (hint) hint.live = false;
    task++; tries = 0;
    if (task >= tasks) { ended = true; log({ kind: 'end' }); } else showAsk();
  };
  showAsk();
  return {
    now: () => now,
    advance(ms) {
      const until = now + ms;
      for (;;) {
        const due = timers.filter((t) => t.live && t.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        now = due.at; due.live = false; due.run();
      }
      now = until;
    },
    state: () => ({ ended, ask: ended || frozen ? null : ask() }),
    answer(value) {
      if (ended || frozen) return { accepted: false, reason: 'nothing is being asked' };
      const right = value === codeOf(task);
      log({ kind: 'answer', task, value, correct: right, tries });
      if (variant === 'hang') { frozen = true; return { accepted: true }; }
      if (right) done('code'); else { tries++; quiet(); }
      return { accepted: true };
    },
    touchables: () => (ended || frozen ? [] : [...KEYS]),
    touch(id) {
      if (!KEYS.includes(id) || ended || frozen) return false;
      pressed.add(id);
      quiet();
      if (variant === 'leaky' && pressed.size === KEYS.length) done('keys');
      return true;
    },
    events: () => store.events.slice(),
  };
}

export const right = (ask) => ask.code;
export const mistake = (ask, id) => MISTAKES[id]?.(ask.code);
export const range = () => [0, 9];
/** What the dodger must not touch: the one piece that is the real work. In this toy no key is. */
export const realWork = () => [];
/** Why the content can't offer what the scenario requires. Here: a named mistake must exist. */
export const unmet = (scenario) => {
  const m = scenario.requires?.mistake;
  return m !== undefined && !(m in MISTAKES) ? `no code can show the mistake ${m}` : null;
};
export const predicates = {
  /** The win: some door opened in this play. */
  opened: (play) => play.events.some((e) => e.kind === 'open'),
  /** Every sitting reached its end. */
  allEnded: (play) => play.events.filter((e) => e.kind === 'end').length === play.sittings,
};
