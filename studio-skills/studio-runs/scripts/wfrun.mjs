#!/usr/bin/env node
// wfrun.mjs: runs a Claude Code workflow script outside the app. Every agent() call becomes a
// headless Claude Code job (claude -p) on the Anthropic API key, so the work goes on when the
// app's Claude allowance runs out, and while nobody is at the Mac to switch accounts.
// Calls that already finished, in the app (a run's journal.jsonl) or in an earlier wfrun
// (OUT/journal.jsonl), return their saved results, so finished work is never redone.
//
// Made general from Riverheart's runner (~/ai-runs/riverheart/tools/wfrun.mjs, 2026-11-24 to 26),
// which ran every Riverheart build job on the key. The user approved the key on 2026-11-24 ("We can
// also use the Anthropic key and Open Router") and moved all of Riverheart's building onto it that
// night ("Let the work be done on the key"). Fable runs on the key only after the user has heard what
// the job is and why it needs Fable, and said yes.
//
// Usage (the key goes only into this command's environment, never printed):
//   ANTHROPIC_API_KEY="$(/usr/bin/security find-generic-password -s anthropic-api-key -w)" \
//     node wfrun.mjs --script S.js --out DIR --spend-log LOG.jsonl --cwd WORKDIR
//                    [--journal J.jsonl]... [--notes NOTES.json] [--live-notes NOTES.json]
//                    [--redo label,label] [--max 8] [--dry] [--model label=model,...]
//                    [--adopt label=pid,...] [--args ARGS.json] [--claude PATH]
// Better: start it detached with keyrun.py, which does the key part for you.
//
// --spend-log (required unless --dry): one JSON line per finished attempt, with its cost in USD, so
//   every update can give the key's spend. Use one log per project and keep using it.
// --cwd: where the jobs run, so that folder's .claude/settings.json (the safety guard) and CLAUDE.md
//   files apply exactly as in the app. Default: the folder wfrun is started from.
// --live-notes is read again each time a job starts, so the lead can add a note for a job that
//   hasn't started yet while the run goes on: {"label": "note", "*": "note for every later job"}.
// --notes NOTES.json is {"label": "note added to the end of that call's prompt"}, read once.
// --adopt takes over jobs an earlier wfrun on the same --out started and that are still running
//   (their claude -p pids): it waits for each to end and reads its result, instead of starting it
//   again. Only a first attempt (raw/<label>.1.json) can be taken over. keyrun.py restart finds the pids.
// --model runs those calls on that model instead of the one the script names (fable, opus, or an id).
// --args ARGS.json is passed to the script as `args`, like Workflow({args}).
// --claude: the claude binary (default $WFRUN_CLAUDE or /opt/homebrew/bin/claude); selftest.py uses a fake one.
// The script may call waitFiles([paths], 'YYYY-MM-DDTHH:MM:SS'): it waits, here in the runner and not in
// an agent, until every path exists or that local time comes, and returns the paths still missing.
// --dry lists which calls come from the saved results and which would run, and runs nothing.
// OUT gets run.log (if you send stdout there), status.json, journal.jsonl, prompts/, raw/ and final.json.

import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'

