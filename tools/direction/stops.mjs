// The release's stop. A release names one of the stops the approved plan defines, and the seal keeps it
// (release.mjs seal --stop "Stop 2"). The audit and the release both read that one record. A pending beat waits
// past the release only on one of the plan's deferral lines, for a stop that comes after the release's in the
// plan's own order. Nothing here comes from the beat map's free text.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Only this file is the approved plan. It lives outside the repo, and nothing here ever writes to it. Only the
// tests point elsewhere, at their sample plan, through test/direction/fixtures/sample-plan.mjs, which game.mjs
// loads with --import. The gate's and the release's own commands never load that.
export const approvedPlan = {
    name: 'PLAN-APPROVED.md',
    file: join(homedir(), 'ai-runs/aetherwild-direction-2026-12-14/PLAN-APPROVED.md')
};

// B9, "What the owner decides, and when": one row per stop, in the plan's order. "Now" is the approval itself.
const TABLE = '| When | What the owner does |';
// B5's list of what follows the first stretch. An item whose bold label opens with a stop defers to that stop.
const REST = '#### Then the rest, in play order';
// A beat-map stop cites its plan line at the end: "Preview sitting 2 (PLAN-APPROVED.md:423)".
const CITED = /^(.+?) \(PLAN-APPROVED\.md:([1-9]\d{0,5})\)$/;

// The plan's own rules for the first stretch's rough stop: "stand-ins marked, and temporary voices"
// (PLAN-APPROVED.md, B4 "#### Stop 2"). The Game Director, 17 Dec, about 4:14 PM: at Stop 2 temporary takes
// pass only when marked as stand-ins, and open noticeable rough spots are listed, not blocking. At Stop 3 and
// later, fully strict.
const ROUGH = 'Stop 2';

function only(lines, line) {
    const at = lines.indexOf(line);
    if (at < 0 || lines.indexOf(line, at + 1) >= 0) throw new Error(`expected one line "${line}"`);
    return at;
}

// The stops in order, and the deferral lines by line number. Anything the plan doesn't say plainly fails closed.
export function readPlan(file = approvedPlan.file) {
    const lines = readFileSync(file, 'utf8').split('\n');
    const table = only(lines, TABLE);
    if (!/^\|(?: ?-+ ?\|)+$/.test(lines[table + 1] ?? '')) throw new Error('the stops table has no header rule');
    const order = [];
    for (const line of lines.slice(table + 2)) {
        if (!line.startsWith('|')) break;
        const when = line.split('|')[1].trim();
        const sittings = /^Preview sittings? (\d+)(?: and (\d+))?$/.exec(when);
        if (/^Stop \d+$/.test(when)) order.push(when);
        else if (sittings) order.push(...sittings.slice(1).filter(Boolean).map(n => 'Preview sitting ' + n));
        else if (when !== 'Now') throw new Error(`unknown row "${when}" in the stops table`);
    }
    if (!order.length || new Set(order).size !== order.length) throw new Error('the stops table names no stops, or one twice');
    const deferrals = new Map();
    for (let at = only(lines, REST) + 1; lines[at]?.startsWith('- '); at++) {
        const label = /^- \*\*([^*]+)\.\*\* /.exec(lines[at])?.[1];
        const stop = order.find(name => label === name || label?.startsWith(name + ', '));
        if (!stop) continue;
        // "Preview sitting 1, after Stop 3" must agree with the table's order.
        const after = /^, after (.+)$/.exec(label.slice(stop.length));
        if (label !== stop && !(after && order.indexOf(after[1]) >= 0 && order.indexOf(after[1]) < order.indexOf(stop))) {
            throw new Error(`line ${at + 1} ("${label}") disagrees with the stops table`);
        }
        deferrals.set(at + 1, { label, stop });
    }
    if (!deferrals.size) throw new Error('no deferral lines under "' + REST + '"');
    return { order, deferrals };
}

// The release's scope for a stop name, or null after a problem. Without a stop nothing reads the plan.
export function scopeFor(stop, problem) {
    let plan;
    try { plan = readPlan(); }
    catch (error) {
        problem(`can't read the release stops from ${approvedPlan.file}: ${error.message}`);
        return null;
    }
    const { order, deferrals } = plan;
    if (typeof stop !== 'string' || !order.includes(stop)) {
        problem(`unknown release stop ${JSON.stringify(stop) ?? 'undefined'}; the plan names ${order.join(', ')}`);
        return null;
    }
    const lines = [...deferrals.keys()].join(', ');
    // A deferral for the receipt, or the reason the beat still blocks. The row has already passed every
    // other rule for a pending beat.
    function defer(row) {
        const [, words, at] = CITED.exec(row.stop) ?? [];
        if (!words) return `its stop cites no ${approvedPlan.name} line`;
        const line = deferrals.get(Number(at));
        if (!line) return `${approvedPlan.name}:${at} is not one of the plan's deferral lines (${lines})`;
        if (words !== line.label) return `its stop "${words}" is not the stop on ${approvedPlan.name}:${at} ("${line.label}")`;
        if (order.indexOf(line.stop) <= order.indexOf(stop)) return `${line.stop} does not come after this release's ${stop}`;
        return { beat: row.id, scene: row.scene, stop: line.label, line: Number(at) };
    }
    return { stop, defer, standIns: stop === ROUGH, roughSpots: stop === ROUGH };
}
