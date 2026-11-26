#!/usr/bin/env node
// Serves a built folder to Playwright's Chromium with no server and no port: Playwright answers every
// request to http://localhost/ from the folder itself (context.route), and records each file the page
// asked for that isn't there (a 404), every page error and console error, and any request that left
// for another address. http://localhost counts as a secure page, so WebGPU, IndexedDB and the other
// secure-only features behave as on a real https link, and any number of checks can run at once
// without fighting over ports.
//
// Made general from Riverheart's openBuilt() in ~/Code/nerdy-games/riverheart/tools/build/page.mjs
// (2026-11-25; its walk, freezer smoke run and 75 browser tests ran this way on Builds 1 to 4).
//
// As a module:
//   import { openDir } from '.../build-checks/scripts/serve_dir.mjs';
//   const site = await openDir({ dir: 'dist' });            // width, height, channel, headless, args, playwright
//   const page = await site.open('/index.html?fresh=1', { waitFor: '() => window.__game?.ready === true' });
//   ... site.missing, site.pageErrors, site.consoleErrors, site.external ...
//   await site.close();
//
// From the shell (run from a folder whose node_modules has playwright, or pass --playwright DIR):
//   node serve_dir.mjs DIR [--path "/index.html?a=1"] [--wait "JS expression"] [--timeout 60]
//                          [--size 1920x1080] [--hold 0] [--shot FILE.png] [--json FILE] [--headed]
// --wait: a JS expression the page must make true (for example "window.__game?.ready === true").
// --hold: seconds to keep the page open after it loads (or after the wait), before the picture.
// Exit 0 when the page loaded (and the wait came true) with no missing file and no page error;
// 1 otherwise; 2 for a wrong call.
import { existsSync, statSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadPlaywright, takePlaywrightArg } from './pw.mjs';

export const ORIGIN = 'http://localhost';
const TYPES = {
    '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
    '.map': 'application/json', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
    '.avif': 'image/avif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.ktx2': 'image/ktx2', '.basis': 'application/octet-stream',
    '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
    '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf'
};

/** The file a request asks for, inside `root`, or null when it points outside it. A folder means its index.html. */
export function fileFor(root, url) {
    let pathname;
    try {
        pathname = decodeURIComponent(new URL(url).pathname);
    } catch {
        return null;
    }
    const file = normalize(join(root, pathname));
    if (file !== root && !file.startsWith(root.endsWith(sep) ? root : root + sep)) return null;
    if (existsSync(file) && statSync(file).isDirectory()) return join(file, 'index.html');
    return file;
}

/**
 * A wait for page.waitForFunction: a function, or a JS expression in a string. A string holding a whole
 * function ("() => window.x") is called, because Playwright would read it as an expression that is
 * already true (a function is truthy) and stop waiting at once.
 */
export function asWait(w) {
    if (typeof w !== 'string') return w;
    return /^\s*(async\s+)?(function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/.test(w) ? `(${w})()` : w;
}

export async function openDir({ dir, width = 1920, height = 1080, headless = true, channel = 'chromium', args = [], playwright } = {}) {
    const root = resolve(dir);
    if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`no such folder: ${root}`);
    const { chromium } = loadPlaywright(playwright);
    const browser = await chromium.launch({ headless, channel, args });
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const missing = [], pageErrors = [], consoleErrors = [], external = [];
    let served = 0;
    await context.route(`${ORIGIN}/**`, async (route) => {
        const url = route.request().url();
        const file = fileFor(root, url);
        if (!file || !existsSync(file) || !statSync(file).isFile()) {
            missing.push(url);
            await route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
            return;
        }
        served++;
        await route.fulfill({ status: 200, contentType: TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', body: await readFile(file) });
    });
    context.on('request', (req) => {
        const url = req.url();
        if (!url.startsWith(`${ORIGIN}/`) && !url.startsWith('data:') && !url.startsWith('blob:')) external.push(url);
    });
    return {
        browser, context, root, missing, pageErrors, consoleErrors, external,
        get served() { return served; },
        /** Opens `where` (a path with its query, such as "/index.html?a=1", or just "?a=1"); waits for `waitFor` if given. */
        async open(where = '/index.html', { waitFor = null, timeout = 60_000 } = {}) {
            const page = await context.newPage();
            page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.message}`));
            page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
            const path = where.startsWith('?') || where === '' ? `/index.html${where}` : where.startsWith('/') ? where : `/${where}`;
            await page.goto(`${ORIGIN}${path}`, { waitUntil: 'load', timeout });
            if (waitFor) await page.waitForFunction(asWait(waitFor), undefined, { timeout });
            return page;
        },
        async close() {
            await context.close();
            await browser.close();
        }
    };
}

async function main(argv) {
    const [pwDir, args] = takePlaywrightArg(argv);
    const opt = (name, fallback) => {
        const i = args.indexOf(`--${name}`);
        return i >= 0 ? args[i + 1] : fallback;
    };
    const flags = new Set(['--path', '--wait', '--timeout', '--size', '--hold', '--shot', '--json']);
    const plain = args.filter((a, i) => !a.startsWith('--') && !flags.has(args[i - 1]));
    const unknown = args.filter((a) => a.startsWith('--') && !flags.has(a) && a !== '--headed');
    if (plain.length !== 1 || unknown.length) {
        console.error('usage: node serve_dir.mjs DIR [--path "/index.html?a=1"] [--wait "JS expression"] [--timeout 60] [--size 1920x1080] [--hold 0] [--shot FILE.png] [--json FILE] [--headed] [--playwright DIR]');
        return 2;
    }
    const [w, h] = String(opt('size', '1920x1080')).split('x').map(Number);
    const timeout = Number(opt('timeout', '60')) * 1000;
    const wait = opt('wait');
    const result = { dir: resolve(plain[0]), path: opt('path', '/index.html'), loaded: false, waited: wait ? false : null };
    let site;
    try {
        site = await openDir({ dir: plain[0], width: w, height: h, headless: !args.includes('--headed'), playwright: pwDir });
        const page = await site.open(result.path, { timeout });
        result.loaded = true;
        if (wait) {
            await page.waitForFunction(asWait(wait), undefined, { timeout }).then(() => { result.waited = true; }, (e) => { result.waitError = e.message.split('\n')[0]; });
        }
        const hold = Number(opt('hold', '0'));
        if (hold > 0) await page.waitForTimeout(hold * 1000);
        const shot = opt('shot');
        if (shot) {
            await page.screenshot({ path: shot });
            result.picture = resolve(shot);
        }
        result.title = await page.title();
    } catch (e) {
        result.error = e.message.split('\n')[0];
    }
    if (site) {
        Object.assign(result, { served: site.served, missing: site.missing, pageErrors: site.pageErrors, consoleErrors: site.consoleErrors, external: site.external });
        await site.close();
    }
    const ok = result.loaded && result.waited !== false && !result.error && (result.missing?.length ?? 0) === 0 && (result.pageErrors?.length ?? 0) === 0;
    result.ok = ok;
    const text = JSON.stringify(result, null, 1);
    if (opt('json')) await writeFile(opt('json'), `${text}\n`);
    console.log(text);
    return ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    process.exitCode = await main(process.argv.slice(2));
}
