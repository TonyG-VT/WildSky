#!/usr/bin/env node
// The offline check for an offline copy of a web game (a folder that plays with no network): it starts
// the copy's OWN server as its own process, the way a double-click on the copy's start script would,
// talks to the port only once that server has said it holds it and answered with this copy's identity
// (so it never checks somebody else's server), then opens the game in a fresh headless Chromium that
// lets requests to that server through and blocks and counts every other address. It passes when the
// ready test turns true, there are no page errors and no game errors, the optional --then walk finds
// nothing, and nothing outside the copy was asked for. One line out, exit 0 or 1.
//
//   node offline-check.mjs --copy DIR --port PORT --ready EXPR [--errors EXPR] [--then EXPR]
//                          [--path /index.html] [--seconds 2] [--playwright DIR]
// The copy must hold site/ (with index.html) and serve-static.mjs (this skill's server, copied in beside it).
// Exit codes: 0 passed, 1 failed, 2 couldn't run.
//
// From Riverheart's tools/package/check.mjs (2026-11-25; proven there by its unit tests only), made general
// on 2026-11-26 for the playcanvas-web skill: the chapter jumps became --then, the identity route and the
// server's name became this skill's serve-static.mjs and its --identity.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { firstVisit } from './first-visit.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IDENTITY_PATH = '/__identity';

function ask(url) {
    return new Promise((resolve) => {
        const req = http.get(url, { timeout: 1000 }, (res) => {
            let body = '';
            res.setEncoding('utf8');
            res.on('data', (d) => { body += d; });
            res.on('end', () => resolve(res.statusCode === 200 ? body : null));
        });
        req.on('timeout', () => req.destroy());
        req.on('error', () => resolve(null));
    });
}

export async function checkCopy(o) {
    const copy = fs.realpathSync(o.copy);
    const origin = `http://127.0.0.1:${o.port}`;
    const problems = [];
    const identity = `offline-copy ${copy}`;
    const serverFile = path.join(copy, 'serve-static.mjs');
    if (!fs.existsSync(serverFile)) return { ok: false, problems: [`${copy} has no serve-static.mjs`] };
    if (!fs.existsSync(path.join(copy, 'site', 'index.html'))) return { ok: false, problems: [`${copy} has no site/index.html`] };
    const server = spawn(process.execPath, [serverFile, '--dir', path.join(copy, 'site'), '--port', String(o.port), '--identity', identity, '--identity-path', IDENTITY_PATH], { cwd: copy, stdio: ['ignore', 'pipe', 'pipe'] });
    let exitCode = null, said = '';
    server.on('exit', (code) => { exitCode = code; });
    server.stdout.on('data', (d) => { said += d; });
    server.stderr.on('data', (d) => { said += d; });
    let visit = null;
    try {
        const listening = () => said.includes('Serving ');
        for (let i = 0; i < 100 && exitCode === null && !listening(); i++) await sleep(100);
        if (!listening()) {
            problems.push(exitCode === 3 ? `port ${o.port} is in use, so the copy's server couldn't start` : `the copy's server didn't start (${said.trim().split('\n').pop() || 'no output'})`);
        }
        else if ((await ask(`${origin}${IDENTITY_PATH}`)) !== identity) problems.push(`the server on port ${o.port} didn't answer as this copy`);
        else visit = await firstVisit({ url: `${origin}${o.path ?? '/index.html'}`, ready: o.ready, errors: o.errors, then: o.then, seconds: o.seconds ?? 2, blockOutside: true, size: o.size ?? '1440x900', playwright: o.playwright });
        if (visit && !visit.ready) problems.push("the game didn't get ready");
        if (visit?.pageErrors.length) problems.push(`the page threw ${visit.pageErrors.length} errors, the first: ${visit.pageErrors[0]}`);
        if (visit?.gameErrors.length) problems.push(`the game listed ${visit.gameErrors.length} errors, the first: ${visit.gameErrors[0]}`);
        if (visit?.thenProblems?.length) problems.push(`the walk found ${visit.thenProblems.length} problems, the first: ${visit.thenProblems[0]}`);
        if (visit?.outside.length) problems.push(`it asked for ${visit.outside.length} addresses outside the copy, the first ${visit.outside[0]}`);
    } catch (err) {
        problems.push(`the check hit a problem: ${String(err.message).split('\n')[0]}`);
    } finally {
        if (exitCode === null) {
            server.kill('SIGTERM');
            for (let i = 0; i < 25 && exitCode === null; i++) await sleep(100);
        }
    }
    return { ok: problems.length === 0, problems, copy, origin, serverPid: server.pid, serverStopped: exitCode !== null, readyMs: visit?.readyMs ?? null, graphicsPath: visit?.graphicsPath ?? null, outside: visit?.outside ?? [] };
}

const runByItself = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
if (runByItself) {
    const a = {};
    const argv = process.argv.slice(2);
    for (let i = 0; i < argv.length; i += 2) a[String(argv[i]).replace(/^--/, '')] = argv[i + 1];
    if (!a.copy || !/^\d+$/.test(a.port ?? '') || !a.ready) {
        console.error('usage: node offline-check.mjs --copy DIR --port PORT --ready EXPR [--errors EXPR] [--then EXPR] [--path P] [--seconds S] [--playwright DIR]');
        process.exit(2);
    }
    checkCopy({ ...a, port: Number(a.port), seconds: a.seconds ? Number(a.seconds) : 2 }).then((r) => {
        console.log(r.ok
            ? `check: OK. The offline copy in ${r.copy} started its own server on ${r.origin}, got ready in ${r.readyMs} ms on ${r.graphicsPath}, had no errors, and asked for nothing outside it.`
            : `check: FAILED. ${r.problems.join('; ')}.`);
        console.log(`(its server, pid ${r.serverPid}, ${r.serverStopped ? 'was stopped' : 'may still be running'})`);
        process.exit(r.ok ? 0 : 1);
    }, (err) => {
        console.error(`offline-check: couldn't run: ${err.message}`);
        process.exit(2);
    });
}
