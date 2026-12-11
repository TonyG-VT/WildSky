// The small map's tools share this: this checkout's own Vite dev server on 127.0.0.1 (port 5432 unless AW_PORT
// names another), and a headless Chromium with real WebGPU. The server is always one this script starts itself:
// Vite runs with --strictPort, so a port somebody else holds ends the start with an error instead of a
// connection to their server. stop() ends it by its own process id. No window ever opens on the Mac.
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VITE = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
/** The lane's Vite settings with live reloading off, so a page under check never reloads mid-run. */
const CONFIG = path.join(ROOT, 'tools', 'small-map', 'vite.config.mjs');
const ANSI = /\u001b\[[0-9;]*m/g;

/** Starts the dev server and resolves once it answers: { origin, pid, stop() }. */
export async function startServer({ port = Number(process.env.AW_PORT ?? 5432), log = () => {} } = {}) {
    const home = os.homedir();
    // ktx (the morning models' texture repack, tools/morning/browser-model.mjs) lives in ~/.local/bin
    const PATH = [path.join(home, '.local/share/fnm/aliases/default/bin'), path.join(home, '.local/bin'), '/opt/homebrew/bin', process.env.PATH ?? ''].join(':');
    const child = spawn(process.execPath, [VITE, '--config', CONFIG, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
        cwd: ROOT, env: { ...process.env, PATH, AW_PORT: String(port), NO_COLOR: '1' }, stdio: ['ignore', 'pipe', 'pipe']
    });
    let said = '';
    const origin = await new Promise((resolve, reject) => {
        const onText = (chunk) => {
            const text = String(chunk).replace(ANSI, '');
            said += text;
            log(text);
            const m = said.match(/Local:\s+(http:\/\/127\.0\.0\.1:(\d+)\/)/);
            if (m && Number(m[2]) === port) resolve(`http://127.0.0.1:${port}`);
        };
        child.stdout.on('data', onText);
        child.stderr.on('data', onText);
        child.once('exit', (code) => reject(new Error(`the dev server stopped before it answered (exit ${code}): ${said.trim().slice(-400)}`)));
        child.once('error', reject);
    });
    let stopped = false;
    const stop = () => {
        if (stopped) return;
        stopped = true;
        if (child.exitCode === null) child.kill('SIGTERM');
    };
    process.once('exit', stop);
    return { origin, pid: child.pid, stop };
}

/** Headless Chromium on the Mac's real GPU (WebGPU on Metal). `uncapped` frees the frame rate for pricing. */
export function launchChromium({ uncapped = false } = {}) {
    const args = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'];
    if (uncapped) args.push('--disable-gpu-vsync', '--disable-frame-rate-limit');
    return chromium.launch({ headless: true, channel: 'chromium', args });
}

/** Collects a page's errors: { pageErrors, consoleErrors, failed }. */
export function watchPage(page) {
    const log = { pageErrors: [], consoleErrors: [], failed: [] };
    page.on('pageerror', (e) => log.pageErrors.push(String(e?.message ?? e)));
    page.on('console', (m) => { if (m.type() === 'error') log.consoleErrors.push(m.text()); });
    page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText ?? ''}`));
    page.on('response', (r) => { if (r.status() >= 400) log.failed.push(`${r.url()} ${r.status()}`); });
    return log;
}
