import assert from 'node:assert/strict';
import { test } from 'node:test';
import { migrate, SaveError } from '../src/index.ts';
import { Driver, BARREL, ROOF, autopilotStep } from './helpers.ts';

function fourHome(): Driver {
  const d = new Driver();
  d.dawn();
  d.bring(BARREL);
  d.until(() => d.phase() === 'finding');
  d.bring(ROOF);
  d.until(() => d.phase() === 'turn');
  assert.equal(d.snap().board.number, 4);
  return d;
}

function atCheck(): Driver {
  const d = new Driver();
  for (let i = 0; i < 6000 && !(d.phase() === 'check' && d.snap().bar.open); i++) autopilotStep(d);
  assert.ok(d.phase() === 'check' && d.snap().bar.open);
  return d;
}

for (const eleventh of ['newcomer', 'home Gearling'] as const) {
  test(`a homecoming count ends at eleven on a ${eleventh}, even with rapid taps during a hop`, () => {
    const d = fourHome();
    const [first, second] = ROOF;
    const mark = d.events.length;
    d.tap('board');
    if (eleventh === 'home Gearling') d.tap(first!); // this hop to 5 is still in the air at eleven
    for (let n = eleventh === 'home Gearling' ? 6 : 5; n <= 10; n++) d.tap('gearling.01');
    d.tap(eleventh === 'home Gearling' ? 'gearling.01' : first!);
    for (const id of [second!, 'gearling.01', 'board']) {
      const answer = d.L.touch(id);
      assert.equal(answer.ok, false, `accepted ${id} after eleven: ${JSON.stringify(answer)}`);
      assert.equal(d.can(id), false);
    }
    d.until(() => !d.busy());
    const events = d.since(mark);
    assert.deepEqual(events.filter(e => e.type === 'number').map(e => e['n']), [4, 5, 6, 7, 8, 9, 10, 11]);
    assert.equal(events.filter(e => e.type === 'no-perch').length, eleventh === 'newcomer' ? 1 : 0);
    assert.equal(events.filter(e => e.type === 'replay').length, 1);
    assert.ok(events.filter(e => e.type === 'chime').every(e => Number(e['n']) <= 10));
    d.playTurn('board');
    assert.equal(d.snap().board.number, 6);
    assert.equal(d.L.record().facts.turns.at(-1)?.fixed, 'no-help');
  });
}

test('eleven on a perch can start over after an earlier count bounces back', () => {
  const d = fourHome();
  d.tap('board');
  d.tap('gearling.01');
  d.tap(ROOF[0]!);
  d.until(() => d.events.some(event => event.type === 'gap')); // first count ended, hop still returning
  assert.ok(d.busy());
  d.tap('board');
  for (let n = 5; n <= 11; n++) d.tap('gearling.01');
  d.until(() => !d.busy());
  assert.equal(d.can('board'), true);
  d.playTurn('board');
  assert.equal(d.snap().board.number, 6);
});

function oneAtATime(): Driver {
  const d = atCheck();
  d.tell(3); // one try before help is available at the check
  d.until(() => d.snap().bar.open && !d.snap().speech);
  for (let i = 0; i < 5 && d.snap().help.level < 5; i++) {
    d.tap('tassel');
    d.step(4000);
  }
  assert.equal(d.snap().help.level, 5);
  return d;
}

test('closing mid-ring replays the Gearling Tassel sent, the hollow ring, and the return to five', () => {
  const d = oneAtATime();
  const originalLine = d.snap().line;
  const target = d.snap().help.target;
  assert.equal(target, originalLine[0]);
  const mark = d.events.length;
  d.tell(7);
  d.until(() => d.since(mark).some(e => e.type === 'ring' && e['perch'] === 7));
  const reopened = new Driver({ save: JSON.parse(JSON.stringify(d.L.save())) });
  for (const [game, start] of [[d, mark], [reopened, 0]] as const) {
    game.until(() => game.can('bell.8') && !game.busy());
    const rings = game.since(start).filter(e => e.type === 'ring').map(e => [e['perch'], e['calls']]);
    assert.deepEqual(rings, [[6, target], [7, null]]);
    assert.equal(game.snap().board.number, 5);
    assert.deepEqual(game.snap().line, originalLine);
    assert.equal(game.L.record().facts.check?.tries, 2);
    assert.equal(game.L.save().told?.tries.at(-1)?.result, 'too-many');
    game.tell(8);
    game.until(() => game.phase() === 'last-two');
    assert.equal(game.snap().board.number, 8);
  }
});