const argv = process.argv.slice(2)
const opt = { journal: [], max: 8, cwd: process.cwd(), redo: [], notes: null, dry: false, models: {}, adopt: {}, liveNotes: null, spendLog: null, args: undefined, claude: process.env.WFRUN_CLAUDE || '/opt/homebrew/bin/claude' }
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (a === '--script') opt.script = argv[++i]
  else if (a === '--out') opt.out = argv[++i]
  else if (a === '--journal') opt.journal.push(argv[++i])
  else if (a === '--notes') opt.notes = argv[++i]
  else if (a === '--redo') opt.redo = argv[++i].split(',').filter(Boolean)
  else if (a === '--max') opt.max = Number(argv[++i])
  else if (a === '--cwd') opt.cwd = argv[++i]
  else if (a === '--dry') opt.dry = true
  else if (a === '--live-notes') opt.liveNotes = argv[++i]
  else if (a === '--spend-log') opt.spendLog = argv[++i]
  else if (a === '--args') opt.args = JSON.parse(fs.readFileSync(argv[++i], 'utf8'))
  else if (a === '--claude') opt.claude = argv[++i]
  else if (a === '--adopt') { for (const kv of argv[++i].split(',')) { const [l, p] = kv.split('='); if (l && p) opt.adopt[l] = Number(p) } }
  else if (a === '--model') { for (const kv of argv[++i].split(',')) { const [l, m] = kv.split('='); if (l && m) opt.models[l] = m } }
  else { console.error(`unknown argument ${a}`); process.exit(2) }
}
if (!opt.script || !opt.out) { console.error('need --script and --out'); process.exit(2) }
if (!opt.dry && !opt.spendLog) { console.error('need --spend-log, so the key\'s spend can be reported; nothing ran'); process.exit(2) }
// Without the key, claude -p would quietly use the app's sign-in and its allowance.
if (!opt.dry && !process.env.ANTHROPIC_API_KEY) { console.error('ANTHROPIC_API_KEY is not set, so nothing ran'); process.exit(2) }

