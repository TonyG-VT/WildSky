// G10 and K26 on the mock build (kit/harness/DESIGN.md §9.3, §9.5, §11, §14): g10-response finds each of the
// mock's responses in the first frame drawn after the input and none in g10-baseline, and late-input fails; the
// falls return in time and slow-fall fails; g10-jump's coyote and buffered jumps jump (K26-jump-forgiveness,
// which 1.0.0 moves from G10 to the feel score: the lead's ruling M7).
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as C from './checks.mjs';
import { fixtures, mockRun, ok, onPorts, told } from './helpers.mjs';

let F;
before(async () => {
  F = await fixtures();
});

test('g10-response shows each press in the next frame drawn and g10-baseline shows none; late-input fails', async () => {
  const [resp, base, late] = await onPorts([
    (port) => mockRun('g10-response', { port }),
    (port) => mockRun('g10-baseline', { port }),
    (port) => mockRun('g10-response', { port, query: { 'm1-fault': 'late-input' }, label: 'late-input' }),
  ]);
  for (const r of [ok(resp), ok(base), ok(late)]) assert.ok(C.runEnded(r.run).pass, told(C.runEnded(r.run), r));
  const good = C.g10Response(resp.run, base.run, F.kit);
  assert.ok(good.pass, told(good, resp));
  assert.equal(good.info.found, good.info.presses);
  assert.equal(good.info.falsePos, 0);
  // each kind of press the sequence makes is there: moves, jumps and calls
  const kinds = new Set(resp.run.inputs.filter((i) => i.detail?.g10 && !i.detail.none).map((i) => i.detail.g10));
  assert.deepEqual([...kinds].sort(), ['call', 'jump', 'move']);
  const bad = C.g10Response(late.run, base.run, F.kit);
  assert.equal(bad.pass, false, told(bad, late));
  assert.equal(bad.info.found, 0, told(bad, late));
  for (const r of [resp, base, late]) r.remove();
});

test('g10-falls returns every fall within fall_ms with the roost unchanged, and slow-fall fails; g10-jump jumps on coyote and buffered presses (K26)', async () => {
  const [falls, slow, jump] = await onPorts([
    (port) => mockRun('g10-falls', { port }),
    (port) => mockRun('g10-falls', { port, query: { 'm1-fault': 'slow-fall' }, label: 'slow-fall' }),
    (port) => mockRun('g10-jump', { port }),
  ]);
  ok(falls);
  for (const c of [C.runEnded(falls.run), C.g10Falls(falls.run, F.kit), C.g14Frames(falls.run, F.kit, F.scene, F.g14), C.g14BelowGround(falls.run, F.kit, F.scene), C.g15(falls.run, F.kit, F.scene).feet]) assert.ok(c.pass, told(c, falls));
  assert.equal(falls.end.summary.falls.length, Math.min(F.kit.n.g10_falls, 4));
  ok(slow);
  const sf = C.g10Falls(slow.run, F.kit);
  assert.equal(sf.pass, false, told(sf, slow));
  assert.ok(sf.fails.some((f) => /took 2\.\d+ s|fall-return 2\.\d+ s/.test(f)), told(sf, slow));
  ok(jump);
  for (const c of [C.runEnded(jump.run), C.k26Jumps(jump.run, F.kit), C.g14Frames(jump.run, F.kit, F.scene, F.g14)]) assert.ok(c.pass, told(c, jump));
  const kinds = new Set(jump.end.summary.jumps.map((j) => j.kind));
  assert.deepEqual([...kinds].sort(), ['buffer', 'coyote']);
  for (const r of [falls, slow, jump]) r.remove();
});
