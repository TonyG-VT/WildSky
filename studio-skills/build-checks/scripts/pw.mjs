// Finds a Playwright install to use, so the build-checks scripts need no install of their own.
// Order: --playwright DIR (or the PLAYWRIGHT_DIR environment variable), then the current folder's
// node_modules (run the script from inside a game repo that has Playwright). DIR may be the
// playwright package folder itself or a project folder with node_modules/playwright in it.
// Browsers come from ~/Library/Caches/ms-playwright, which Playwright finds by itself.
// Written for the build-checks skill, 2026-11-26.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

export function loadPlaywright(dir = process.env.PLAYWRIGHT_DIR) {
    const tries = [];
    if (dir) {
        const abs = path.resolve(dir);
        const pkg = path.join(abs, 'package.json');
        const isPackage = fs.existsSync(pkg) && JSON.parse(fs.readFileSync(pkg, 'utf8')).name === 'playwright';
        tries.push(isPackage ? path.join(abs, 'index.js') : path.join(abs, 'node_modules', 'playwright'));
    }
    tries.push('cwd');
    for (const t of tries) {
        try {
            if (t === 'cwd') return createRequire(path.join(process.cwd(), 'noop.js'))('playwright');
            return createRequire(import.meta.url)(t);
        } catch { /* try the next */ }
    }
    throw new Error('no Playwright found: run from a folder whose node_modules has playwright, or pass --playwright <that folder> (or set PLAYWRIGHT_DIR)');
}

/** Takes `--playwright DIR` out of an argument list, returning [dir or undefined, the other arguments]. */
export function takePlaywrightArg(args) {
    const rest = [];
    let dir;
    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--playwright') dir = args[++i];
        else if (args[i].startsWith('--playwright=')) dir = args[i].slice('--playwright='.length);
        else rest.push(args[i]);
    }
    return [dir, rest];
}
