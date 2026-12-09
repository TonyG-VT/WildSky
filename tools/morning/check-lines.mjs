// Self-check for the actual words used by both visits. Leave the independent reading to the lead.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { speakAmounts } from '../../src/game/morning/narration.ts';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
const out = resolve(process.argv[2] ?? 'local/morning-self-check/words');
mkdirSync(out, { recursive: true });
const words = JSON.parse(readFileSync('src/game/morning/lines.json'));
const entries = [];
const rounds = JSON.parse(readFileSync('packages/jobs/depth/data/rounds.json'));
function add(prefix, value) {
    if (typeof value === 'string') {
        if (!value.includes('{')) entries.push({ id: prefix, text: value });
        else {
            const round = rounds[prefix.slice('rounds.'.length)];
            for (const [i, equation] of [round, ...(round.variants ?? [])].entries())
                entries.push({ id: i ? prefix + '.variant-' + i : prefix, text: speakAmounts(value, equation) });
        }
    } else for (const [key, v] of Object.entries(value)) add(prefix ? prefix + '.' + key : key, v);
}
add('', words);
const all = join(out, 'lines.json'),
    plain = join(out, 'spoken-and-screen.txt'),
    names = join(out, 'names.txt');
writeFileSync(all, JSON.stringify(entries, null, 2));
writeFileSync(plain, entries.map((e) => e.text).join('\n\n') + '\n');
const roster = JSON.parse(readFileSync('content/story/names.json'));
writeFileSync(
    names,
    Object.values(roster)
        .flatMap((list) => (Array.isArray(list) ? list.map((v) => v.name).filter(Boolean) : []))
        .join('\n') + '\n',
);
for (const [skill, file, args] of [
    ['natural-lines', 'natural-speech.mjs', [all]],
    ['natural-lines', 'slop-check.mjs', ['--screen', all]],
    ['slop-detector', 'detect.mjs', ['--names', names, plain]],
]) {
    console.log('self-check', file);
    const r = spawnSync(process.execPath, [join(homedir(), '.claude/skills', skill, 'scripts', file), ...args], {
        stdio: 'inherit',
    });
    if (r.status !== 0) process.exitCode = 1;
}
