// Replays one property-test run and shows where it ended (debug only, not part of the gate):
//   node --disable-warning=ExperimentalWarning test/debug-run.mjs RUN [SEED] [jolt]
import { createRng } from '../src/index.ts';
import { autopilotStep } from './helpers.ts';
import { joltSave, randomPlay } from './random-play.ts';

const run = Number(process.argv[2] ?? 0);
const SEED = process.argv[3] ?? '20261206';
const start = process.argv[4] === 'jolt' ? 'jolt' : undefined;
const root = createRng(start === undefined ? SEED : `${SEED}/${start}`);
const rng = root.fork(`run-${run}`);
const steps = 50 + rng.int(400);
const { d, log } = randomPlay(rng, steps, start === undefined ? undefined : joltSave(), false);
console.log('moves:', log.slice(-25).join(' | '));
for (const q of ['jump', 'climb', 'push', 'carry']) d.L.setQuiet(q, false);
const t0 = d.t;
while (autopilotStep(d) && d.t - t0 < 600000);
const s = d.snap();
console.log('phase', s.phase, 'away', s.away, 'line', s.line, 'apart', s.apart, 'fence', s.fence, 'bar', JSON.stringify(s.bar), 'cover', JSON.stringify(s.cover));
console.log('perched', s.perches.filter((p) => p.gearling).length, 'gearlings', s.gearlings.map((g) => `${g.id}:${g.where}`).join(' '));
console.log('help', JSON.stringify(s.help), 'speech', JSON.stringify(s.speech), 'beat?', s.next_at);
console.log('last events:\n' + d.events.slice(-25).map((e) => `${e.at} ${e.type} ${JSON.stringify(e).slice(0, 140)}`).join('\n'));
