// m1 report (kit/harness/DESIGN.md §9, §12): one build's runs → its gates, the spec's own rules, the 5% rule's
// reruns and the report's measured fields. It never launches a browser. The gates, their numbers, the report's
// field list and the checklist items come from the YAML and kit data at run time.
//
//   OUT/gates.json  OUT/gates/<id>.json  OUT/checks.json  OUT/checks/<id>.json  OUT/reruns.json  OUT/measured.yaml
//
// With --write the measured fields also go into the team's m1-report.yaml (measured.mjs). The measured parts of
// the checklist items go into H/judging/checklist.json. Exit 3 while a rerun is due, a slot is still void, or
// anything needs the lead.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import YAML from 'yaml';
import { botStuck } from './run-tools.mjs';
import { analyzeRun } from './analyze.mjs';
import { loadRoostCore } from './golden-job.mjs';
import { aliasOf, describeRun, expandRunDirs, loadRunMeta } from './inputs.mjs';
import { gapNumbers, loadKit, sceneFor } from './kit.mjs';
import { gateReview, MEASURED_PARTS, readChecklist, writeChecklist } from './letters.mjs';
import { fivePercentFlags, measuredFields, measuredYaml, mergeIntoTeamReport } from './measured.mjs';
import { modules, uncovered } from './modules.mjs';
import { fivePercent } from './repeats.mjs';
import { selectRuns } from './select.mjs';
import { itemOf, kitAgainstSpec, loadScoring, loadSpec } from './spec.mjs';
import { FAIL, LEAD, PASS, readNdjson } from './util.mjs';

export const FORMATS = { gates: 'm1-gates/1', checks: 'm1-checks/1', reruns: 'm1-reruns/1' };

/** fail if any check fails, else needs-lead if any needs the lead, else pass (DESIGN §9.1). */
export function combine(checks) {
  if (checks.some((c) => c.result === FAIL)) return FAIL;
  if (!checks.length || checks.some((c) => c.result === LEAD)) return LEAD;
  return PASS;
}

/** The other builds' bot-stuck ends, for G14's route-fault rule: [{ build, runs: [meta + stuck] }]. */
export async function loadPeers(dirs, build) {
  if (!dirs?.length) return null;
  const metas = await Promise.all(expandRunDirs(dirs).map((d) => loadRunMeta(d)));
  const byBuild = new Map();
  for (const m of metas) {
    if (m.build === build || m.job !== 'check') continue;
    if (!byBuild.has(m.build)) byBuild.set(m.build, []);
    byBuild.get(m.build).push(m);
  }
  const out = [];
  for (const [b, ms] of byBuild) {
    const { chosen } = selectRuns(ms);
    const runs = [];
    for (const m of chosen) {
      const end = (await readNdjson(join(m.dir, 'probe', 'end.ndjson'))) ?? [];
      runs.push({ ...m, stuck: botStuck({ endLine: end.at(-1) ?? null, sequence: m.sequence }) });
    }
    out.push({ build: b, runs });
  }
  return out;
}

/**
 * Reads each run's browser through `alias` ({ chromium: 'chrome', webkit: 'safari' }; aliasOf says which runs),
 * keeping the name it ran in as browserRan. Gives how many runs it read as each: { chrome: n, safari: n }.
 */
export function aliasBrowsers(metas, alias) {
  const n = {};
  for (const m of metas) {
    const as = aliasOf(m, alias);
    if (!as) continue;
    m.browserRan = m.browser;
    m.browser = as;
    n[as] = (n[as] ?? 0) + 1;
  }
  return n;
}

function writeJson(path, obj) {
  writeFileSync(path, `${JSON.stringify(obj, null, 1)}\n`);
}

const safeName = (s) => String(s).replace(/[^A-Za-z0-9._-]+/g, '_');

