// A clean worktree contains the lock and the physics pack. Restore the large
// visual files through the studio library, using only the recorded revisions.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const game = fileURLToPath(new URL('../', import.meta.url));
const library = process.env.AW_STUDIO_LIBRARY ?? path.join(os.homedir(), 'Code/nerdy-games/library');

export function restoreBuilt() {
    const lock = JSON.parse(fs.readFileSync(path.join(game, 'library.lock.json'), 'utf8'));
    for (const [id, entry] of Object.entries(lock.entries)) {
        if (entry.files.every(f => fs.existsSync(path.join(game, f.path)))) continue;
        const record = fs.readFileSync(path.join(library, 'entries', id, 'record.json'));
        if (createHash('sha256').update(record).digest('hex') !== entry.record_sha256) {
            throw new Error(`Restore needs the locked library record for ${id}@${entry.version}`);
        }
        execFileSync(path.join(library, 'bin/library'), ['use', id, game, '--root', library], { stdio: 'inherit' });
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) restoreBuilt();
