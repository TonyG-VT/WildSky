// What the proof samples outside the browser while a run plays, each into its own NDJSON file in the run's
// folder, every line stamped with the wall clock (ms) so it lines up with the page's frames:
//   gpu.ndjson       the GPU time macOS counts for the browser's graphics process (the kit's method, BOC-71:
//                    macos/gpuproc.py, IOKit AGXDeviceUserClient accumulatedGPUTime), 20 times a second
//   gpustat.ndjson   the whole graphics chip's utilisation (macos/gpustat.py), 4 times a second
//   memory.ndjson    the physical footprint (Activity Monitor's Memory) of every process the browser is
//                    responsible for (macos/footprint.py), every 10 seconds
//   load.ndjson      `sysctl -n vm.loadavg`, and every process's GPU time (gpuproc.py list), every 30 seconds
// None needs a password or a permission. The scripts are the paused test kit's own (kit/harness/node/macos/).
import { spawn, execFileSync } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PY = '/opt/homebrew/bin/python3';
const MAC = join(HERE, 'macos');

function child(args, file) {
    const out = createWriteStream(file, { flags: 'a' });
    const p = spawn(PY, ['-I', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout.pipe(out);
    let err = '';
    p.stderr.on('data', (d) => { err += d.toString(); });
    return { p, out, err: () => err };
}

export function loadavg() {
    try {
        const s = execFileSync('/usr/sbin/sysctl', ['-n', 'vm.loadavg'], { encoding: 'utf8' });
        return s.replace(/[{}]/g, '').trim().split(/\s+/).map(Number);
    } catch {
        return null;
    }
}

export function gpuList() {
    try {
        return JSON.parse(execFileSync(PY, ['-I', join(MAC, 'gpuproc.py'), 'list'], { encoding: 'utf8' }));
    } catch {
        return null;
    }
}

export function responsibleFor(pid) {
    try {
        return JSON.parse(execFileSync(PY, ['-I', join(MAC, 'footprint.py'), 'list', '--responsible', String(pid)], { encoding: 'utf8' }));
    } catch {
        return [];
    }
}

export function findProcs(text) {
    try {
        return JSON.parse(execFileSync(PY, ['-I', join(MAC, 'footprint.py'), 'find', '--name', text], { encoding: 'utf8' }));
    } catch {
        return [];
    }
}

/**
 * Starts the samplers. gpuPids: the browser's graphics process(es); memory: { procs: () => [{ pid, type }] }.
 * Returns { stop() }.
 */
export function startSamplers(dir, { gpuPids, memory }) {
    const kids = [];
    if (gpuPids && gpuPids.length) {
        kids.push(child([join(MAC, 'gpuproc.py'), 'watch', '--hz', '20', ...gpuPids.flatMap((p) => ['--pid', String(p)])], join(dir, 'gpu.ndjson')));
    }
    kids.push(child([join(MAC, 'gpustat.py'), '--hz', '4', '--seconds', '0'], join(dir, 'gpustat.ndjson')));
    // memory: every 10 s, the footprint of each process memory.procs() names ([{ pid, type }], listed again each time)
    let memTimer = null;
    let memFile = null;
    if (memory) {
        memFile = createWriteStream(join(dir, 'memory.ndjson'), { flags: 'a' });
        const sampleMem = () => {
            let procs = [];
            try { procs = memory.procs(); } catch { procs = []; }
            if (!procs.length) { memFile.write(JSON.stringify({ t: Date.now(), procs: [] }) + '\n'); return; }
            let got = {};
            try { got = JSON.parse(execFileSync(PY, ['-I', join(MAC, 'footprint.py'), 'sample', ...procs.map((p) => String(p.pid))], { encoding: 'utf8' })); } catch { got = {}; }
            memFile.write(JSON.stringify({ t: Date.now(), procs: procs.map((p) => ({ ...p, ...(got[String(p.pid)] || {}) })) }) + '\n');
        };
        sampleMem();
        memTimer = setInterval(sampleMem, 10000);
    }
    const loadFile = createWriteStream(join(dir, 'load.ndjson'), { flags: 'a' });
    const sampleLoad = () => loadFile.write(JSON.stringify({ t: Date.now(), loadavg: loadavg(), gpu_procs: (gpuList() || []).filter((e) => e.ns > 1e8).map((e) => [e.pid, e.name, e.ns]) }) + '\n');
    sampleLoad();
    const timer = setInterval(sampleLoad, 30000);
    return {
        stop: async () => {
            clearInterval(timer);
            if (memTimer) clearInterval(memTimer);
            if (memFile) memFile.end();
            sampleLoad();
            for (const k of kids) k.p.kill('SIGTERM');
            await Promise.all(kids.map((k) => new Promise((r) => { if (k.p.exitCode !== null) r(); else k.p.once('exit', r); setTimeout(r, 3000); })));
            for (const k of kids) k.out.end();
            loadFile.end();
            return kids.map((k) => k.err()).filter(Boolean);
        }
    };
}

/** Power source and energy mode, the displays, for the record (performance.md: conditions). */
export function conditions() {
    const run = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8' }); } catch { return ''; } };
    const batt = run('/usr/bin/pmset', ['-g', 'batt']).split('\n')[0] || '';
    const pm = run('/usr/bin/pmset', ['-g']);
    const powermode = (pm.match(/powermode\s+(\d+)/) || [])[1] || null;
    const lowpower = (pm.match(/lowpowermode\s+(\d+)/) || [])[1] || null;
    const disp = run('/usr/sbin/system_profiler', ['SPDisplaysDataType']);
    const displays = [...disp.matchAll(/Resolution: ([^\n]+)\n[\s\S]*?UI Looks like: ([^\n]+)/g)].map((m) => ({ resolution: m[1].trim(), looks_like: m[2].trim() }));
    return { power: batt.replace(/^Now drawing from /, '').replace(/'/g, '').trim(), powermode, lowpowermode: lowpower, displays, loadavg: loadavg() };
}