for (const answer of [6, 7]) {
  test(`Tassel keeps showing one Gearling after reopening the assisted ${answer}`, () => {
    const d = oneAtATime();
    d.tell(answer);
    const reopened = new Driver({ save: d.L.save() });
    for (const game of [d, reopened]) game.until(() => game.can('bell.8') && !game.busy());
    const visibleHelp = (game: Driver) => {
      const { target, level, scaffold, lasting } = game.snap().help;
      return { target, level, scaffold, lasting };
    };
    assert.deepEqual(visibleHelp(reopened), visibleHelp(d));
    assert.equal(d.snap().help.target, d.snap().line[0], 'Tassel shows the Gearling the next pull will call');
    assert.deepEqual(reopened.L.record().facts.help, d.L.record().facts.help, 'restoring the cue adds no help use');
    assert.equal(reopened.events.filter(e => e.type === 'help').length, 0);
    for (const game of [d, reopened]) {
      // Try another answer before changing help, so the next pull uses Tassel's actual target.
      const mark = game.events.length;
      game.tell(7);
      game.until(() => game.can('bell.8') && !game.busy());
      assert.equal(game.snap().board.number, answer === 6 ? 7 : 5);
      assert.equal(game.since(mark).filter(e => e.type === 'ring' && e['calls'] !== null).length, 1);
      game.tap('tassel');
      assert.equal(game.snap().help.level, 6, 'the next request does it together');
      game.tell(8);
      game.until(() => game.phase() === 'last-two');
    }
    assert.deepEqual(reopened.L.record().facts.help, d.L.record().facts.help);
    assert.deepEqual(reopened.L.record().facts.check, d.L.record().facts.check);
  });
}

test('a saved one-at-a-time ring needs evidence that the child used that help', () => {
  const d = oneAtATime();
  d.tell(7);
  const checkpoint = d.L.save();
  checkpoint.told!.tries.at(-1)!.help = 0;
  assert.throws(() => migrate(checkpoint), SaveError);
});

test('reopening the last pair keeps the covered scaffold or the skipped scaffold the child actually saw', () => {
  for (const skipped of [false, true]) {
    const d = skipped ? oneAtATime() : atCheck();
    if (skipped) d.tap('tassel'); // finishing with level six makes the next problem start at five
    d.tell(8);
    d.until(() => d.phase() === 'last-two' && d.can('bell.9'));
    for (let i = 0; i < 5 && d.snap().help.level < 5; i++) {
      d.tap('tassel');
      d.step(4000);
    }
    const scaffold = d.snap().help.scaffold;
    assert.deepEqual(scaffold, skipped ? [] : ['key-outlines:through-cover', 'cover-5-glow', 'pairing-threads']);
    d.tell(9);
    const reopened = new Driver({ save: d.L.save() });
    reopened.until(() => reopened.can('bell.10') && !reopened.busy());
    assert.equal(reopened.snap().help.level, 5);
    assert.equal(reopened.snap().help.target, reopened.snap().line[0]);
    assert.deepEqual(reopened.snap().help.scaffold, scaffold);
  }
});

test('a saved one-at-a-time ring must name the first waiting Gearling and leave a full answer unrestricted', () => {
  const d = atCheck();
  const [first, second] = d.snap().line;
  const checkpointAtCheck = d.L.save();
  for (const [answer, impossibleTarget] of [[7, second], [8, first]] as const) {
    const copy = new Driver({ save: checkpointAtCheck });
    copy.tell(answer);
    const checkpoint = copy.L.save();
    assert.throws(() => migrate({ ...checkpoint, release: { ...checkpoint.release, sub: impossibleTarget } }), SaveError);
  }
});
