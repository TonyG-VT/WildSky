// The report-and-gates unit's commands (kit/harness/DESIGN.md §12): m1 analyze, golden-job, report, letters,
// verdict and answer. bin/m1.mjs turns a UsageError into exit code 2. Exit codes: 0 done; 1 error; 2 wrong usage;
// 3 needs the lead (a rerun due, a slot still void, a gate or check needing the lead, or the key still closed).
//
// Flags beyond §12's, each with its default (every path is a flag, §2):
//   --kit-data FILE        kit data (default: the copy the runs carry, a real run's first)
//   --yaml FILE            kit/m1-roost.yaml           --scoring FILE   kit/m1-scoring.yaml
//   --assets DIR           kit/assets/ (for the scene)  --roost-core FILE  kit/roost-core/roost-core.mjs
//   --golden-dir DIR       kit/roost-core/golden/       --judging DIR     H/judging
//   --peers DIR…           the other builds' run folders, for G14's route-fault rule
//   --stand-in-scene FILE  tests only, with --allow-test: the mock build's world.json as the scene
//   --chromium-as-chrome   tests only, with --allow-test: runs in Playwright's Chromium (m1 run … --browser
//                          chromium) are judged as Chrome's
//   --webkit-as-safari     tests only, with --allow-test: the runs of m1 safari --stand-in webkit are judged as
//                          Safari's (WebKit's own check and golden runs stay WebKit's)
//   --prompt FILE          letters: the session's prompt where the spec has none yet (item rubrics)
//   --reason TEXT          verdict: the critic's reason, kept with the verdict
// A flag marked … takes several values: --runs A B C, or --runs A --runs B.

import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { UsageError, parseFlags, requireFlag } from '../lib/args.mjs';
import { defaults, harnessHome } from '../lib/paths.mjs';
import { analyzeRun } from './analyze.mjs';
import { goldenJobCommand } from './golden-job.mjs';
import { expandRunDirs, loadRun, loadRunMeta } from './inputs.mjs';
import { gapNumbers, loadKit, sceneFor } from './kit.mjs';
import { KINDS, makePack, openKey, readChecklist, readKey, recordAnswer, recordVerdict } from './letters.mjs';
import { loadRoostCore } from './golden-job.mjs';
import { runReport } from './report.mjs';
import { loadScoring, loadSpec } from './spec.mjs';

const say = (m) => process.stdout.write(`${m}\n`);
const LIST_FLAGS = new Set(['runs', 'peers', 'item', 'letter']);

/** --runs A B C --x → --runs A --runs B --runs C --x (Node's parseArgs takes a repeated flag for a list). */
export function spreadLists(argv) {
  const out = [];
  let list = null; // the list flag the bare values that follow belong to
  let waiting = false; // whether that flag still waits for its first value
  for (const a of argv) {
    if (a.startsWith('--')) {
      const name = a.slice(2).split('=')[0];
      list = LIST_FLAGS.has(name) ? name : null;
      waiting = list !== null && !a.includes('=');
      out.push(a);
      continue;
    }
    if (list && !waiting) out.push(`--${list}`);
    waiting = false;
    out.push(a);
  }
  return out;
}

const S = { type: 'string' };
const M = { type: 'string', multiple: true };
const B = { type: 'boolean' };

async function analyzeCtx(v) {
  const spec = loadSpec(v.yaml);
  const g = gapNumbers();
  const dirs = v.run ? [resolve(v.run)] : expandRunDirs([resolve(v.all)]);
  const metas = await Promise.all(dirs.map((d) => loadRunMeta(d)));
  const kitInfo = loadKit({ kitData: v['kit-data'] ?? null, runs: metas });
  if (!kitInfo.kit) throw new Error(kitInfo.problems.join('; '));
  if (v['stand-in-scene'] && !metas.every((m) => m.test)) throw new UsageError('--stand-in-scene is for test runs only');
  const { scene, why } = sceneFor(kitInfo.kit, { assetsDir: v.assets ?? null, standIn: v['stand-in-scene'] ?? null, numbers: g });
  const roostCore = await loadRoostCore(v['roost-core']);
  return { dirs, ctx: { kit: kitInfo.kit, g, scene, sceneWhy: why, spec, roostCore, goldenDir: v['golden-dir'], chosen: metas, team: null } };
}

