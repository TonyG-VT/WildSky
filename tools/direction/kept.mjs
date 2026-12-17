// The kept check. A standard counts as kept at Stop 1 only on the owner's own words, cited with their
// time and the file that holds them. Every other standard is marked "pending owner". Study cards must
// exist too. A path starts at the home folder (~/...) or at the game's own folder.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const text = value => typeof value === 'string' && value.trim().length > 0;
const locate = path => path.startsWith('~/') ? join(homedir(), path.slice(2)) : path;

// A part of a time counts only whole. "6 Dec" is not in "16 Dec", and "8 PM" is not in "1:58 PM". So no letter
// or digit may touch the part, and neither may a colon with a digit on its other side.
function whole(line, part) {
    const plain = part.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
    return new RegExp(`(?<![\\p{L}\\p{N}]|\\d:)${plain}(?![\\p{L}\\p{N}]|:\\d)`, 'u').test(line);
}

// Short words such as "Pass it" stand in many entries, so the time must match too: every part of it,
// whole, on the words' own line. A heading never supplies a part, because its time belongs to many lines.
// An AI's words never count: not a Claude's note or anything indented under it, and not the question
// the owner answered, which often says "pass it" itself. In `time (question): "answer"` only the answer does.
function quoted(log, words, time) {
    let note = Infinity;
    for (const line of log.split('\n')) {
        const indent = line.search(/\S/);
        if (indent < 0 || indent > note) continue;
        note = /^\W*Claude's note/.test(line) ? indent : Infinity;
        if (line.startsWith('#') || note < Infinity || /^\W*Question:/.test(line)) continue;
        const said = line.replace(/^.*\)(, \w+)?: "|^[^"]*: "/, '');
        if (said.includes(words) && time.split(', ').every(part => whole(line, part))) return true;
    }
    return false;
}

function cited(id, citation, problem) {
    const gaps = ['words', 'time', 'file'].filter(key => !text(citation?.[key]));
    if (gaps.length) return problem(`Stop 1 kept ${id} has no citation (missing: ${gaps.join(', ')})`);
    const { words, time, file } = citation;
    let log;
    try { log = readFileSync(locate(file), 'utf8'); }
    catch { return problem(`Stop 1 kept ${id} cites ${file}, which is missing or can't be read`); }
    if (!quoted(log, words, time)) problem(`Stop 1 kept ${id} cites "${words}" (${time}), which is not in ${file}`);
}

export function keptOrPending(kept, rows, problem) {
    for (const [id, row] of rows) {
        for (const card of [row.studyCards].flat().filter(text)) {
            if (!existsSync(locate(card))) problem(`standard ${id} study card is missing: ${card}`);
        }
        const status = kept.includes(id) ? 'kept' : 'pending owner';
        if (row.status !== status) problem(`standard ${id} must be marked "${status}", not ${JSON.stringify(row.status)}`);
        else if (status === 'kept') cited(id, row.citation, problem);
    }
}
