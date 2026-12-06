// Debug only: plays one scenario and prints where it ended (not part of the gate).
import { loadScenarios, play } from './run.ts';
const id = process.argv[2] ?? 'help-taker';
const sc = loadScenarios().find((s) => s.id === id);
const p = play({ ...sc, limitMs: 600000 }, sc.routes[0], 1);
const last = p.events.slice(-14).map((e) => `${e.at} ${e.type} ${JSON.stringify(e).slice(0, 140)}`);
console.log('finished', p.finished, 'made', p.made.slice(0, 20).join(','));
console.log(last.join('\n'));
