// The README's shell hookup (Codex's review, S2: it called clock.now(), shell.sound.on() and shell.save.read(),
// which the shell doesn't have, and the shell's clock gives fractions of a millisecond). The example is a real file,
// examples/hookup.ts, type-checked with the package; the README shows the same lines; this test runs it on the real
// game clock (rh-game-clock, the shell's) stepping ordinary 60 Hz frames.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hookUpRoost } from '../examples/hookup.ts';
import type { ShellLike } from '../examples/hookup.ts';
import { createRoostLesson, migrate } from '../src/index.ts';
import type { Json } from '../src/index.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = join(HERE, '..');
const readme = readFileSync(join(PKG, 'README.md'), 'utf8');
const [entryPoint, eventHandler] = Array.from(readme.matchAll(/```ts\n([\s\S]*?)```/g), (block) => block[1] ?? '');
const root = resolve(PKG, '..', '..');
const shellRoot = process.env.ROOST_SHELL_ROOT
  ? resolve(process.env.ROOST_SHELL_ROOT)
  : [root, join(root, '..', 'aetherwild-game-shell')].find((dir) => existsSync(join(dir, 'src/game/shell.ts')));

/** The game's own copy of the clock (library/rh-game-clock, after the shell lane's merge), else the studio library's. */
async function realClock(): Promise<{ GameClock: new () => { readonly now: number; step(ms: number): void } }> {
  const inRepo = join(PKG, '..', '..', 'library', 'rh-game-clock', 'index.ts');
  const inLibrary = join(homedir(), 'Code', 'nerdy-games', 'library', 'entries', 'rh-game-clock', 'files', 'index.ts');
  const file = existsSync(inRepo) ? inRepo : inLibrary;
  assert.ok(existsSync(file), `the game clock (rh-game-clock) is needed for this check: neither ${inRepo} nor ${inLibrary}`);
  return (await import(pathToFileURL(file).href)) as { GameClock: new () => { readonly now: number; step(ms: number): void } };
}

