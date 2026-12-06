// Replays one property-test run and shows where it stalls (debug only, not part of the gate).
import { createRng } from '../src/index.ts';
import { Driver, autopilotStep } from './helpers.ts';
const run = Number(process.argv[2] ?? 6);
const SEED = process.argv[3] ?? '20261206';
const root = createRng(SEED);
const rng = root.fork(`run-${run}`);
const steps = 50 + rng.int(400);
let d = new Driver({ sound: rng.int(5) !== 0, seed: `p${rng.u32()}` });
d.checks = false;
const quiet = ['jump', 'climb', 'push', 'carry'];
for (let i = 0; i < steps; i++) {
  const r = rng.int(100);
  const s = d.snap();
  if (s.phase === 'done') break;
  if (r < 40) { const list = d.L.touchables(); const pick = list[rng.int(list.length)]; if (pick) d.L.touch(pick.id); }
  else if (r < 47) d.L.touch('tassel');
  else if (r < 55) { const lost = s.gearlings.filter((g) => g.where === 'lost'); const g = lost[rng.int(Math.max(1, lost.length))]; if (g) d.L.follow(g.id); }
  else if (r < 60) d.L.arrive();
  else if (r < 62) d.L.reachRoost();
  else if (r < 65) { if (s.away) d.L.walkBack(); else d.L.walkAway(); }
  else if (r < 69) { const q = quiet[rng.int(quiet.length)]; const on = rng.int(2) === 0; d.L.setQuiet(q, on); }
  else if (r < 70) { const on = rng.int(2) === 0; d.L.setSound(on); }
  else if (r < 71) d.L.progress();
  else if (r < 73 && d.saves.length > 0) { const sv = d.saves[d.saves.length - 1]; console.log('reopen from', sv.reason, 'at step', i); d = new Driver({ t: d.t + rng.int(5000), save: sv.data, sound: rng.int(4) !== 0 }); d.checks = false; }
  else { const ms = [0, 50, 100, 400, 1500, 3000, 8000, 21000][rng.int(8)]; d.step(ms); }
}
for (const q of quiet) d.L.setQuiet(q, false);
const t0 = d.t;
let k = 0;
while (autopilotStep(d) && d.t - t0 < 600000) k++;
const s = d.snap();
console.log('phase', s.phase, 'away', s.away, 'line', s.line, 'apart', s.apart, 'beside', s.beside, 'following', s.following);
console.log('gearlings', s.gearlings.map((g) => `${g.id}:${g.where}`).join(' '));
console.log('help', JSON.stringify(s.help), 'speech', JSON.stringify(s.speech));
console.log('last events', d.events.slice(-12).map((e) => `${e.at} ${e.type} ${JSON.stringify(e).slice(0, 120)}`).join('\n'));
