#!/usr/bin/env node
// Lists, or empties, the macOS Metal shader cache that one app's GPU helper keeps, so the next run of a
// web game builds every shader from scratch, as on a player's first visit. Chrome's own shader cache is
// a separate thing: turn it off with Chromium's --disable-gpu-shader-disk-cache and a new profile. Both
// are needed for a cold start; either one alone leaves compiled shaders behind.
//
// It touches only three named folders (com.apple.metal, com.apple.metalfe, com.apple.gpuarchiver)
// inside <user cache>/<helper id>, where <user cache> is `getconf DARWIN_USER_CACHE_DIR`, and only after
// checking that each path has that exact shape and is a plain folder, not a link.
//
//   node metal-cache.mjs                         lists what the cache holds (changes nothing)
//   node metal-cache.mjs --empty                 empties it
//   node metal-cache.mjs --helper ID             another app's helper (default com.google.chrome.for.testing.helper,
//                                                the GPU helper of Playwright's Chromium)
//   node metal-cache.mjs --selftest              proves the checks and the emptying on a made-up folder in the
//                                                system's temp folder; prints "selftest passed"
//
// The cache is shared by every Playwright Chromium on this Mac, so emptying it makes other jobs' next
// runs cold too. Empty it only for a cold-start measurement.
//
// From Riverheart's tools/perf/shader-cache.mjs (2026-11-24, used by all 7 of its speed probe runs,
// which emptied 5.4 to 253.4 MB each), made a command with a dry run, a --helper option and a self-test
// on 2026-11-26 for the playcanvas-web skill.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULT_HELPER = 'com.google.chrome.for.testing.helper';
export const METAL_FOLDERS = ['com.apple.metal', 'com.apple.metalfe', 'com.apple.gpuarchiver'];
// What `getconf DARWIN_USER_CACHE_DIR` gives on macOS once /var is followed to /private/var.
const USER_CACHE_SHAPE = /^\/private\/var\/folders\/[^/]+\/[^/]+\/C$/;
const HELPER_SHAPE = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;

export const userCacheDir = () => execFileSync('getconf', ['DARWIN_USER_CACHE_DIR'], { encoding: 'utf8' }).trim();

export function folderSize(dir) {
    let bytes = 0, files = 0;
    const walk = (p) => {
        const st = fs.lstatSync(p);
        if (st.isDirectory()) for (const name of fs.readdirSync(p)) walk(path.join(p, name));
        else { bytes += st.size; files++; }
    };
    walk(dir);
    return { bytes, files };
}

/** The Metal cache folders that exist, after the safety checks. Throws, removing nothing, when a check fails. */
export function metalCacheFolders({ userCache = userCacheDir(), helperId = DEFAULT_HELPER, anyRoot = false } = {}) {
    if (!HELPER_SHAPE.test(helperId)) throw new Error(`"${helperId}" doesn't look like an app id`);
    if (!path.isAbsolute(userCache)) throw new Error(`the user cache folder "${userCache}" is not an absolute path`);
    const cache = fs.realpathSync(userCache);
    if (!anyRoot && !USER_CACHE_SHAPE.test(cache)) throw new Error(`${cache} doesn't look like this user's cache folder (/private/var/folders/../../C)`);
    const helper = path.join(cache, helperId);
    if (!fs.existsSync(helper)) return { helper, folders: [] };
    const helperStat = fs.lstatSync(helper);
    if (helperStat.isSymbolicLink() || !helperStat.isDirectory()) throw new Error(`${helper} is not a plain folder`);
    if (fs.realpathSync(helper) !== helper || path.dirname(helper) !== cache) throw new Error(`${helper} is not inside ${cache}`);
    const folders = [];
    for (const name of METAL_FOLDERS) {
        const folder = path.join(helper, name);
        let st;
        try {
            st = fs.lstatSync(folder);
        } catch {
            continue;
        }
        if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(`${folder} is not a plain folder`);
        folders.push(folder);
    }
    return { helper, folders };
}

