// m1 report (kit/harness/DESIGN.md §9, §12): one build's runs → its gates, the spec's own rules, the scoring
// sheet's two measures, the 5% rule's reruns and the report's measured fields. It never launches a browser. The
// gates, the measures, their numbers, the report's field list and the checklist items come from the YAML, the
// sheet and kit data at run time.
//
//   OUT/gates.json  OUT/gates/<id>.json  OUT/checks.json  OUT/checks/<id>.json  OUT/reruns.json  OUT/measured.yaml
//
// checks.json holds the §9.5 checks and the measures (G14-movement and G15-contact, by the sheet's ids), each with
// its values: the movement numbers against their ranges, and the runs and checks that failed a checklist item
// through a measure (decision_record). With --write the measured fields also go into the team's m1-report.yaml
// (measured.mjs). The measured parts of the checklist items, and the items the measures fail (`fed`), go into
// H/judging/checklist.json. Exit 3 while a rerun is due (the 5% rule's, or a route fault's), a slot is still void,
// or anything needs the lead.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import YAML from 'yaml';
import { botStuck } from './run-tools.mjs';
import { analyzeRun } from './analyze.mjs';
import { loadRoostCore } from './golden-job.mjs';
import { aliasOf, describeRun, expandRunDirs, loadRunMeta } from './inputs.mjs';
import { sandboxOk, sandboxWhy } from '../lib/sandbox.mjs';
import { gapNumbers, loadKit, sceneFor } from './kit.mjs';
import { itemKey, MEASURED_PARTS, readChecklist, writeChecklist } from './letters.mjs';
import { fivePercentFlags, measuredFields, measuredYaml, mergeIntoTeamReport } from './measured.mjs';
import { crossCheckFlags } from './gates/cross-check.mjs';
import { measureKey, modules, uncovered, uncoveredMeasures } from './modules.mjs';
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

