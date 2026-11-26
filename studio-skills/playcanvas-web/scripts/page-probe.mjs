// The page side of a first-visit speed run (first-visit.mjs). Install it with Playwright's page.addInitScript(pageProbe,
// options) so it runs before any of the page's own code. It needs nothing from the game:
//   - it records the time of every frame with its own requestAnimationFrame loop, from the page's first
//     moment (performance.now() is measured from the start of navigation);
//   - it counts the shaders the page builds in each frame, with wrappers that only count and pass every
//     call through: WebGL2 compileShader and linkProgram, WebGPU createShaderModule and every
//     create*Pipeline(Async). A slow frame that built 0 shaders is not a shader stall;
//   - with options.ready (a JavaScript expression, for example "window.__game && window.__game.ready === true")
//     it notes the frame where that first turns true; frames before it are "loading" frames;
//   - with options.cost (a dotted path to a function on window, for example "__game.frameCost") it calls
//     it each frame after ready and keeps its { cpuMs, gpuMs };
//   - window.__probe.mark(name) tags the frames from then on (a driver calls it at chapter starts, say).
// Each frame is nine numbers: end, dt, mark, glShader, glProgram, gpuModule, gpuPipeline, cpuMs, gpuMs.
// mark is -1 before ready, else an index into the marks list (0 is "ready"). cpuMs and gpuMs are -1 when unknown.
// window.__probe.take() returns everything recorded since the last call.
// Playwright copies this function into the page as text, so it may use nothing from outside itself.
//
// From Riverheart's tools/perf/page-probe.mjs (2026-11-24, 7 speed runs to 2026-11-26), made general on
// 2026-11-26 for the playcanvas-web skill: the game's own hooks (__game.step, the bot) are gone; the ready
// test and the cost function are options.
export function pageProbe(options) {
    if (window.top !== window || window.__probe) return;
    const o = options || {};
    let readyTest = null;
    if (o.ready) {
        try {
            readyTest = new Function(`return (${o.ready});`);
        } catch (err) {
            readyTest = null; // a page that forbids eval: the driver marks ready from outside instead
        }
    }
    const resolvePath = (dotted) => {
        if (!dotted) return null;
        let owner = window, value = window;
        for (const part of String(dotted).split('.')) {
            if (value === null || value === undefined) return null;
            owner = value;
            value = value[part];
        }
        return typeof value === 'function' ? () => value.call(owner) : null;
    };

    const built = { glShader: 0, glProgram: 0, gpuModule: 0, gpuPipeline: 0 };
    const count = (proto, name, kind) => {
        const original = proto ? proto[name] : undefined;
        if (typeof original !== 'function') return;
        proto[name] = function (...args) {
            built[kind]++;
            return original.apply(this, args);
        };
    };
    if (typeof WebGL2RenderingContext === 'function') {
        count(WebGL2RenderingContext.prototype, 'compileShader', 'glShader');
        count(WebGL2RenderingContext.prototype, 'linkProgram', 'glProgram');
    }
    if (typeof GPUDevice === 'function') {
        count(GPUDevice.prototype, 'createShaderModule', 'gpuModule');
        for (const name of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createComputePipelineAsync']) {
            count(GPUDevice.prototype, name, 'gpuPipeline');
        }
    }

    let out = [];
    const marks = [];
    let marksSent = 0;
    let markIndex = -1;
    let readyAt = null;
    const errors = [];
    let last = -1;
    let cost = null;

    const setMark = (name) => {
        marks.push(String(name));
        markIndex = marks.length - 1;
    };

    const tick = (t) => {
        requestAnimationFrame(tick);
        try {
            if (last < 0) {
                last = t;
                return;
            }
            if (readyAt === null && readyTest) {
                let ready = false;
                try { ready = !!readyTest(); } catch { ready = false; }
                if (ready) {
                    // This frame's work happened before ready, so it stays a loading frame.
                    readyAt = t;
                    out.push(t, t - last, markIndex, built.glShader, built.glProgram, built.gpuModule, built.gpuPipeline, -1, -1);
                    setMark('ready');
                    built.glShader = built.glProgram = built.gpuModule = built.gpuPipeline = 0;
                    last = t;
                    return;
                }
            }
            let cpu = -1, gpu = -1;
            if (readyAt !== null) {
                if (!cost) cost = resolvePath(o.cost);
                if (cost) {
                    const c = cost();
                    if (c && typeof c.cpuMs === 'number') cpu = c.cpuMs;
                    if (c && typeof c.gpuMs === 'number') gpu = c.gpuMs;
                }
            }
            out.push(t, t - last, markIndex, built.glShader, built.glProgram, built.gpuModule, built.gpuPipeline, cpu, gpu);
            built.glShader = built.glProgram = built.gpuModule = built.gpuPipeline = 0;
            last = t;
        } catch (err) {
            if (errors.length < 20) errors.push(String((err && err.message) || err));
            last = t;
        }
    };
    requestAnimationFrame(tick);

    Object.defineProperty(window, '__probe', {
        value: {
            /** Tags the frames from now on. mark('ready') from outside stands in for options.ready. */
            mark(name) {
                if (name === 'ready' && readyAt === null) readyAt = performance.now();
                setMark(name);
            },
            take() {
                const frames = out;
                out = [];
                const newMarks = marks.slice(marksSent);
                marksSent = marks.length;
                return { frames, newMarks, readyAt, now: performance.now(), timeOrigin: performance.timeOrigin, evalReady: !!readyTest, errors: errors.slice() };
            }
        }
    });
}
