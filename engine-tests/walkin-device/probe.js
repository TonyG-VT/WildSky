// Engine proofs 3 and 4: the test-only hooks, added by the runner before the page's own scripts (Playwright's
// addInitScript), never shipped in the game.
//
// 1. The salt. macOS keeps a Metal shader cache per app that outlives a fresh browser profile, so a second run
//    of the same shaders is warm. With ?salt=N every WGSL entry point gets a write to a private variable whose
//    starting value is N, so the shader text that reaches the Metal compiler is new for each N and nothing can
//    come from an earlier run's cache; the picture is unchanged. The runner picks a new N for each cold run and
//    keeps it through a self-started reload, as a real browser's cache would. ?salt=off leaves shaders as they
//    are. (Method: ~/ai-runs/buildings-research/engine-walk-in/web-test/src/gpu-salt.js, 2026-10-31.)
// 2. Every shader module and pipeline the page makes, with the time it was made.
// 3. Every animation frame's time, from a loop of its own, so a stall shows whatever the page does.
(() => {
    const q = new URLSearchParams(location.search);
    const saltParam = q.get('salt') ?? 'off';
    const salt = saltParam === 'off' ? null : Number(saltParam);
    const P = (window.__probe = {
        salt, modules: 0, salted: 0, entryPoints: 0,
        moduleTimes: [], pipelines: [], frames: [], marks: [],
        mark(name) { P.marks.push([performance.now(), name]); }
    });
    if (typeof GPUDevice !== 'undefined') {
        const makeModule = GPUDevice.prototype.createShaderModule;
        GPUDevice.prototype.createShaderModule = function (desc) {
            P.modules++;
            P.moduleTimes.push(performance.now());
            if (salt !== null && desc && typeof desc.code === 'string') {
                const code = desc.code;
                const re = /@(vertex|fragment|compute)\b/g;
                const hits = [];
                let m;
                while ((m = re.exec(code))) {
                    const brace = code.indexOf('{', m.index);
                    if (brace > 0) hits.push({ at: m.index, brace });
                }
                if (hits.length) {
                    let out = '';
                    let pos = 0;
                    hits.forEach((h, k) => {
                        out += code.slice(pos, h.at);
                        if (k === 0) out += `var<private> zz_salt_aw: f32 = ${salt.toFixed(9)};\n`;
                        out += code.slice(h.at, h.brace + 1) + '\nzz_salt_aw = zz_salt_aw + 1.0;\n';
                        pos = h.brace + 1;
                    });
                    out += code.slice(pos);
                    desc = { ...desc, code: out };
                    P.salted++;
                    P.entryPoints += hits.length;
                }
            }
            return makeModule.call(this, desc);
        };
        const kinds = [['createRenderPipeline', 'render'], ['createRenderPipelineAsync', 'render-async'],
            ['createComputePipeline', 'compute'], ['createComputePipelineAsync', 'compute-async']];
        for (const [name, kind] of kinds) {
            const make = GPUDevice.prototype[name];
            if (typeof make !== 'function') continue;
            GPUDevice.prototype[name] = function (desc) {
                P.pipelines.push([performance.now(), kind, desc && desc.label ? String(desc.label).slice(0, 80) : '']);
                return make.call(this, desc);
            };
        }
    }
    // the frame's own time (the timestamp the browser hands every animation-frame callback), not the clock read
    // inside the callback, which jitters with the page's own work
    const loop = (t) => { P.frames.push(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
})();
