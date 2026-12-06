// Reachability (RL 19, roost-every-path): all 368 ways to bring the seven home, each played through the real
// lesson by a child who counts on from Rafi's board, end at the bell, the check, the last two and the thanks.
// The turns they meet must be the ones the design's own simulation found (RL section 5 and appendix C).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allRoutes } from '../src/index.ts';
import type { GearlingId, Trip } from '../src/index.ts';
import { BARREL, GRASS, ROOF, checkEvents, playRoute } from './helpers.ts';

function tripsOf(route: Trip[]): GearlingId[][] {
  const grass = GRASS.slice();
  return route.map((t) => [...(t.roof ? ROOF : []), ...(t.barrel ? BARREL : []), ...grass.splice(0, t.grass)]);
}

test('all 368 routes finish, and the turns they give are the design simulation turns', { timeout: 600_000 }, () => {
  const kinds = new Map<string, number>();
  let noCovered = 0;
  let noAlone = 0;
  let coveredAlone = 0;
  let fivePlusThree = 0;
  const mains: Record<string, string> = {};
  const routes = allRoutes();
  for (const route of routes) {
    const d = playRoute(tripsOf(route));
    d.checks = false;
    const rec = d.L.record();
    assert.equal(d.phase(), 'done');
    assert.deepEqual(rec.stages, { S1: 'supported', S2: 'supported' });
    const turns = rec.facts.turns;
    for (const t of turns) {
      const key = `${t.start}+${t.waiting}${t.covered ? ' covered' : ''}`;
      kinds.set(key, (kinds.get(key) ?? 0) + 1);
      assert.equal(t.first, 'all-landed');
    }
    if (!turns.some((t) => t.covered)) noCovered++;
    if (!turns.some((t) => t.mode === 'alone')) noAlone++;
    if (turns.some((t) => t.mode === 'alone' && t.covered)) coveredAlone++;
    if (turns.some((t) => t.covered && t.start === 5 && t.waiting === 3)) fivePlusThree++;
    const whole = route.length === 3 && route.every((t) => (t.roof && !t.barrel && !t.grass) || (!t.roof && t.barrel && !t.grass) || (!t.roof && !t.barrel && t.grass === 4));
    if (whole) {
      const name = route.map((t) => (t.roof ? 'roof' : t.barrel ? 'barrel' : 'grass')).join(', ');
      const ex = rec.facts.rafi_example;
      mains[name] = [`rafi ${ex?.from}+${ex?.newcomers}`, ...turns.map((t) => `${t.start}+${t.waiting}${t.covered ? 'c' : ''} ${t.mode}`)].join(' | ');
    }
    if (route.length === 1) {
      const ex = rec.facts.rafi_example;
      assert.equal(`${ex?.from}+${ex?.newcomers}`, '3+2');
      assert.deepEqual(turns.map((t) => `${t.start}+${t.waiting}${t.covered ? 'c' : ''}`), ['5+5c']);
    }
    checkEvents(d.events);
  }
  assert.equal(routes.length, 368);
  // RL appendix C's output, line for line
  assert.deepEqual(Object.fromEntries([...kinds.entries()].sort()), {
    '4+1': 84,
    '4+2': 57,
    '4+3': 25,
    '4+4': 9,
    '4+5': 3,
    '4+6': 2,
    '5+1 covered': 143,
    '5+2 covered': 79,
    '5+3 covered': 32,
    '5+4 covered': 11,
    '5+5 covered': 7,
    '6+1 covered': 96,
    '6+2 covered': 61,
    '6+3 covered': 25,
    '6+4 covered': 18,
    '7+1 covered': 94,
    '7+2 covered': 57,
    '7+3 covered': 49,
    '8+1 covered': 84,
    '8+2 covered': 112,
    '9+1 covered': 180,
  });
  assert.equal(noCovered, 2, 'routes with no covered child turn before the check');
  assert.equal(noAlone, 6, 'routes with no turn alone');
  assert.equal(coveredAlone, 362, 'routes with a covered turn alone before the check');
  assert.equal(fivePlusThree, 32, "routes that meet the check's numbers earlier, by taps");
  // the six main orders (RL section 5's table)
  assert.deepEqual(mains, {
    'roof, barrel, grass': 'rafi 3+2 | 5+1c with-help | 6+4c alone',
    'roof, grass, barrel': 'rafi 3+2 | 5+4c with-help | 9+1c alone',
    'barrel, roof, grass': 'rafi 3+1 | 4+2 with-help | 6+4c alone',
    'barrel, grass, roof': 'rafi 3+1 | 4+4 with-help | 8+2c alone',
    'grass, roof, barrel': 'rafi 3+2 | 5+2c with-help | 7+2c alone | 9+1c alone',
    'grass, barrel, roof': 'rafi 3+2 | 5+2c with-help | 7+1c alone | 8+2c alone',
  });
});
