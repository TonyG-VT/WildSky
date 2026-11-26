#!/usr/bin/env node
// A frozen build's file list: every file's path, size and SHA-256, and one fingerprint for the whole
// folder, so a check can prove it is testing exactly the files that will be shown, and nothing changed
// them since. Plain file work: no git, no browser, no packages.
//
// The fingerprint is the SHA-256 of the lines "<path> <sha256>\n", one per file, sorted by code unit.
// Two folders with the same fingerprint hold exactly the same files.
//
// Copied from Riverheart's freezer, ~/Code/nerdy-games/riverheart/tools/freeze/manifest.mjs
// (2026-11-24; it froze Builds 1 to 4), with a command line added.
//
//   node site_manifest.mjs write SITE OUT.json [--read-only]   list SITE into OUT.json; --read-only also makes
//                                                              every file r--r--r-- (folders stay writable)
//   node site_manifest.mjs verify SITE MANIFEST.json            compare SITE with MANIFEST.json (its own "site"
//                                                              part when it has one, as Riverheart's manifests do)
// Exit 0 written or matching; 1 a difference (each changed, missing or added file is printed); 2 a wrong call.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

// Plain code-unit order, the same on every machine (no locale).
const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Every file under `dir`, as sorted paths relative to it with "/" between folders. Anything that isn't a plain file or folder is refused. */
export function listFiles(dir) {
    const files = [];
    const walk = (rel) => {
        for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
            const p = rel ? `${rel}/${entry.name}` : entry.name;
            if (entry.isDirectory()) walk(p);
            else if (entry.isFile()) files.push(p);
            else throw new Error(`${p} is not a plain file or folder`);
        }
    };
    walk('');
    return files.sort(byCodeUnit);
}

/** The folder's fingerprint: the SHA-256 of its sorted "path sha256" lines, each line ending in a newline. */
export function fingerprint(files) {
    return sha256(files.map((f) => `${f.path} ${f.sha256}\n`).sort(byCodeUnit).join(''));
}

/** Every file under `dir` with its size and SHA-256, the file count, the total size and the fingerprint. */
export function describeSite(dir) {
    const files = listFiles(dir).map((p) => {
        const data = fs.readFileSync(path.join(dir, ...p.split('/')));
        return { path: p, size: data.length, sha256: sha256(data) };
    });
    return { files, fileCount: files.length, totalBytes: files.reduce((a, f) => a + f.size, 0), fingerprint: fingerprint(files) };
}

/** Checks a folder against a listing: no file changed, missing or added, the same fingerprint, and a listing that gives its own fingerprint. */
export function compareSite(expected, dir) {
    const changed = [], missing = [], added = [], problems = [];
    let actual = null;
    try {
        actual = describeSite(dir);
    } catch (err) {
        problems.push(`the folder can't be read (${err.message})`);
    }
    const listed = Array.isArray(expected?.files) ? expected.files : [];
    const manifestConsistent = listed.length > 0 && fingerprint(listed) === expected.fingerprint;
    if (actual) {
        const have = new Map(actual.files.map((f) => [f.path, f]));
        const want = new Set();
        for (const f of listed) {
            want.add(f.path);
            const a = have.get(f.path);
            if (!a) missing.push(f.path);
            else if (a.sha256 !== f.sha256 || a.size !== f.size) changed.push(f.path);
        }
        for (const p of have.keys()) if (!want.has(p)) added.push(p);
    }
    const ok = !!actual && problems.length === 0 && manifestConsistent && changed.length === 0 && missing.length === 0 && added.length === 0
        && actual.fingerprint === expected.fingerprint;
    return { ok, changed, missing, added, problems, manifestConsistent, fingerprint: actual?.fingerprint ?? null, fileCount: actual?.fileCount ?? 0 };
}

/** Makes every file under `dir` read-only (r--r--r--). Folders stay writable, so the folder can still be deleted later. */
export function makeReadOnly(dir) {
    for (const p of listFiles(dir)) fs.chmodSync(path.join(dir, ...p.split('/')), 0o444);
}

function main([cmd, site, file, ...rest]) {
    const usage = 'usage: node site_manifest.mjs write SITE OUT.json [--read-only] | verify SITE MANIFEST.json';
    if (!['write', 'verify'].includes(cmd) || !site || !file || rest.some((r) => r !== '--read-only') || (cmd === 'verify' && rest.length)) {
        console.error(usage);
        return 2;
    }
    if (!fs.existsSync(site) || !fs.statSync(site).isDirectory()) {
        console.error(`site_manifest: no such folder: ${site}`);
        return 2;
    }
    if (cmd === 'write') {
        if (rest.includes('--read-only')) makeReadOnly(site);
        const listing = { folder: path.resolve(site), madeAt: new Date().toISOString(), fingerprintRule: 'SHA-256 of the lines "<path> <sha256>\\n", one per file, sorted', ...describeSite(site) };
        fs.writeFileSync(file, `${JSON.stringify(listing, null, 2)}\n`);
        console.log(`site_manifest: ${listing.fileCount} files, ${listing.totalBytes} bytes, fingerprint ${listing.fingerprint}${rest.length ? ', files now read-only' : ''}`);
        return 0;
    }
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    const expected = manifest.site && Array.isArray(manifest.site.files) ? manifest.site : manifest;
    const r = compareSite(expected, site);
    for (const p of r.changed) console.log(`changed  ${p}`);
    for (const p of r.missing) console.log(`missing  ${p}`);
    for (const p of r.added) console.log(`added    ${p}`);
    for (const p of r.problems) console.log(`problem  ${p}`);
    if (!r.manifestConsistent) console.log("problem  the manifest's own file list doesn't give its fingerprint");
    console.log(r.ok ? `site_manifest: matches, ${r.fileCount} files, fingerprint ${r.fingerprint}` : `site_manifest: DIFFERENT (${r.changed.length} changed, ${r.missing.length} missing, ${r.added.length} added)`);
    return r.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    process.exitCode = main(process.argv.slice(2));
}