/** Lists (empty: false) or removes (empty: true) the folders. Returns { helper, folders, bytes, files, removed }. */
export function metalCache({ empty = false, ...where } = {}) {
    if (process.platform !== 'darwin' && !where.anyRoot) return { helper: null, folders: [], bytes: 0, files: 0, removed: false, skipped: 'this is not macOS' };
    const { helper, folders } = metalCacheFolders(where);
    let bytes = 0, files = 0;
    for (const folder of folders) {
        const s = folderSize(folder);
        bytes += s.bytes;
        files += s.files;
        if (empty) fs.rmSync(folder, { recursive: true, force: true });
    }
    return { helper, folders, bytes, files, removed: empty };
}

function selftest() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'metal-cache-selftest-'));
    const fail = (why) => { console.error(`selftest FAILED: ${why}`); process.exit(1); };
    try {
        const helper = path.join(root, 'app.helper');
        for (const name of [...METAL_FOLDERS, 'keep-me']) {
            fs.mkdirSync(path.join(helper, name, 'sub'), { recursive: true });
            fs.writeFileSync(path.join(helper, name, 'sub', 'x.bin'), Buffer.alloc(1000));
        }
        const listed = metalCache({ userCache: root, helperId: 'app.helper', anyRoot: true });
        if (listed.folders.length !== 3 || listed.bytes !== 3000 || listed.files !== 3) fail(`listing found ${JSON.stringify(listed)}`);
        if (!fs.existsSync(path.join(helper, 'com.apple.metal'))) fail('listing removed something');
        const emptied = metalCache({ userCache: root, helperId: 'app.helper', anyRoot: true, empty: true });
        if (!emptied.removed || METAL_FOLDERS.some((n) => fs.existsSync(path.join(helper, n)))) fail('emptying left a Metal folder');
        if (!fs.existsSync(path.join(helper, 'keep-me', 'sub', 'x.bin'))) fail('emptying touched a folder it should not');
        // a link in place of a Metal folder is refused, and nothing is removed
        const target = path.join(root, 'elsewhere');
        fs.mkdirSync(target);
        fs.writeFileSync(path.join(target, 'precious'), 'x');
        fs.symlinkSync(target, path.join(helper, 'com.apple.metal'));
        let refused = false;
        try { metalCache({ userCache: root, helperId: 'app.helper', anyRoot: true, empty: true }); } catch { refused = true; }
        if (!refused || !fs.existsSync(path.join(target, 'precious'))) fail('a linked Metal folder was not refused');
        // a cache folder of the wrong shape is refused without anyRoot
        let shape = false;
        try { metalCacheFolders({ userCache: root, helperId: 'app.helper' }); } catch { shape = true; }
        if (!shape) fail('a cache folder of the wrong shape was accepted');
        let badId = false;
        try { metalCacheFolders({ userCache: root, helperId: '../x', anyRoot: true }); } catch { badId = true; }
        if (!badId) fail('a helper id with a path in it was accepted');
        console.log('selftest passed');
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
}

const runByItself = (() => {
    try {
        return !!process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;
    } catch {
        return false;
    }
})();

if (runByItself) {
    const args = process.argv.slice(2);
    if (args.includes('--selftest')) selftest();
    else {
        const at = args.indexOf('--helper');
        const helperId = at >= 0 ? args[at + 1] : DEFAULT_HELPER;
        try {
            const r = metalCache({ helperId, empty: args.includes('--empty') });
            if (r.skipped) console.log(`nothing done: ${r.skipped}`);
            else console.log(`${r.removed ? 'emptied' : 'holds'}: ${r.folders.length} folders, ${r.files} files, ${r.bytes} bytes, in ${r.helper}`);
        } catch (err) {
            console.error(`metal-cache: refused, nothing removed: ${err.message}`);
            process.exit(1);
        }
    }
}
