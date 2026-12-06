#!/usr/bin/env node
/**
 * The words check: every word the shell shows on screen, and says when a button says itself, through the
 * natural-lines skill's two scripts (the direction, section 9 step 8: "Every word a player hears or reads
 * passes the natural-lines and slop checks"):
 * - slop-check.mjs --screen on the words as screen texts ({ "texts": [{ "id", "text" }] });
 * - natural-speech.mjs on the same words as spoken lines (a button says its word on the first tap).
 * The words are the stand-ins in src/core/words.ts, with any the story room wrote in
 * content/lines/screen.json in their place, as the page shows them.
 *
 *   node tools/game/words-check.mjs [--skills DIR]
 *
 * Exit code: 0 clean (warnings allowed), 1 a check found something, 2 could not run.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const skills = args[0] === '--skills' && args[1] ? args[1] : join(homedir(), '.claude', 'skills');
const scripts = join(skills, 'natural-lines', 'scripts');
if (!existsSync(join(scripts, 'slop-check.mjs'))) {
    console.error(`words-check: the natural-lines scripts aren't at ${scripts}`);
    process.exit(2);
}

const { STAND_IN_WORDS } = await import(join(root, 'src', 'core', 'words.ts'));
const written = {};
const content = join(root, 'content', 'lines', 'screen.json');
if (existsSync(content)) for (const t of JSON.parse(readFileSync(content, 'utf8')).texts ?? []) written[t.id] = t.text;
// {number} is filled with a number written as words; the checks read slots as a plain number
const texts = Object.entries(STAND_IN_WORDS).map(([id, text]) => ({ id, text: written[id] ?? text }));

const dir = mkdtempSync(join(tmpdir(), 'aw-words-'));
try {
    const screen = join(dir, 'screen.json');
    const spoken = join(dir, 'spoken.json');
    writeFileSync(screen, JSON.stringify({ texts }, null, 2));
    // the words a button says aloud: every word but the name, the loading line and the grown-up step's longer words
    const said = texts.filter((t) => t.id.startsWith('menu.') || t.id === 'title.start').map((t) => t.text);
    writeFileSync(spoken, JSON.stringify(said, null, 2));
    let failed = false;
    for (const [name, run] of [
        ['slop-check (screen words)', [join(scripts, 'slop-check.mjs'), '--screen', screen]],
        ['natural-speech (the words buttons say)', [join(scripts, 'natural-speech.mjs'), spoken]]
    ]) {
        console.log(`--- ${name}`);
        const done = spawnSync(process.execPath, run, { stdio: 'inherit' });
        if (done.status !== 0) failed = true;
    }
    console.log(failed ? 'words-check: FAILED' : `words-check: ok, ${texts.length} screen words`);
    process.exit(failed ? 1 : 0);
} finally {
    rmSync(dir, { recursive: true, force: true });
}
