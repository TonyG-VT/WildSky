#!/usr/bin/env node
// Engine proofs 3 and 4: one table per part from the runner's results (out/proof/*.json by default).
//   node engine-tests/walkin-device/report.mjs [DIR ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const dirs = process.argv.slice(2).length ? process.argv.slice(2) : [path.join(HERE, 'out', 'proof')];
const files = dirs.flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => path.join(d, f))).sort();
const runs = files.map((f) => ({ file: path.basename(f), ...JSON.parse(fs.readFileSync(f, 'utf8')) }));
const load = (r) => (r.loadBefore ?? r.load ?? []).map((v) => Math.round(v)).join('/');

console.log('## Walk-ins (proof 3)\n');
console.log('| run | place | warm | browser | behind the cover | built after the cover (pipelines / modules) | frames | slowest | p95 / p99 | over 33.4 / 50 / 100 ms | door window slowest | load |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of runs.filter((x) => x.part === 'walkin')) {
    const s = r.route;
    console.log(`| ${r.file.replace(/-\d{13}\.json$/, '')} | ${r.place} | ${r.warm} | ${r.browser} | ${(r.behindCoverMs / 1000).toFixed(1)} s | ${r.pipelinesAfterCover} / ${r.modulesAfterCover} | ${s.frames} | ${s.max} ms | ${s.p95} / ${s.p99} | ${s.over33} / ${s.over50} / ${s.over100} | ${r.door?.max ?? '-'} ms | ${load(r)} |`);
}

console.log('\n## Lost devices, one moment each (proof 4, D1)\n');
console.log('| run | moment | browser | how it came back | loss to back | picture held | clock and places kept | chimes heard | tally = perches every frame | picture after vs before | slowest frame, 5 s after | size kept | errors |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of runs.filter((x) => x.part === 'loss')) {
    const p = r.proof;
    const held = p.held?.[0], rel = p.released?.[0];
    const kept = held && rel ? (held.game === rel.game && JSON.stringify(held.child) === JSON.stringify(rel.child) && JSON.stringify(held.followers) === JSON.stringify(rel.followers) && held.home === rel.home ? 'yes' : 'NO') : (r.back.how === 'reopened' ? 'at the save' : '-');
    const chimes = (p.chimes ?? []).map((c) => c.name.replace('chime-', '').replace('bell-ten', 'bell')).join(' ');
    const tally = r.track ? r.track.filter((t) => t[4] !== t[5]).length : null;
    const size = held && rel ? (JSON.stringify(held.size) === JSON.stringify(rel.size) ? 'yes' : 'NO') : '-';
    const cmp = r.compare ? `mean ${r.compare.meanChange}, ${r.compare.changedShare}% changed` : '-';
    const heldMs = p.recovery?.heldMs ? `${(p.recovery.heldMs / 1000).toFixed(2)} s` : '-';
    console.log(`| ${r.file.replace(/-\d{13}\.json$/, '')} | ${r.moment} | ${r.browser} | ${r.back.how} | ${(r.back.ms / 1000).toFixed(2)} s | ${heldMs} | ${kept} | ${chimes || '-'} | ${tally === null ? '-' : tally === 0 ? `yes (${r.track.length})` : `NO (${tally})`} | ${cmp} | ${r.afterRelease ? r.afterRelease.max + ' ms' : '-'} | ${size} | ${r.errors.length + (r.consoleErrors?.length ?? 0)} |`);
}

console.log('\n## Three losses in one session (proof 4, D2.1)\n');
for (const r of runs.filter((x) => x.part === 'three')) {
    console.log(`- ${r.file}: ${r.browser}, losses ${r.gapMs / 1000} s apart or more, load ${load(r)}`);
    for (const l of r.losses) {
        const back = l.cameBackByItself ? `back by itself at the save after ${(l.cameBackByItself.afterMs / 1000).toFixed(0)} s of the message` : '';
        const tryAgain = l.tryAgain ? `; a new page ${l.tryAgain.browserStillGivesAnAdapter ? `got WebGPU after ${(l.tryAgain.adapterBackAfterMs / 1000).toFixed(0)} s, Try again: ${l.tryAgain.back?.how}` : 'got no WebGPU for 4 minutes (the browser had turned its graphics off)'}` : '';
        console.log(`  - ${l.moment}: ${l.back.how} in ${(l.back.ms / 1000).toFixed(1)} s${back ? '; ' + back : ''}${tryAgain}`);
    }
    if (r.end) console.log(`  - end: ${r.end.problem ? `the plain message (${r.end.problem})` : `playing, ${r.end.moment}, ${Math.min(10, r.end.state?.home ?? 0)} home`}`);
}