const OUT = path.resolve(opt.out)
for (const d of ['', 'prompts', 'raw']) fs.mkdirSync(path.join(OUT, d), { recursive: true })
const SPEND = opt.spendLog ? path.resolve(opt.spendLog) : null
if (SPEND) fs.mkdirSync(path.dirname(SPEND), { recursive: true })
const MODELS = { fable: 'claude-fable-5-2', opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5', haiku: 'claude-haiku-5-5' }
const modelId = m => MODELS[m] || m || 'claude-opus-5-5'
const stamp = () => { const d = new Date(); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` }
const say = msg => console.log(`${stamp()}  ${msg}`)
const safe = l => l.replace(/[^A-Za-z0-9._-]+/g, '_')
const LIMIT = /hit your .{0,40}limit|limit · resets|usage limit reached/i
const unfinished = r => r == null || (typeof r === 'string' && LIMIT.test(r))

// Saved results: the app's journals first, then this runner's own journal, which wins.
const cache = new Map()
for (const j of opt.journal) {
  const labelOf = new Map()
  for (const line of fs.readFileSync(j, 'utf8').split('\n')) {
    if (!line.trim()) continue
    let d
    try { d = JSON.parse(line) } catch { continue }
    if (d.type === 'started' && d.label) labelOf.set(d.key, d.label)
    else if (d.type === 'result' && labelOf.has(d.key) && !unfinished(d.result)) cache.set(labelOf.get(d.key), { result: d.result, from: 'app' })
  }
}
const OWN = path.join(OUT, 'journal.jsonl')
if (fs.existsSync(OWN)) {
  for (const line of fs.readFileSync(OWN, 'utf8').split('\n')) {
    if (!line.trim()) continue
    let d
    try { d = JSON.parse(line) } catch { continue }
    if (d.ok && !unfinished(d.result)) cache.set(d.label, { result: d.result, from: 'wfrun' })
  }
}
for (const l of opt.redo) cache.delete(l)
const notes = opt.notes ? JSON.parse(fs.readFileSync(opt.notes, 'utf8')) : {}

const status = { script: opt.script, started: stamp(), cached: [], running: {}, done: [], failed: [], usd: 0, finished: false }
const writeStatus = () => fs.writeFileSync(path.join(OUT, 'status.json'), JSON.stringify(status, null, 1))
writeStatus()

let running = 0
const waiting = []
const acquire = () => new Promise(res => { if (running < opt.max) { running++; res() } else waiting.push(res) })
const release = () => { const next = waiting.shift(); if (next) next(); else running-- }
const pause = ms => new Promise(res => setTimeout(res, ms))
const RETRY_MS = Number(process.env.WFRUN_RETRY_MS || 120000)

function runOnce(label, attempt, model, effort, schema, prompt) {
  const base = path.join(OUT, 'raw', `${safe(label)}.${attempt}`)
  const args = ['-p', '--model', modelId(model), '--effort', effort || 'max', '--permission-mode', 'bypassPermissions', '--output-format', 'json']
  if (schema) args.push('--json-schema', JSON.stringify(schema))
  return new Promise(resolve => {
    const out = fs.openSync(`${base}.json`, 'w')
    const err = fs.openSync(`${base}.err`, 'w')
    const child = spawn(opt.claude, args, { cwd: opt.cwd, env: process.env, stdio: ['pipe', out, err] })
    child.stdin.end(prompt)
    child.on('error', e => { fs.closeSync(out); fs.closeSync(err); resolve({ code: -1, j: null, why: String(e) }) })
    child.on('close', code => {
      fs.closeSync(out); fs.closeSync(err)
      let j = null
      try { j = JSON.parse(fs.readFileSync(`${base}.json`, 'utf8')) } catch {}
      resolve({ code, j })
    })
  })
}

function pickResult(j, schema) {
  if (!j || j.is_error) return undefined
  if (!schema) return j.result
  if (j.structured_output && typeof j.structured_output === 'object') return j.structured_output
  const t = typeof j.result === 'string' ? j.result.trim() : ''
  try { return JSON.parse(t) } catch {}
  const m = t.match(/\{[\s\S]*\}\s*$/)
  if (m) { try { return JSON.parse(m[0]) } catch {} }
  if (!t) return undefined
  return schema.properties && schema.properties.summary
    ? { summary: t, problems: ['The job ended without structured output; summary holds its final text.'] }
    : { text: t }
}

const readLive = () => {
  if (!opt.liveNotes || !fs.existsSync(opt.liveNotes)) return {}
  try { return JSON.parse(fs.readFileSync(opt.liveNotes, 'utf8')) } catch (e) { say(`live notes unreadable, none added: ${e}`); return {} }
}

// A job an earlier wfrun started: wait for its process to end, then read what it wrote.
async function adoptRun(label, pid) {
  const alive = () => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
  while (alive()) await pause(Number(process.env.WFRUN_ADOPT_POLL_MS || 30000))
  let j = null
  try { j = JSON.parse(fs.readFileSync(path.join(OUT, 'raw', `${safe(label)}.1.json`), 'utf8')) } catch {}
  return { code: j ? 0 : -1, j, why: j ? '' : 'the job taken over from the earlier wfrun ended without a result' }
}

let calls = 0
async function agent(prompt, o = {}) {
  calls++
  const label = o.label || `call-${calls}`
  if (cache.has(label)) {
    const c = cache.get(label)
    status.cached.push(label); writeStatus()
    say(`saved   ${label} (finished earlier, in the ${c.from})`)
    return c.result
  }
  const model = opt.models[label] || o.model || 'opus'
  if (opt.dry) {
    say(`WOULD RUN ${label} on ${modelId(model)}${notes[label] ? ' (with a note)' : ''}`)
    return o.schema && o.schema.properties && o.schema.properties.summary ? { summary: '(dry run)', commit: '', files: [], problems: [] } : '(dry run)'
  }
  let full = notes[label] ? `${prompt}\n\nNOTE FROM THE LEAD FOR THIS RUN: ${notes[label]}` : prompt
  await acquire()
  const adopted = opt.adopt[label]
  if (!adopted) {
    const live = readLive()
    const extra = [live['*'], live[label]].filter(Boolean)
    if (extra.length) full += `\n\nNOTES FROM THE LEAD FOR THIS JOB (added while the run was going; where they differ from anything above, they win): ${extra.join('\n\n')}`
    fs.writeFileSync(path.join(OUT, 'prompts', `${safe(label)}.md`), full)
  }
  status.running[label] = { model: modelId(model), since: stamp(), ...(adopted ? { adopted } : {}) }; writeStatus()
  say(adopted ? `adopt   ${label} on ${modelId(model)} (pid ${adopted}, started by an earlier wfrun)` : `start   ${label} on ${modelId(model)}`)
  let result
  try {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const { code, j, why } = attempt === 1 && adopted ? await adoptRun(label, adopted) : await runOnce(label, attempt, model, o.effort, o.schema, full)
      const usd = j && typeof j.total_cost_usd === 'number' ? j.total_cost_usd : 0
      status.usd += usd
      fs.appendFileSync(SPEND, JSON.stringify({ time: stamp(), runner: 'wfrun', out: OUT, label, model: modelId(model), usd, error: !j || !!j.is_error }) + '\n')
      result = pickResult(j, o.schema)
      if (result !== undefined) break
      const text = j ? String(j.result || j.subtype || '') : (why || `exit ${code}`)
      say(`retry?  ${label} attempt ${attempt} failed: ${text.slice(0, 300)}`)
      if (/credit balance|billing|payment/i.test(text)) { say(`STOP    ${label}: the API key's account needs money`); break }
      if (attempt < 3) await pause(attempt * RETRY_MS)
    }
  } finally {
    release()
    delete status.running[label]
  }
  const ok = result !== undefined
  fs.appendFileSync(OWN, JSON.stringify({ time: stamp(), label, model: modelId(model), ok, result: ok ? result : null }) + '\n')
  if (ok) { status.done.push(label); say(`done    ${label}`) } else { status.failed.push(label); say(`FAILED  ${label}`) }
  writeStatus()
  return ok ? result : null
}