export const commands = {
  analyze: {
    usage: 'analyze (--run DIR | --all DIR) [--kit-data FILE] [--yaml FILE] [--assets DIR] [--stand-in-scene FILE]',
    async run(argv) {
      const { values: v } = parseFlags(argv, { run: S, all: S, 'kit-data': S, yaml: S, assets: S, 'stand-in-scene': S, 'roost-core': S, 'golden-dir': S });
      if (!v.run === !v.all) throw new UsageError('give --run DIR or --all DIR');
      const { dirs, ctx } = await analyzeCtx(v);
      let bad = 0;
      for (const d of dirs) {
        const res = await analyzeRun(d, ctx, { write: true });
        const counts = { pass: 0, fail: 0, 'needs-lead': 0 };
        for (const c of Object.values(res.metrics.checks)) counts[c.result] = (counts[c.result] ?? 0) + 1;
        if (counts.fail) bad++;
        say(`${res.meta.id}: ${counts.pass} pass, ${counts.fail} fail, ${counts['needs-lead']} need the lead → ${join(d, 'metrics.json')}`);
      }
      return bad ? 1 : 0;
    },
  },
  'golden-job': {
    usage: 'golden-job --build NAME --runs DIR… --out FILE [--roost-core FILE] [--golden-dir DIR]',
    async run(argv) {
      const { values: v } = parseFlags(spreadLists(argv), { build: S, runs: M, out: S, 'roost-core': S, 'golden-dir': S });
      const build = requireFlag(v, 'build');
      if (!v.runs?.length) throw new UsageError('--runs is required');
      const out = resolve(requireFlag(v, 'out'));
      const r = await goldenJobCommand({ build, runDirs: v.runs, out, roostCorePath: v['roost-core'], goldenDir: v['golden-dir'], loadRun, expandRunDirs, loadRunMeta });
      say(`golden job ${r.id}: ${r.golden} golden case(s), ${r.logs} log(s) from ${r.runs.length} run(s) → ${out} and ${out}.expected.json`);
      if (r.goldenWhy) say(`  note: ${r.goldenWhy}`);
      return 0;
    },
  },
  report: {
    usage: 'report --build NAME --runs DIR… --team-report FILE [--write] [--allow-test] [--out DIR] [--kit-data FILE] [--peers DIR…] [--judging DIR] [--stand-in-scene FILE] [--chromium-as-chrome] [--webkit-as-safari]',
    async run(argv) {
      const { values: v } = parseFlags(spreadLists(argv), {
        build: S, runs: M, 'team-report': S, write: B, 'allow-test': B, out: S, 'kit-data': S, yaml: S, scoring: S, assets: S,
        'stand-in-scene': S, judging: S, 'roost-core': S, 'golden-dir': S, peers: M, 'chromium-as-chrome': B, 'webkit-as-safari': B,
      });
      const build = requireFlag(v, 'build');
      if (!v.runs?.length) throw new UsageError('--runs is required');
      const team = requireFlag(v, 'team-report');
      if (!existsSync(team)) throw new UsageError(`--team-report ${team} doesn't exist`);
      if (v['stand-in-scene'] && !v['allow-test']) throw new UsageError('--stand-in-scene is for the harness\'s own tests: it needs --allow-test');
      if (v['chromium-as-chrome'] && !v['allow-test']) throw new UsageError('--chromium-as-chrome is for the harness\'s own tests: it needs --allow-test');
      if (v['webkit-as-safari'] && !v['allow-test']) throw new UsageError('--webkit-as-safari is for the harness\'s own tests: it needs --allow-test');
      const res = await runReport({
        build,
        runDirs: v.runs.map((d) => resolve(d)),
        teamReport: resolve(team),
        write: v.write === true,
        allowTest: v['allow-test'] === true,
        out: resolve(v.out ?? join(harnessHome(), 'reports', build)),
        kitData: v['kit-data'] ? resolve(v['kit-data']) : null,
        yaml: v.yaml ? resolve(v.yaml) : undefined,
        scoring: v.scoring ? resolve(v.scoring) : undefined,
        assets: v.assets ? resolve(v.assets) : null,
        standInScene: v['stand-in-scene'] ? resolve(v['stand-in-scene']) : null,
        judging: resolve(v.judging ?? join(harnessHome(), 'judging')),
        roostCore: v['roost-core'] ? resolve(v['roost-core']) : undefined,
        goldenDir: v['golden-dir'] ? resolve(v['golden-dir']) : undefined,
        peers: (v.peers ?? []).map((d) => resolve(d)),
        chromiumAsChrome: v['chromium-as-chrome'] === true,
        webkitAsSafari: v['webkit-as-safari'] === true,
      });
      return res.code;
    },
  },
  letters: {
    usage: 'letters --pack stills|motion|feel|item|gate|recognize [--route R] [--gate G14|G15] [--item K [--part P]] --builds A=DIR,… --out DIR [--judging DIR] [--prompt FILE] [--kit-data FILE] | letters --open [--judging DIR]',
    async run(argv) {
      const { values: v } = parseFlags(spreadLists(argv), { pack: S, route: S, gate: S, item: M, part: S, builds: S, out: S, judging: S, prompt: S, open: B, 'kit-data': S, yaml: S, scoring: S, 'attempt-of': S });
      const judging = resolve(v.judging ?? join(harnessHome(), 'judging'));
      const scoring = loadScoring(v.scoring);
      if (v.open) {
        const builds = [...new Set([...Object.keys(readChecklist(judging).builds ?? {}), ...readKey(judging).map((k) => k.build)])];
        const r = openKey(judging, scoring, builds);
        if (!r.opened) {
          say(`the key stays closed (${r.blockers.length} thing(s) unsettled):`);
          for (const b of r.blockers.slice(0, 40)) say(`  ${b}`);
          return 3;
        }
        say(`the key, opened (${join(judging, 'key-opened.json')}):`);
        for (const k of r.key) say(`  ${k.pack} ${k.letter} = ${k.build}`);
        return 0;
      }
      const kind = requireFlag(v, 'pack');
      if (!KINDS.includes(kind)) throw new UsageError(`--pack is one of ${KINDS.join(', ')}`);
      const builds = String(requireFlag(v, 'builds'))
        .split(',')
        .filter(Boolean)
        .map((x) => {
          const [name, dir] = x.split('=');
          if (!name || !dir) throw new UsageError(`--builds takes NAME=DIR pairs, not ${JSON.stringify(x)}`);
          return { name, dir: resolve(dir) };
        });
      const spec = loadSpec(v.yaml);
      const metas = await Promise.all(builds.flatMap((b) => expandRunDirs([b.dir])).map((d) => loadRunMeta(d)));
      const kitInfo = loadKit({ kitData: v['kit-data'] ?? null, runs: metas });
      if (!kitInfo.kit) throw new Error(kitInfo.problems.join('; '));
      if ((v.item?.length ?? 0) > 1) throw new UsageError('one --item a pack');
      const r = await makePack({ kind, route: v.route, gate: v.gate, item: v.item?.[0], part: v.part, builds, out: resolve(requireFlag(v, 'out')), judging, scoring, spec, kit: kitInfo.kit, promptFile: v.prompt ? resolve(v.prompt) : null, attemptOf: v['attempt-of'] ?? null });
      say(`pack ${r.pack}: ${r.letters.length} lettered build(s) (${r.letters.join(', ')}) in ${r.dir}`);
      for (const m of r.missing) say(`  missing: ${m}`);
      return 0;
    },
  },
  verdict: {
    usage: 'verdict --pack ID --letter X (--item K [--part P] | --gate G14|G15 --line N) --critic NAME --result pass|fail [--reason TEXT] | verdict --pack ID --critic NAME --set-aside [--letter X… [--line N]]',
    async run(argv) {
      const { values: v } = parseFlags(spreadLists(argv), { pack: S, letter: M, item: S, part: S, gate: S, line: S, critic: S, result: S, reason: S, 'set-aside': B, judging: S });
      const judging = resolve(v.judging ?? join(harnessHome(), 'judging'));
      const pack = requireFlag(v, 'pack');
      const critic = requireFlag(v, 'critic');
      if (v.line !== undefined && !/^\d+$/.test(v.line)) throw new UsageError('--line is a line number, from 1');
      if (v['set-aside']) {
        // a whole session (no letters), some builds (letters), or one build's line of a gate's review (a letter and a line)
        if (v.line !== undefined && (v.letter?.length ?? 0) !== 1) throw new UsageError('--set-aside --line N sets one build\'s line aside: give one --letter');
        recordVerdict(judging, { pack, critic, set_aside: true, letters: v.letter?.length ? v.letter : null, line: v.line !== undefined ? Number(v.line) : null });
        say(`set aside: ${critic} in ${pack}${v.letter?.length ? ` for ${v.letter.join(', ')}` : ' for every build'}${v.line !== undefined ? ` on line ${v.line}` : ''}`);
        return 0;
      }
      if ((v.letter?.length ?? 0) !== 1) throw new UsageError('one --letter a verdict');
      const result = requireFlag(v, 'result');
      if (v.gate && v.item) throw new UsageError('--item or --gate, not both');
      if (v.gate && !/^\d+$/.test(v.line ?? '')) throw new UsageError('--gate needs --line N');
      recordVerdict(judging, { pack, letter: v.letter[0], item: v.item ?? null, part: v.part ?? null, gate: v.gate ?? null, line: v.gate ? Number(v.line) : null, critic, result, reason: v.reason ? String(v.reason).slice(0, 2000) : null });
      say(`recorded: ${critic}'s ${result} for ${pack} ${v.letter[0]}${v.gate ? ` line ${v.line}` : ''}`);
      return 0;
    },
  },
  answer: {
    usage: 'answer --pack ID --file ANSWERS [--judging DIR]',
    async run(argv) {
      const { values: v } = parseFlags(argv, { pack: S, file: S, judging: S });
      const judging = resolve(v.judging ?? join(harnessHome(), 'judging'));
      const r = recordAnswer(judging, requireFlag(v, 'pack'), resolve(requireFlag(v, 'file')));
      say(`kept ${r.file} (letters named: ${r.letters_named.join(', ')})`);
      return 0;
    },
  },
};

export { defaults };
