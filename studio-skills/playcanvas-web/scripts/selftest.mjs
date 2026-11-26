#!/usr/bin/env node
// Re-proves this skill's scripts after a change, offline, on made-up folders in the system's temp folder.
//
//   node selftest.mjs [--port 5397] [--playwright DIR] [--engine DIR]
//     with no options: metal-cache.mjs's own self-test and serve-static.mjs (no browser needed)
//     --playwright DIR: also offline-check.mjs (and so first-visit.mjs and page-probe.mjs) on a clean copy,
//                       a copy whose page asks for an outside address, and a copy whose walk finds a problem
//     --engine DIR:     also engine-probe.mjs on that PlayCanvas package (needs --playwright)
// Prints one line per check and "selftest passed" at the end; exit 0 when all passed, 1 when not.
// Uses one port (default 5397) on 127.0.0.1 and stops every server it starts.
//
// Written 2026-11-26 for the playcanvas-web skill.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const port = Number(opt('port') ?? 5397);
const playwright = opt('playwright');
const engine = opt('engine');
let failed = 0;
const say = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const node = (script, list, timeout = 300_000) => spawnSync(process.execPath, [path.join(HERE, script), ...list], { encoding: 'utf8', timeout });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url, headers = {}) => new Promise((resolve) => {
    http.get(url, { headers }, (res) => { let n = 0; res.on('data', (d) => { n += d.length; }); res.on('end', () => resolve({ status: res.statusCode, bytes: n, cc: res.headers['cache-control'] })); }).on('error', () => resolve({ status: 0 }));
});

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'playcanvas-web-selftest-'));
try {
    // 1. metal-cache
    const mc = node('metal-cache.mjs', ['--selftest']);
    say(mc.status === 0 && mc.stdout.includes('selftest passed'), 'metal-cache.mjs --selftest');

    // 2. serve-static
    const site = path.join(root, 'site');
    fs.mkdirSync(site);
    fs.writeFileSync(path.join(site, 'index.html'), '<!doctype html><p>hello</p>');
    fs.writeFileSync(path.join(site, 'clip.bin'), Buffer.alloc(1000, 7));
    fs.writeFileSync(path.join(root, 'secret.txt'), 'outside the site');
    const server = spawn(process.execPath, [path.join(HERE, 'serve-static.mjs'), '--dir', site, '--port', String(port), '--identity', 'selftest'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    server.stdout.on('data', (d) => { said += d; });
    for (let i = 0; i < 50 && !said.includes('Serving'); i++) await sleep(100);
    const o = `http://127.0.0.1:${port}`;
    const page = await get(`${o}/index.html`);
    say(page.status === 200 && page.cc === 'no-store', `serve-static: page 200 with no-store (${page.status}, ${page.cc})`);
    const part = await get(`${o}/clip.bin`, { Range: 'bytes=0-99' });
    say(part.status === 206 && part.bytes === 100, `serve-static: Range gives 206 and 100 bytes (${part.status}, ${part.bytes})`);
    const out = await get(`${o}/x/..%2f..%2fsecret.txt`);
    say(out.status === 403, `serve-static: a path out of the folder is refused (${out.status})`);
    const id = await new Promise((r) => http.get(`${o}/__identity`, (res) => { let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => r(b)); }).on('error', () => r('')));
    say(id === 'selftest', 'serve-static: identity path answers');
    const busy = node('serve-static.mjs', ['--dir', site, '--port', String(port)], 10_000);
    say(busy.status === 3, `serve-static: a second server on the port exits 3 (${busy.status})`);
    server.kill('SIGTERM');
    for (let i = 0; i < 30 && server.exitCode === null; i++) await sleep(100);
    say(server.exitCode !== null, 'serve-static: stopped by its pid');

    // 3. offline-check (first-visit, page-probe) with a browser
    if (playwright) {
        const makeCopy = (name, body) => {
            const copy = path.join(root, name);
            fs.mkdirSync(path.join(copy, 'site'), { recursive: true });
            fs.copyFileSync(path.join(HERE, 'serve-static.mjs'), path.join(copy, 'serve-static.mjs'));
            fs.writeFileSync(path.join(copy, 'site', 'index.html'), `<!doctype html><body><script>${body}</script></body>`);
            return copy;
        };
        const clean = makeCopy('clean', 'window.errs = []; requestAnimationFrame(() => { window.ready = true; });');
        const leaky = makeCopy('leaky', "window.errs = []; fetch('https://example.invalid/x.woff2').catch(() => {}).finally(() => { window.ready = true; });");
        const base = ['--port', String(port), '--ready', 'window.ready === true', '--errors', 'window.errs', '--seconds', '1', '--playwright', playwright];
        const a = node('offline-check.mjs', ['--copy', clean, ...base]);
        say(a.status === 0 && a.stdout.includes('check: OK'), 'offline-check: a clean copy passes');
        const b = node('offline-check.mjs', ['--copy', leaky, ...base]);
        say(b.status === 1 && b.stdout.includes('outside the copy'), 'offline-check: an outside request fails it');
        const c = node('offline-check.mjs', ['--copy', clean, ...base, '--then', '["planted problem"]']);
        say(c.status === 1 && c.stdout.includes('planted problem'), 'offline-check: a problem from --then fails it');
        if (engine) {
            const e = node('engine-probe.mjs', ['--engine', engine, '--playwright', playwright, '--seconds', '1'], 600_000);
            say(e.status === 0, `engine-probe: every pair drew on the path asked${e.status === 0 ? '' : `\n${e.stdout}${e.stderr}`}`);
        }
    } else console.log('skip offline-check and engine-probe (no --playwright DIR)');
} finally {
    fs.rmSync(root, { recursive: true, force: true });
}
console.log(failed ? `selftest FAILED (${failed})` : 'selftest passed');
process.exit(failed ? 1 : 0);