/** The other builds' bot-stuck ends, for the movement measure's route-fault rule: [{ build, runs: [meta + stuck] }]. */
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
  // Chrome's sandbox (§7.1): a Chrome or Chromium run made with Chrome's OS sandbox off, outside any macOS sandbox,
  // is a harness fault: it never counts, and its slot is void until the run is made again (review finding SEC-1)
  const unsandboxed = metas.filter((m) => !m.synthesized && !sandboxOk({ name: m.browserRan ?? m.browser, sandbox: m.meta?.browser?.sandbox }));
  for (const m of unsandboxed) {
    if (m.result === 'void') continue;
    m.result = 'void';
    m.why = `sandbox: ${sandboxWhy({ name: m.browserRan ?? m.browser, sandbox: m.meta?.browser?.sandbox })}`;
  }
  if (unsandboxed.length) problems.push(`${unsandboxed.length} Chrome run(s) have no record of Chrome's sandbox being on and don't count (void), first ${unsandboxed[0].id}: make them again with this harness`);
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

  // per run, in memory, one at a time
  const mods = modules(spec, scoring);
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
  const measureDocs = {};
  let routeFaults = [];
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
      const doc = { check: m.key, ...(m.kind === 'measure' ? { measure: true } : {}), feeds_item: m.feedsItem === true, result, checks: list, needs_lead: needsLead, ...(res.values ? { values: res.values } : {}) };
      writeJson(file, doc);
      checks[m.key] = { result, evidence: file, ...(m.kind === 'measure' ? { measure: true } : {}), values: { runs: new Set(list.map((c) => c.run).filter(Boolean)).size, failed: list.filter((c) => c.result === FAIL).map((c) => c.id).slice(0, 20), ...(res.values ?? {}) } };
      if (m.kind === 'measure') measureDocs[m.key] = doc;
      if (Array.isArray(res.route_faults)) routeFaults = routeFaults.concat(res.route_faults);
      if (res.values?.judged_without_peers?.length) problems.push(`${res.values.judged_without_peers.length} bot-stuck run(s) were judged with no other builds' runs to compare (m1 report --peers DIR…), so none could be set aside as a route fault: ${res.values.judged_without_peers.slice(0, 5).join(', ')}`);
    }
  }
  for (const ms of uncoveredMeasures(scoring)) {
    const file = join(out, 'checks', `${safeName(ms.id)}.json`);
    writeJson(file, { check: ms.id, measure: true, feeds_item: true, result: LEAD, checks: [], needs_lead: [{ id: 'no module', why: `kit/m1-scoring.yaml lists the measure ${ms.id}, which no part of the harness measures yet` }] });
    checks[ms.id] = { result: LEAD, evidence: file, measure: true, values: {} };
  }
  // a check run that stood with a slow rAF rate on an idle Mac (driver session.mjs; the lead's addendum): it counts
  // against the build, and the addendum names no gate or item it fails, so the report says so for the lead
  const slow = chosen.filter((r) => values.get(r.id)?.raf_slow);
  if (slow.length) problems.push(`${slow.length} check run(s) stood with the browser's rAF rate below the window check's floor for more than a second and no other work on the Mac, which counts against the build (the lead's addendum, 2026-11-06; it names no gate or item): ${slow.slice(0, 5).map((r) => `${r.id} (${values.get(r.id).raf_slow.stretches} stretch(es), the longest ${Math.round(values.get(r.id).raf_slow.longest_ms ?? 0)} ms)`).join(', ')}`);
  for (const gte of uncovered(spec)) {
    const file = join(out, 'gates', `${safeName(gte.id)}.json`);
    writeJson(file, { gate: gte.id, result: LEAD, checks: [], needs_lead: [{ id: 'no module', why: `the spec lists ${gte.id}, which no part of the harness judges yet` }] });
    gates[gte.id] = { result: LEAD, evidence: file };
  }
  const browserPath = (b) => {
    const paths = [...new Set(chosen.filter((r) => r.browser === b && values.get(r.id)?.path).map((r) => values.get(r.id).path))];
    return paths.length ? paths.join(', ') : null;
  };
  const gatesDoc = { format: FORMATS.gates, build: opts.build, kit: { path: kitInfo.path, sha256: kitInfo.sha256, spec: spec.version }, harness: 'report-and-gates 2026-11-06', gates, graphics_path: { chrome: browserPath('chrome'), safari: browserPath('safari'), webkit: browserPath('webkit') }, first_play_check: extras['first-play'] ?? null, frame_cap: extras['frame-cap'] ?? null, cross_check: extras['cross-check'] ?? null, ...(opts.chromiumAsChrome ? { chromium_read_as_chrome: aliased.chrome ?? 0 } : {}), ...(opts.webkitAsSafari ? { webkit_read_as_safari: aliased.safari ?? 0 } : {}) };
  writeJson(join(out, 'gates.json'), gatesDoc);
  writeJson(join(out, 'checks.json'), { format: FORMATS.checks, build: opts.build, ...checks });
  // route_faults: the bot-stuck runs set aside as a fault of the bot's path (the movement measure): the lead mends the
  // path's points in kit/routes/, records it and runs the sequence again for every build
  const reruns = { format: FORMATS.reruns, build: opts.build, due: ctx.fp.due, lead: ctx.fp.lead, done: ctx.fp.done, void_slots: voidSlots.map((v) => ({ slot: v.slot, runs: v.runs.map((r) => r.id) })), route_faults: routeFaults, measures: ctx.fp.measures };
  writeJson(join(out, 'reruns.json'), reruns);

  // the checklist's measured parts, and the items the measures fail, for the letters (H/judging/checklist.json)
  if (judging) {
    const cl = readChecklist(judging);
    const mine = (cl.builds[opts.build] ??= {});
    const at = new Date().toISOString();
    // a measure's outcome for the part it measures: fail when a check that feeds an item failed; unsettled (needs-lead,
    // "waits for m1 report's measured part") when only the harness's own faults or missing runs failed it, which never
    // decide a part (feel.checklist.how); else pass
    const measureOutcome = (key) => {
      const doc = measureDocs[key];
      if (!doc) return LEAD;
      if (doc.checks.some((c) => c.result === FAIL && c.feeds?.length)) return FAIL;
      return doc.checks.some((c) => c.result !== PASS) || !doc.checks.length ? LEAD : PASS;
    };
    const viaMeasure = new Set();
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
          const mn = /^measure:(\d+)$/.exec(s);
          if (mn) {
            const key = measureKey(scoring, Number(mn[1]));
            viaMeasure.add(it.id);
            if (!key || !checks[key]) {
              results.push(LEAD);
              problems.push(`kit/m1-scoring.yaml lists no measure numbered ${mn[1]}, from which ${it.id}'s measured part comes`);
              continue;
            }
            results.push(measureOutcome(key));
            evidence.push(checks[key].evidence);
          } else if (checks[s]) {
            // a §9.5 check never ends as needs-lead: anything but a pass fails the part
            results.push(checks[s].result === PASS ? PASS : FAIL);
            evidence.push(checks[s].evidence);
          } else results.push(FAIL);
        }
        const key = part === 'null' ? it.id : `${it.id}:${part}`;
        const res = !results.length || results.includes(FAIL) ? FAIL : results.includes(LEAD) ? LEAD : PASS;
        (mine[key] ??= {}).measured = { result: res, evidence, at };
      }
    }
    // the items the measures' failing checks feed (K05, K04, K02, K01 and K03 from the movement measure), each with the
    // runs and checks that failed it; an item whose measured part is a measure's (K23) has it there already
    const fed = {};
    for (const [key, doc] of Object.entries(measureDocs)) {
      for (const c of doc.checks) {
        if (c.result !== FAIL || !c.feeds?.length) continue;
        for (const id of c.feeds) {
          if (viaMeasure.has(id)) continue;
          const f = (fed[id] ??= { result: FAIL, from: [], why: [], evidence: [], at });
          if (!f.from.includes(key)) f.from.push(key);
          if (!f.evidence.includes(checks[key].evidence)) f.evidence.push(checks[key].evidence);
          const why = c.values?.fed?.[id] ?? c.values?.fed?.[/^(K\d+)/.exec(id)?.[1]] ?? (Array.isArray(c.why) ? c.why : c.why ? [c.why] : []);
          for (const w of why.slice(0, 3)) if (f.why.length < 20) f.why.push(`${c.id}: ${w}`);
        }
      }
    }
    for (const [k, e] of Object.entries(mine)) if (e?.fed && !fed[k]) delete e.fed;
    for (const [id, f] of Object.entries(fed)) (mine[itemKey(id, null)] ??= {}).fed = f;
    writeChecklist(judging, cl);
  }

  const m = measuredFields(ctx, { gates, recoveries });
  problems.push(...m.problems);
  // the 5% rule's lines, and a failed frame cross-check's (cross-check.mjs), above the fields they touch
  const flags = fivePercentFlags(ctx.fp);
  for (const [k, lines] of Object.entries(crossCheckFlags(ctx))) (flags[k] ??= []).push(...lines);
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
  for (const [id, c] of Object.entries(checks)) log(`  ${c.result.padEnd(10)} ${id} (${c.measure ? 'measure' : '§9.5'})`);
  if (reruns.due.length) log(`  reruns due (reruns.json): ${reruns.due.map((d) => `${d.job} (${d.why.join('; ')})`).join(', ')}`);
  if (reruns.lead.length) log(`  Safari reruns for the lead: ${reruns.lead.map((d) => `${d.job} (${d.why.join('; ')})`).join(', ')}`);
  if (reruns.route_faults.length) log(`  route faults (reruns.json): ${reruns.route_faults.map((f) => `${f.sequence} ${f.browser} at ${JSON.stringify(f.position)}`).join(', ')}: mend the bot's path in kit/routes/ and run the sequence again for every build`);
  for (const v of voidSlots) log(`  void: ${v.slot} (${v.runs.map((r) => describeRun(r)).join('; ')})`);
  for (const p of problems) log(`  note: ${p}`);
  log(`  written to ${out}${wrote ? ` and ${wrote.path}` : ''}`);
  const lead = Object.values(gates).some((x) => x.result === LEAD) || Object.values(checks).some((x) => x.result === LEAD) || Object.values(extras).some((x) => x.result === LEAD);
  const code = reruns.due.length || reruns.lead.length || reruns.route_faults.length || voidSlots.length || lead ? 3 : 0;
  return { code, out, gates, checks, extras, reruns, problems, measured: m.fields, flags };
}
