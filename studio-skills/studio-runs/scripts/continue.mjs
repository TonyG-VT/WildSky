#!/usr/bin/env node
// continue.mjs (from Riverheart's ~/ai-runs/riverheart/tools/continue.mjs, 2026-11-24): writes a continuation of a workflow script for the app's Workflow tool, so a run
// that a usage limit cut off restarts without redoing finished jobs. Every call that finished
// (by label, its latest result in the journals) comes back as a saved result instead of running;
// every other call runs as before, with its note from NOTES.json added to the end of its prompt.
// (studio-runs: "write a continuation script instead ... replace each finished call ... with its
// saved result as a constant".)
//
// usage: node continue.mjs --script S.js --journal J.jsonl [--journal ...] [--notes NOTES.json]
//                          [--redo label,label] --out NEW.js
// Then check it with: node wfrun.mjs --dry --script NEW.js --out SCRATCH (only unfinished calls
// show as WOULD RUN), and start it with Workflow({scriptPath: NEW.js}).

import fs from 'node:fs'
import vm from 'node:vm'

const argv = process.argv.slice(2)
const opt = { journal: [], redo: [] }
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (a === '--script') opt.script = argv[++i]
  else if (a === '--journal') opt.journal.push(argv[++i])
  else if (a === '--notes') opt.notes = argv[++i]
  else if (a === '--redo') opt.redo = argv[++i].split(',').filter(Boolean)
  else if (a === '--out') opt.out = argv[++i]
  else { console.error(`unknown argument ${a}`); process.exit(2) }
}
if (!opt.script || !opt.out || !opt.journal.length) { console.error('need --script, --journal and --out'); process.exit(2) }

const LIMIT = /hit your .{0,40}limit|limit · resets|usage limit reached/i
const unfinished = r => r == null || (typeof r === 'string' && LIMIT.test(r))
const saved = {}
for (const j of opt.journal) {
  const labelOf = new Map()
  for (const line of fs.readFileSync(j, 'utf8').split('\n')) {
    if (!line.trim()) continue
    let d
    try { d = JSON.parse(line) } catch { continue }
    if (d.type === 'started' && d.label) labelOf.set(d.key, d.label)
    else if (d.type === 'result' && labelOf.has(d.key) && !unfinished(d.result)) saved[labelOf.get(d.key)] = d.result
  }
}
for (const l of opt.redo) delete saved[l]
const notes = opt.notes ? JSON.parse(fs.readFileSync(opt.notes, 'utf8')) : {}
for (const l of Object.keys(notes)) if (l in saved) delete notes[l]

const src = fs.readFileSync(opt.script, 'utf8')
// The meta block as Workflow scripts write it (across lines, closed by a line holding only }), or on one line.
// The one-line form is tried first, so a later line holding only } can't be taken for the end of meta.
const m = src.match(/^export const meta = \{[^\n]*\}\s*\n/m) || src.match(/^export const meta = \{[\s\S]*?\n\}\n/m)
if (!m) { console.error('no meta block found'); process.exit(1) }
const metaEnd = m.index + m[0].length
let meta = src.slice(0, metaEnd)
const nameMatch = meta.match(/name:\s*'([^']+)'/)
if (!nameMatch) { console.error('no name in meta'); process.exit(1) }
const base = nameMatch[1].replace(/-cont\d*$/, '')
const n = (nameMatch[1].match(/-cont(\d*)$/) || [null, null])[1]
const nextName = `${base}-cont${n === null ? '' : String(Number(n || 1) + 1)}`
meta = meta.replace(nameMatch[0], `name: '${nextName}'`)

let body = src.slice(metaEnd)
const calls = (body.match(/\bagent\(/g) || []).length
body = body.replace(/\bagent\(/g, '__A(')
const shim = `
// Continuation made by continue.mjs: these calls finished before, so they return their saved results.
const __SAVED = ${JSON.stringify(saved)}
const __NOTES = ${JSON.stringify(notes)}
const __A = (p, o) => {
  const l = o && o.label
  if (l && Object.prototype.hasOwnProperty.call(__SAVED, l)) return Promise.resolve(__SAVED[l])
  return agent(l && __NOTES[l] ? p + '\\n\\nNOTE FROM THE LEAD FOR THIS RUN: ' + __NOTES[l] : p, o)
}
`
const out = meta + shim + body
new vm.Script('(async function(){' + out.replace(/^export const meta/m, 'const meta') + '\n})') // parse check
fs.writeFileSync(opt.out, out)
console.log(`wrote ${opt.out} (${nextName}): ${calls} agent() call sites, ${Object.keys(saved).length} saved results [${Object.keys(saved).join(', ')}], notes for [${Object.keys(notes).join(', ')}]`)
