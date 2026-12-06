// The README's shell hookup (Codex's review, S2: it called clock.now(), shell.sound.on() and shell.save.read(),
// which the shell doesn't have, and the shell's clock gives fractions of a millisecond). The example is a real file,
// examples/hookup.ts, type-checked with the package; the README shows the same lines; this test runs it on the real
// game clock (rh-game-clock, the shell's) stepping ordinary 60 Hz frames.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hookUpRoost } from '../examples/hookup.ts';
import type { ShellLike } from '../examples/hookup.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = join(HERE, '..');

/** The game's own copy of the clock (library/rh-game-clock, after the shell lane's merge), else the studio library's. */
async function realClock(): Promise<{ GameClock: new () => { readonly now: number; step(ms: number): void } }> {
  const inRepo = join(PKG, '..', '..', 'library', 'rh-game-clock', 'index.ts');
  const inLibrary = join(homedir(), 'Code', 'nerdy-games', 'library', 'entries', 'rh-game-clock', 'files', 'index.ts');
  const file = existsSync(inRepo) ? inRepo : inLibrary;
  assert.ok(existsSync(file), `the game clock (rh-game-clock) is needed for this check: neither ${inRepo} nor ${inLibrary}`);
  return (await import(pathToFileURL(file).href)) as { GameClock: new () => { readonly now: number; step(ms: number): void } };
}

test("the README's hookup uses the shell's real calls, the same lines as examples/hookup.ts", () => {
  const readme = readFileSync(join(PKG, 'README.md'), 'utf8');
  const block = /```ts\n([\s\S]*?)```/.exec(readme)?.[1] ?? '';
  assert.ok(block.length > 0, 'the README has a ts block');
  for (const wrong of ['clock.now()', 'sound.on()', 'save.read()']) assert.ok(!block.includes(wrong), `the README still calls ${wrong}`);
  for (const right of ['Math.floor(shell.clock.now)', '!shell.sound.off()', "shell.save.section('roost')", "shell.save.setSection('roost'"]) {
    assert.ok(block.includes(right), `the README does not show ${right}`);
  }
  const example = readFileSync(join(PKG, 'examples', 'hookup.ts'), 'utf8');
  const code = (s: string): string[] =>
    s
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('//') && !l.startsWith('import') && !l.startsWith('export') && !l.startsWith('}') && !l.startsWith('*') && !l.startsWith('/**'));
  for (const line of code(block)) assert.ok(example.includes(line), `the README line is not in examples/hookup.ts: ${line}`);
});

test("the hookup on the shell's real game clock: fractional 60 Hz frames, the sound switch, saves written to sections.roost", async () => {
  const { GameClock } = await realClock();
  const clock = new GameClock();
  clock.step(1000 / 60);
  assert.ok(!Number.isInteger(clock.now), 'the real clock gives fractions of a millisecond');
  const written: unknown[] = [];
  const sections: Record<string, unknown> = {};
  let sound = true;
  const shell: ShellLike = {
    clock,
    sound: { off: () => !sound },
    save: {
      section: (owner) => sections[owner],
      setSection: async (owner, value) => {
        sections[owner] = value;
        written.push(value);
      },
    },
  };
  const played: string[] = [];
  const hook = hookUpRoost(shell, { play: (e) => played.push(e.type) });
  assert.ok(hook.lesson, 'a first play opens');
  const frames = (h: ReturnType<typeof hookUpRoost>, ms: number): void => {
    for (let t = 0; t < ms; t += 1000 / 60) {
      clock.step(1000 / 60);
      const a = h.frame();
      assert.ok(a.ok, `a frame was refused at ${clock.now}: ${a.ok ? '' : a.refused}`);
    }
  };
  const L = hook.lesson;
  frames(hook, 500);
  assert.ok(L.reachRoost().ok);
  for (const g of ['gearling.01', 'gearling.02', 'gearling.03']) {
    frames(hook, 3000);
    assert.ok(L.touch(g).ok, `tap ${g}`);
  }
  frames(hook, 15_000);
  assert.ok(L.touch('bell.3').ok && L.touch('bell.3').ok && L.touch('bar').ok, 'told 3 on the bell bar');
  frames(hook, 30_000);
  assert.equal(L.snapshot().phase, 'finding');
  assert.ok(written.length >= 2, 'the save events went to sections.roost');
  assert.deepEqual(sections['roost'], L.save(), 'what the shell holds is the lesson save()');
  assert.ok(played.includes('say') && played.includes('board'));
  // the menu's sound switch reaches the lesson on the next frame
  sound = false;
  frames(hook, 100);
  assert.equal(L.snapshot().sound, false);
  // and a reopened game picks up from what the shell holds
  const again = hookUpRoost(shell, { play: () => {} });
  assert.ok(again.lesson);
  frames(again, 30_000);
  assert.equal(again.lesson.snapshot().board.number, 3);
  assert.equal(again.lesson.snapshot().phase, 'finding');
  // a save it can't read is left as it is: no lesson opens over it, and nothing is written
  sections['roost'] = { ...(sections['roost'] as object), perches: 'damaged' };
  const n = written.length;
  const refused = hookUpRoost(shell, { play: () => {} });
  assert.equal(refused.lesson, null);
  assert.ok(refused.unreadable instanceof Error);
  assert.equal(written.length, n);
});
