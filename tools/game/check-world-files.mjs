// Check installed copies first. The two cast caches can use their studio originals.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const worldFiles = JSON.parse(readFileSync(new URL('./world-files.json', import.meta.url)));
const registry = process.env.AW_STUDIO_LIBRARY ?? resolve(homedir(), 'Code/nerdy-games/library');
const sourceOf = entry => entry.from?.startsWith('studio:')
    ? resolve(registry, '..', entry.from.slice(7)) : entry.source;

class WorldFileError extends Error {}

function problem(path, sha256, reason) {
    const entry = worldFiles.find(row => row.path === path || row.preferredPath === path);
    const source = entry ? sourceOf(entry) : 'the project checkout';
    return new WorldFileError(`${reason} world file ${path}. Expected SHA-256 ${sha256}. In a fresh copy from GitHub, run git lfs pull. In the studio, restore from ${source}. Then run npm run check:world-files.`);
}

// The server supplies the digest from its own lock and may have selected an
// external source. The inventory supplies directions, never a new server pin.
export function verifyWorldFile(installed, file, sha256) {
    const path = relative(root, installed);
    if (!file) throw problem(path, sha256, 'Missing');
    let bytes;
    try {
        bytes = readFileSync(file);
    } catch (error) {
        throw problem(path, sha256, error.code === 'ENOENT' ? 'Missing' : `Unreadable (${error.code})`);
    }
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
        throw problem(path, sha256, file === installed ? 'Wrong version of' : 'Missing or wrong source for');
    }
}

export function worldFileMessage(error) {
    if (error instanceof WorldFileError) return error.message;
    // A stream or the return-grid child can fail after a file disappears.
    const entry = worldFiles.find(row => error.message?.includes(row.path));
    if (entry) return problem(entry.path, entry.sha256, 'Cannot read').message;
}

export function checkWorldFiles(files = worldFiles) {
    const failures = [];
    for (const entry of files) {
        const { path, preferredPath, sha256 } = entry;
        // Cast priority matches world-assets.mjs. Never retry a wrong copy.
        const installed = preferredPath && existsSync(resolve(root, preferredPath))
            ? resolve(root, preferredPath) : resolve(root, path);
        const file = entry.from && !existsSync(installed) ? sourceOf(entry) : installed;
        try {
            verifyWorldFile(installed, file, sha256);
            if (file !== installed) console.log(`Missing cache ${path}. Using verified source ${file}.`);
        } catch (error) {
            if (!(error instanceof WorldFileError)) throw error;
            failures.push(error.message);
        }
    }
    return failures;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const failures = checkWorldFiles();
    for (const message of failures) console.error(message);
    if (failures.length) process.exitCode = 1;
    else console.log(`All ${worldFiles.length} world files match.`);
}