/**
 * opts: { build, runDirs, teamReport, write, allowTest, out, kitData, yaml, scoring, standInScene, assets, judging,
 * roostCore, goldenDir, peers, chromiumAsChrome, webkitAsSafari, log }. Gives { code, out, gates, checks, reruns,
 * problems }. chromiumAsChrome (tests only, with allowTest): runs in Playwright's Chromium are read as Chrome's, so the
 * harness can prove its gates on Chromium runs too; webkitAsSafari (tests only, with allowTest): the runs of m1 safari
 * --stand-in webkit are read as Safari's, so the Safari half of the gates is exercised (integration, 2026-11-03).
 */
export async function runReport(opts) {
  const log = opts.log ?? ((s) => process.stdout.write(`${s}\n`));
  const problems = [];
  const dirs = expandRunDirs(opts.runDirs);
  if (!dirs.length) throw new Error(`no run folders under ${opts.runDirs.join(', ')}: --runs takes run folders, or folders of them such as H/runs/<build>`);
  const all = await Promise.all(dirs.map((d) => loadRunMeta(d)));
  const browserAlias = opts.chromiumAsChrome || opts.webkitAsSafari ? { ...(opts.chromiumAsChrome ? { chromium: 'chrome' } : {}), ...(opts.webkitAsSafari ? { webkit: 'safari' } : {}) } : null;
  if (browserAlias && !opts.allowTest) throw new Error('reading Chromium runs as Chrome\'s or the Safari stand-in\'s as Safari\'s is for the harness\'s own tests: it needs --allow-test');
  const aliased = browserAlias ? aliasBrowsers(all, browserAlias) : {};
  if (aliased.chrome) problems.push(`${aliased.chrome} run(s) in Playwright's Chromium were read as Chrome's (--chromium-as-chrome: the harness's own tests only)`);
  if (aliased.safari) problems.push(`${aliased.safari} run(s) of m1 safari --stand-in webkit were read as Safari's (--webkit-as-safari: the harness's own tests only)`);
  const metas = all.filter((m) => m.build === opts.build || (m.build === null && m.synthesized));
  const others = all.length - metas.length;
  if (others) problems.push(`${others} run folder(s) belong to other builds and were left out`);
  if (!metas.length) throw new Error(`no runs of build ${opts.build} under ${opts.runDirs.join(', ')}`);
  const tests = metas.filter((m) => m.test);
  if (tests.length && !opts.allowTest) throw new Error(`${tests.length} of the runs are test runs (run.json test: true, or made up for a folder without run.json), first ${tests[0].id}: m1 report takes them only with --allow-test`);
  const { chosen, voidSlots, superseded } = selectRuns(metas);
  const spec = loadSpec(opts.yaml ?? undefined);
  const scoring = loadScoring(opts.scoring ?? undefined);
  const kitInfo = loadKit({ kitData: opts.kitData ?? null, runs: chosen });
  problems.push(...kitInfo.problems);
  if (!kitInfo.kit) throw new Error(kitInfo.problems.join('; '));
  const kit = kitInfo.kit;
  problems.push(...kitAgainstSpec(kit, spec));
  const g = gapNumbers();
  const { scene, why: sceneWhy } = sceneFor(kit, { assetsDir: opts.assets ?? null, standIn: opts.standInScene ?? null, numbers: g });
  if (!scene) problems.push(`no scene for visibility and contact: ${sceneWhy.join('; ')}`);
  const roostCore = await loadRoostCore(opts.roostCore ?? undefined);
  let team = null;
  try {
    team = opts.teamReport ? YAML.parse(readFileSync(opts.teamReport, 'utf8')) : null;
  } catch (err) {
    problems.push(`the team report ${opts.teamReport} isn't readable YAML: ${String(err.message).slice(0, 200)}`);
  }
  const judging = opts.judging;
  const peers = await loadPeers(opts.peers ?? [], opts.build);
  const ctx = { build: opts.build, kit, g, scene, sceneWhy, spec, scoring, team, roostCore, goldenDir: opts.goldenDir ?? undefined, chosen, peers, staged: chosen.find((r) => r.meta?.build?.staged)?.meta.build.staged ?? null, browserAlias };
  const gateIdOf = (n) => spec.gates.find((x) => x.number === n)?.id ?? null;
  ctx.gateReview = (tag) => (judging ? gateReview(judging, spec, tag, gateIdOf(Number(tag.slice(1))), opts.build) : null);

  // per run, in memory, one at a time
  const mods = modules(spec);
  const per = new Map(mods.map((m) => [m.key, new Map()]));
  const values = new Map();
  for (const r of chosen) {
    const res = await analyzeRun(r.dir, ctx, { write: true });
    values.set(r.id, res.values);
    for (const [k, v] of Object.entries(res.per)) per.get(k)?.set(r.id, v);
  }
  ctx.values = values;
  ctx.fp = fivePercent(ctx);

  const out = resolve(opts.out);
  mkdirSync(join(out, 'gates'), { recursive: true });
  mkdirSync(join(out, 'checks'), { recursive: true });
  const gates = {};
  const checks = {};
  const extras = {};
  let recoveries = [];
  for (const m of mods) {
    const res = await m.judge(ctx, per.get(m.key));
    const list = res.checks ?? [];
    const result = combine(list);
    const needsLead = list.filter((c) => c.result === LEAD).map((c) => ({ id: c.id, why: c.why ?? null }));
    if (m.kind === 'gate') {
      const file = join(out, 'gates', `${safeName(m.key)}.json`);
      writeJson(file, { gate: m.key, result, checks: list, needs_lead: needsLead });
      gates[m.key] = { result, evidence: file };
      if (res.recoveries) recoveries = res.recoveries;
    } else if (m.kind === 'extra') {
      const file = join(out, `${safeName(m.key)}.json`);
      writeJson(file, { check: m.key, result, checks: list, needs_lead: needsLead });
      extras[m.key] = { result, evidence: file, ...(res.frame_cap ? { values: res.frame_cap } : {}) };
    } else {
      const file = join(out, 'checks', `${safeName(m.key)}.json`);
      writeJson(file, { check: m.key, feeds_item: m.feedsItem === true, result, checks: list, needs_lead: needsLead });
      checks[m.key] = { result, evidence: file, values: { runs: new Set(list.map((c) => c.run).filter(Boolean)).size, failed: list.filter((c) => c.result === FAIL).map((c) => c.id).slice(0, 20) } };
    }
  }
  for (const gte of uncovered(spec)) {
    const file = join(out, 'gates', `${safeName(gte.id)}.json`);
    writeJson(file, { gate: gte.id, result: LEAD, checks: [], needs_lead: [{ id: 'no module', why: `the spec lists ${gte.id}, which no part of the harness judges yet` }] });
    gates[gte.id] = { result: LEAD, evidence: file };
  }
  const browserPath = (b) => {
    const paths = [...new Set(chosen.filter((r) => r.browser === b && values.get(r.id)?.path).map((r) => values.get(r.id).path))];
    return paths.length ? paths.join(', ') : null;
  };
  const gatesDoc = { format: FORMATS.gates, build: opts.build, kit: { path: kitInfo.path, sha256: kitInfo.sha256, spec: spec.version }, harness: 'report-and-gates 2026-11-03', gates, graphics_path: { chrome: browserPath('chrome'), safari: browserPath('safari'), webkit: browserPath('webkit') }, first_play_check: extras['first-play'] ?? null, frame_cap: extras['frame-cap'] ?? null, ...(opts.chromiumAsChrome ? { chromium_read_as_chrome: aliased.chrome ?? 0 } : {}), ...(opts.webkitAsSafari ? { webkit_read_as_safari: aliased.safari ?? 0 } : {}) };
  writeJson(join(out, 'gates.json'), gatesDoc);
  writeJson(join(out, 'checks.json'), { format: FORMATS.checks, build: opts.build, ...checks });
  const reruns = { format: FORMATS.reruns, build: opts.build, due: ctx.fp.due, lead: ctx.fp.lead, done: ctx.fp.done, void_slots: voidSlots.map((v) => ({ slot: v.slot, runs: v.runs.map((r) => r.id) })), measures: ctx.fp.measures };
  writeJson(join(out, 'reruns.json'), reruns);

  // the checklist's measured parts, for the letters (H/judging/checklist.json)
  if (judging) {
    const cl = readChecklist(judging);
    const mine = (cl.builds[opts.build] ??= {});
    for (const [short, parts] of Object.entries(MEASURED_PARTS)) {
      const it = itemOf(scoring, short);
      if (!it) {
        problems.push(`kit/m1-scoring.yaml has no item ${short}, whose measured part this harness checks`);
        continue;
      }
      for (const [part, srcs] of Object.entries(parts)) {
        const results = [];
        const evidence = [];
        for (const s of srcs) {
          if (checks[s]) {
            results.push(checks[s].result);
            evidence.push(checks[s].evidence);
          } else {
            const [gid, cid] = s.split(': ');
            const gfile = gates[gid]?.evidence;
            if (!gfile) continue;
            const gl = JSON.parse(readFileSync(gfile, 'utf8')).checks.filter((c) => c.id.endsWith(`: ${cid}`));
            results.push(gl.length ? combine(gl) : FAIL);
            evidence.push(gfile);
          }
        }
        const key = part === 'null' ? it.id : `${it.id}:${part}`;
        const res = results.length ? (results.includes(FAIL) || results.includes(LEAD) ? FAIL : PASS) : FAIL;
        (mine[key] ??= {}).measured = { result: res, evidence, at: new Date().toISOString() };
      }
    }
    writeChecklist(judging, cl);
  }

  const m = measuredFields(ctx, { gates, recoveries });
  problems.push(...m.problems);
  const flags = fivePercentFlags(ctx.fp);
  writeFileSync(join(out, 'measured.yaml'), measuredYaml(opts.build, m.fields, flags));
  let wrote = null;
  if (opts.write) {
    if (!opts.teamReport) throw new Error('--write needs --team-report');
    wrote = mergeIntoTeamReport(opts.teamReport, m.fields, flags);
    if (wrote.kept.length) problems.push(`the team had written its own values under ${wrote.kept.join(', ')}: kept as team_<field>`);
  }

  // the summary
  log(`m1 report ${opts.build}: ${chosen.length} runs counted (${superseded.length} superseded, ${voidSlots.length} slot(s) void)`);
  for (const [id, gt] of Object.entries(gates)) log(`  ${gt.result.padEnd(10)} ${id}`);
  for (const [id, x] of Object.entries(extras)) log(`  ${x.result.padEnd(10)} ${id}`);
  for (const [id, c] of Object.entries(checks)) log(`  ${c.result.padEnd(10)} ${id} (§9.5)`);
  if (reruns.due.length) log(`  reruns due (reruns.json): ${reruns.due.map((d) => `${d.job} (${d.why.join('; ')})`).join(', ')}`);
  if (reruns.lead.length) log(`  Safari reruns for the lead: ${reruns.lead.map((d) => `${d.job} (${d.why.join('; ')})`).join(', ')}`);
  for (const v of voidSlots) log(`  void: ${v.slot} (${v.runs.map((r) => describeRun(r)).join('; ')})`);
  for (const p of problems) log(`  note: ${p}`);
  log(`  written to ${out}${wrote ? ` and ${wrote.path}` : ''}`);
  const lead = Object.values(gates).some((x) => x.result === LEAD) || Object.values(checks).some((x) => x.result === LEAD) || Object.values(extras).some((x) => x.result === LEAD);
  const code = reruns.due.length || reruns.lead.length || voidSlots.length || lead ? 3 : 0;
  return { code, out, gates, checks, extras, reruns, problems, measured: m.fields, flags };
}