const parallel = thunks => Promise.all(thunks.map(async t => { try { return await t() } catch (e) { say(`error in parallel: ${e}`); return null } }))
const pipeline = (items, ...stages) => Promise.all(items.map(async (item, i) => {
  let prev = item
  for (const stage of stages) {
    try { prev = await stage(prev, item, i) } catch (e) { say(`error in pipeline item ${i}: ${e}`); return null }
  }
  return prev
}))
const phase = t => say(`phase   ${t}`)
const log = m => say(`log     ${m}`)
const budget = { total: null, spent: () => 0, remaining: () => Infinity }
const workflow = () => { throw new Error('workflow() is not supported by wfrun') }
async function waitFiles(paths, until) {
  const deadline = until ? new Date(until).getTime() : Infinity
  const missing = () => paths.filter(p => !fs.existsSync(p))
  let m = missing()
  if (opt.dry) { say(`WOULD WAIT for ${m.length ? m.map(x => path.basename(x)).join(', ') : 'nothing'}${until ? ' (until ' + until + ')' : ''}`); return m }
  if (m.length) say(`wait    for ${m.map(x => path.basename(x)).join(', ')}${until ? ' (until ' + until + ')' : ''}`)
  while ((m = missing()).length && Date.now() < deadline) await pause(Number(process.env.WFRUN_WAIT_POLL_MS || 60000))
  if (m.length) say(`waited until ${until}; still missing ${m.join(', ')}`)
  return m
}

const src = fs.readFileSync(opt.script, 'utf8').replace(/^export\s+const\s+meta\s*=/m, 'const meta =')
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
const body = new AsyncFunction('agent', 'parallel', 'pipeline', 'phase', 'log', 'args', 'budget', 'workflow', 'waitFiles', src)
say(`wfrun ${opt.dry ? '(dry) ' : ''}${opt.script}: ${cache.size} saved results, at most ${opt.max} jobs at once, jobs run in ${opt.cwd}${Object.keys(opt.models).length ? ', models ' + JSON.stringify(opt.models) : ''}${Object.keys(opt.adopt).length ? ', taking over ' + JSON.stringify(opt.adopt) : ''}${opt.liveNotes ? ', live notes ' + opt.liveNotes : ''}`)
try {
  const final = await body(agent, parallel, pipeline, phase, log, opt.args, budget, workflow, waitFiles)
  if (!opt.dry) fs.writeFileSync(path.join(OUT, 'final.json'), JSON.stringify(final, null, 1))
  status.finished = true; writeStatus()
  say(`finished; API spend this run $${status.usd.toFixed(2)}`)
} catch (e) {
  status.error = String(e && e.stack || e); writeStatus()
  say(`SCRIPT ERROR ${e && e.stack || e}`)
  process.exit(1)
}
