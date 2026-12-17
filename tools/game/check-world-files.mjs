// Check the installed copies, even when this Mac has the original files too.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const worldFiles = JSON.parse(readFileSync(new URL('./world-files.json', import.meta.url)));

class WorldFileError extends Error {}

function problem(path, sha256, reason) {
    const entry = worldFiles.find(row => row.path === path || row.preferredPath === path);
    const source = entry?.source ?? 'the project checkout';
    return new WorldFileError(`${reason} world file ${path}. Expected SHA-256 ${sha256}. Restore from ${source}. Run npm run check:world-files.`);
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
    for (const { path, preferredPath, sha256 } of files) {
        // For the cast, the greybox copy wins over the morning cache.
        const installed = preferredPath && existsSync(resolve(root, preferredPath))
            ? resolve(root, preferredPath) : resolve(root, path);
        try {
            verifyWorldFile(installed, installed, sha256);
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
    else console.log(`All ${worldFiles.length} installed world files match.`);
}
