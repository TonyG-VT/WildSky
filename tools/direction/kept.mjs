// The kept check. A standard counts as kept at Stop 1 only on the owner's own words, cited with their
// time and the file that holds them. Every other standard is marked "pending owner". Study cards must
// exist too. A path starts at the home folder (~/...) or at the game's own folder.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const text = value => typeof value === 'string' && value.trim().length > 0;
const locate = path => path.startsWith('~/') ? join(homedir(), path.slice(2)) : path;

// An entry in the owner's log is one line: `- 16 Dec, about 1:58 PM (what was asked): "the answer" (a remark)`.
// It opens with its own time: a date and a clock time. A heading is never an entry, however far it's indented.
const TIME = String.raw`\d{1,2} \p{L}+(?:/\d{1,2} \p{L}+)?, (?:about )?\d{1,2}(?::\d\d){0,2} [AP]M`;
// What was asked can hold quotation marks too, so the answer opens at the first `: "` outside brackets.
const BRACKETS = String.raw`\((?:[^()]|\([^()]*\))*\)`;
const ENTRY = new RegExp(`^\\s*- (${TIME})(?:[^"()]|${BRACKETS})*?: "(.*)`, 'u');
// The answer runs to its own closing mark. A mark after a space and before a word opens a quotation inside the
// answer instead, as in: by "fix the late press."
const ANSWER = /^(?:[^"]|(?<=[\s(])"(?=[\p{L}\p{N}])[^"]*")*/u;
// A bracket left over after the closing mark means the quotation stood inside the question.
const AFTER = new RegExp(`^"(?:[^()]|${BRACKETS})*$`, 'u');

// Short words such as "Pass it" stand in many entries, even on one day, so the cited time must be exactly the
// one the entry opens with. Any other time on the line, such as when a film was sent, never counts.
// An AI's words never count: not what stands around the answer (a question, an option's label, a remark), and
// not a Claude's note or anything indented under it.
function quoted(log, words, time) {
    let note = Infinity;
    for (const line of log.split('\n')) {
        const indent = line.search(/\S/);
        if (indent < 0 || indent > note) continue;
        note = /^\W*Claude's note/.test(line) ? indent : Infinity;
        const [, opening, rest] = line.match(ENTRY) ?? [];
        if (opening !== time) continue;
        const [answer] = rest.match(ANSWER);
        if (AFTER.test(rest.slice(answer.length)) && answer.includes(words)) return true;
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
