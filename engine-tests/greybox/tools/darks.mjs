// darks.mjs: nothing near black (the art director's bar, item 8: "in any box of a sixteenth of the frame: at most 2%
// under 10% grey and none under 5%"). Cuts each picture into 4 x 4 boxes, reads each with the look-and-light skill's
// regions.mjs, and reports the worst box per picture. The caption box (bottom left) is left out when asked.
//
//   node engine-tests/greybox/tools/darks.mjs PICTURE... [--json OUT.json]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const jsonAt = args.indexOf('--json');
const out = jsonAt >= 0 ? args[jsonAt + 1] : null;
const pics = args.filter((a, i) => !a.startsWith('--') && (jsonAt < 0 || i !== jsonAt + 1));
const REGIONS = path.join(process.env.HOME, '.claude/skills/look-and-light/scripts/regions.mjs');
const FFPROBE = '/opt/homebrew/bin/ffprobe';
const rows = [];
for (const pic of pics) {
    const [w, h] = execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', pic]).toString().trim().split(',').map(Number);
    const regs = [];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) regs.push(`b${j}${i}:${Math.round((i * w) / 4)},${Math.round((j * h) / 4)},${Math.round(w / 4)},${Math.round(h / 4)}`);
    const res = JSON.parse(execFileSync(process.execPath, [REGIONS, pic, ...regs, '--under=10,5', '--json']).toString());
    const boxes = res.regions.map((r) => ({ box: r.name, under10: r.under['10'], under5: r.under['5'], mean: r.mean }));
    const worst = boxes.reduce((a, b) => (b.under10 > a.under10 ? b : a));
    const row = { picture: path.basename(pic), worstBox: worst.box, under10: +worst.under10.toFixed(2), under5: +Math.max(...boxes.map((b) => b.under5)).toFixed(2), meanGray: +(boxes.reduce((a, b) => a + b.mean, 0) / boxes.length).toFixed(1), pass: worst.under10 <= 2 && Math.max(...boxes.map((b) => b.under5)) === 0 };
    rows.push(row);
    console.log(`${row.pass ? 'pass' : 'FAIL'}  ${row.picture.padEnd(44)} worst box ${row.worstBox}: ${row.under10}% under 10, ${row.under5}% under 5 (mean ${row.meanGray}%)`);
}
if (out) fs.writeFileSync(out, JSON.stringify(rows, null, 1));