test("the README's TypeScript hookup compiles with the shell's JSON save interface", (t) => {
  // On a standalone lesson checkout, the example supplies the same JSON save signature.
  const shellType = shellRoot
    ? `import(${JSON.stringify(join(shellRoot, 'src/game/shell.ts'))}).Shell`
    : "import('../../examples/hookup.ts').ShellLike";
  assert.ok(entryPoint && eventHandler);
  const tmp = mkdtempSync(join(HERE, '.readme-types-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const example = join(tmp, 'example.ts');
  writeFileSync(example, [
    "import type { LessonEvent } from '../../src/index.ts';",
    "import { hookUpRoost, type StageLike } from '../../examples/hookup.ts';",
    `declare const shell: ${shellType};`,
    'declare const stage: StageLike;',
    entryPoint,
    eventHandler,
  ].join('\n'));
  const result = spawnSync(join(root, 'node_modules', '.bin', 'tsc'), [
    '--ignoreConfig', '--noEmit', '--strict', '--skipLibCheck', '--allowImportingTsExtensions',
    '--module', 'esnext', '--moduleResolution', 'bundler', '--target', 'es2022', example,
    ...(shellRoot ? [join(shellRoot, 'node_modules/vite/client.d.ts')] : []),
  ], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test('the joined shell discovers the lesson reader, keeps playable progress and archives only an unreadable roost', {
  skip: shellRoot ? false : 'the shell checkout is needed for this integration check',
}, async (t) => {
  const core = join(shellRoot!, 'src/core');
  // Lay out only the two source folders the production entry imports. Vite must resolve its real glob.
  const joined = mkdtempSync(join(HERE, '.joined-save-'));
  t.after(() => rmSync(joined, { recursive: true, force: true }));
  mkdirSync(join(joined, 'packages'));
  symlinkSync(join(shellRoot!, 'src'), join(joined, 'src'), 'dir');
  symlinkSync(PKG, join(joined, 'packages/roost-lesson'), 'dir');
  const { build } = await import(pathToFileURL(join(shellRoot!, 'node_modules/vite/dist/node/index.js')).href);
  const entry = join(joined, 'src/game/save.ts');
  const bundle = await build({
    root: joined, configFile: false, publicDir: false, logLevel: 'silent',
    resolve: { preserveSymlinks: true },
    build: { write: false, lib: { entry, formats: ['es'], fileName: 'save' } },
  });
  const chunk = bundle[0].output.find((item: { type: string }) => item.type === 'chunk');
  assert.ok(chunk);
  const { openPlayerSave } = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString('base64')}`);
  const { newSave, memoryStore } = await import(pathToFileURL(join(core, 'save.ts')).href);
  const lesson = createRoostLesson();
  lesson.reachRoost();
  lesson.follow('gearling.06');
  lesson.arrive();
  const current = lesson.save();
  assert.deepEqual(current.where['gearling.06'], 'beside');
  const damaged = { ...current, where: false };
  for (const raw of [current, damaged]) {
    const initial = { ...newSave('test-player'), name: 'Mira', look: 'look-b', sections: { roost: raw, dock: 4 } };
    const store = memoryStore(undefined, initial);
    const backups: unknown[] = [];
    const keeper = await openPlayerSave({
      ...store,
      read(inspect: (v: unknown) => { backups: readonly {key: string; value: unknown}[] } | undefined) {
        return store.read((v: unknown) => {
          const repair = inspect(v);
          if (repair) backups.push(...repair.backups.filter(b => b.key.startsWith('backup/roost/')).map(b => b.value));
          return repair;
        });
      },
    }, () => {});
    const opened = hookUpRoost({ clock: { now: 0 }, sound: { off: () => false }, save: keeper, grownUpFacts() {} }, { play() {} });
    assert.deepEqual([keeper.current().player, keeper.current().name, keeper.current().look, keeper.section('dock')], ['test-player', 'Mira', 'look-b', 4]);
    if (raw === current) {
      assert.deepEqual(opened.lesson.save(), current);
      assert.deepEqual(backups, []);
    } else {
      assert.deepEqual(backups, [damaged]);
      assert.equal(keeper.health().state, 'ok');
      assert.equal(keeper.current().recovered, true);
      assert.equal(opened.lesson.snapshot().phase, 'before');
      assert.ok(opened.lesson.reachRoost().ok);
    }
  }
});

test('the real shell keeper retries the failed roost backup and preserves the player on reopen', {
  skip: shellRoot ? false : 'the shell checkout is needed for this integration check',
}, async () => {
  const core = join(shellRoot!, 'src/core');
  const { openKeeper } = await import(pathToFileURL(join(core, 'keeper.ts')).href);
  const { newSave, memoryStore } = await import(pathToFileURL(join(core, 'save.ts')).href);
  const bad = { ...createRoostLesson().save(), perches: 'damaged' };
  const player = { ...newSave('test-player'), name: 'Mira', look: 'look-b' };
  const options = { sectionReaders: { roost: migrate } };
  const durable = memoryStore(undefined, player);
  let fail = false;
  const keeper = await openKeeper({
    ...durable,
    async write(data: unknown, expect: unknown) {
      if (fail) {
        fail = false;
        throw new Error('simulated disk failure');
      }
      return durable.write(data, expect);
    },
  }, options);
  // A bad section arriving *after* opening still reaches the adapter's recovery boundary.
  await keeper.setSection('roost', bad);
  const original = await durable.read();
  fail = true;
  const facts: Array<() => readonly string[]> = [];
  const shell = { clock: { now: 0 }, sound: { off: () => false }, save: keeper, grownUpFacts: (f: () => readonly string[]) => facts.push(f) };
  const recovered = hookUpRoost(shell, { play() {} });
  assert.equal(recovered.lesson.snapshot().phase, 'before');
  await keeper.settled();
  assert.equal(keeper.report().failed, 1);
  assert.deepEqual(await durable.read(), original);
  assert.ok(recovered.lesson.reachRoost().ok);
  assert.ok(recovered.lesson.follow('gearling.06').ok && recovered.lesson.arrive().ok);
  await keeper.settled();
  const saved = await durable.read();
  assert.deepEqual([saved.player, saved.name, saved.look], ['test-player', 'Mira', 'look-b']);
  assert.deepEqual(saved.sections['roost.unreadable'], bad);
  assert.deepEqual(saved.sections.roost, recovered.lesson.save());
  assert.deepEqual(Object.keys(saved.sections).sort(), ['roost', 'roost.unreadable']);
  const reopened = hookUpRoost({ ...shell, save: await openKeeper(durable, options) }, { play() {} });
  assert.equal(reopened.unreadable, null);
  assert.deepEqual(reopened.lesson.save(), recovered.lesson.save());
});

test("the README opens the playable hookup and shows its real save event handler", () => {
  assert.match(entryPoint ?? '', /hookUpRoost\(shell, stage\)/);
  assert.match(entryPoint ?? '', /roost\.frame\(\)/);
  assert.ok(eventHandler?.includes("shell.save.setSection('roost', e.data)"));
  const example = readFileSync(join(PKG, 'examples', 'hookup.ts'), 'utf8');
  const normalize = (code: string) => code.trim().split('\n').map((line) => line.trim()).join('\n');
  assert.ok(normalize(example).includes(normalize(eventHandler)), 'document the actual event handler');
});

test("the hookup on the shell's real game clock: fractional 60 Hz frames, the sound switch, saves written to sections.roost", async () => {
  const { GameClock } = await realClock();
  const clock = new GameClock();
  clock.step(1000 / 60);
  assert.ok(!Number.isInteger(clock.now), 'the real clock gives fractions of a millisecond');
  const written: Json[] = [];
  let sections: Readonly<Record<string, Json>> = {};
  const grownUp: Array<() => readonly string[]> = [];
  let sound = true;
  const shell: ShellLike = {
    clock,
    sound: { off: () => !sound },
    grownUpFacts: (facts) => grownUp.push(facts),
    save: {
      current: () => ({ player: 'test-player' }),
      section: (owner) => sections[owner],
      setSection: async (owner, value) => {
        sections = { ...sections, [owner]: value };
        written.push(value);
      },
      write: async (change) => { sections = change({ sections }).sections; },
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
  const damaged = { ...(sections['roost'] as object), perches: 'damaged' };
  sections = { ...sections, roost: damaged };
  const recovered = hookUpRoost(shell, { play: () => {} });
  assert.ok(recovered.unreadable instanceof Error);
  assert.equal(recovered.lesson.snapshot().phase, 'before');
  assert.ok(recovered.lesson.reachRoost().ok);
  assert.ok(grownUp.flatMap((facts) => facts()).some((line) => /read/i.test(line)), 'grown-up can see the recovery');
  assert.deepEqual(Object.entries(sections).find(([key]) => key !== 'roost')?.[1], damaged);
});
