/**
 * Opens the built page (dist/) in Playwright's Chromium or WebKit for a browser test. Each page gets its own
 * small file server on 127.0.0.1 at a free port, which counts as a secure page, so WebGPU and IndexedDB
 * behave as on the real link (the build-checks skill, step 6). The server only reads dist/ and stops with
 * the page. Every request to any other address is refused and recorded: the Network gate. Run
 * `npm run build` first (the gate does). Made from Riverheart's test/browser/built-page.ts (build/b9-10).
 *
 * Why a server: Playwright's route.fulfill can't hand the browser a file of about 100 MB. The browser
 * closes ("Target page, context or browser has been closed"), and the island's game files are that big
 * since the c18 island (12 Dec 2026). A 43 MB file still went through; 98 and 103 MB didn't. So known
 * files go on to the server with route.continue, and missing ones still get a recorded 404 here.
 *
 * Chromium launches with channel "chromium": Playwright's default headless shell has no GPU adapter and
 * the engine would fall back to WebGL2 (the playcanvas-web skill, pitfall 2).
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit, type Browser, type BrowserContext, type Page } from 'playwright';

const root = fileURLToPath(new URL('../../', import.meta.url));
const dist = join(root, 'dist');
const TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.glb': 'model/gltf-binary', '.json': 'application/json', '.wasm': 'application/wasm',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.ktx2': 'image/ktx2', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg',
    '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.md': 'text/markdown; charset=utf-8'
};

export type BrowserName = 'chromium' | 'webkit';

export interface BuiltPage {
    readonly browserName: BrowserName;
    /** Page errors (uncaught), from every page opened. */
    readonly pageErrors: string[];
    /** Requests to any address other than the page's own, refused. */
    readonly outside: string[];
    /** Files the page asked for that the build doesn't have. */
    readonly missing: string[];
    readonly context: BrowserContext;
    /** Opens index.html with this query and waits until the game says it's ready or has errors. */
    open(query: string, options?: { readonly init?: string; readonly waitReady?: boolean }): Promise<Page>;
    close(): Promise<void>;
}

export interface BuiltPageOptions {
    readonly browser?: BrowserName;
    readonly touch?: boolean;
    readonly viewport?: { readonly width: number; readonly height: number };
}

export async function builtPage(options: BuiltPageOptions = {}): Promise<BuiltPage> {
    if (!existsSync(join(dist, 'index.html'))) throw new Error('No build found in dist/. Run: npm run build');
    const browserName = options.browser ?? 'chromium';
    const browser: Browser = browserName === 'chromium'
        ? await chromium.launch({ headless: true, channel: 'chromium' })
        : await webkit.launch({ headless: true });
    const context = await browser.newContext({ viewport: options.viewport ?? { width: 1440, height: 900 }, deviceScaleFactor: 1, hasTouch: options.touch ?? false });
    const pageErrors: string[] = [];
    const outside: string[] = [];
    const missing: string[] = [];
    let server: Server;
    try {
        server = await serveDist();
    } catch (e) {
        await browser.close();
        throw e;
    }
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('The file server for dist/ has no port');
    const origin = `http://127.0.0.1:${address.port}`;
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        // Before the origin: a blob's origin is the page's own. The engine's picture workers start from one, and WebKit asks for it here.
        if (url.protocol === 'data:' || url.protocol === 'blob:') { await route.continue(); return; }
        if (url.origin !== origin) {
            outside.push(url.href);
            await route.abort('blockedbyclient');
            return;
        }
        const file = normalize(join(dist, decodeURIComponent(url.pathname)));
        if (!file.startsWith(dist) || !existsSync(file)) {
            missing.push(url.pathname);
            await route.fulfill({ status: 404, body: 'not found' });
            return;
        }
        await route.continue();
    });
    return {
        browserName,
        pageErrors,
        outside,
        missing,
        context,
        async open(query, o = {}) {
            const page = await context.newPage();
            if(options.touch)page.on('console', msg=>{
                if((msg.type()==='error'||msg.type()==='warning')&&/invalid.*(pipeline|commandbuffer)|validating vertex state|shader.*error/i.test(msg.text())&&pageErrors.length<12)
                    pageErrors.push('WebGPU: '+msg.text().slice(0,190));
            });
            page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.message}`));
            if (o.init) await page.addInitScript(o.init);
            await page.goto(`${origin}/index.html${query}`, { waitUntil: 'load' });
            if (o.waitReady !== false) {
                await page.waitForFunction(() => {
                    const g = (window as unknown as { __game?: { ready?: boolean; errors?: string[]; problem?: () => string | null } }).__game;
                    return !!g && (g.ready === true || (g.errors?.length ?? 0) > 0 || (typeof g.problem === 'function' && g.problem() !== null));
                }, undefined, { timeout: 120_000, polling: 100 });
            }
            return page;
        },
        async close() {
            await context.close();
            await browser.close();
            server.closeAllConnections();
            await new Promise<void>((done) => server.close(() => done()));
        }
    };
}

/** A file server for dist/ only, on 127.0.0.1 at a free port; files are streamed, never read whole. */
function serveDist(): Promise<Server> {
    const server = createServer((req, res) => {
        const file = normalize(join(dist, decodeURIComponent(new URL(req.url ?? '/', 'http://dist').pathname)));
        if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            res.end('not found');
            return;
        }
        res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Content-Length': statSync(file).size });
        createReadStream(file).pipe(res);
    });
    // AW_TEST_PORTS="5554-5557" keeps the servers inside those ports, the first free one each time (a job whose rules
    // allow only some ports); unset, the system picks any free port.
    const [lo, hi] = (process.env['AW_TEST_PORTS'] ?? '').split('-').map(Number);
    const ports = lo && hi && hi >= lo ? Array.from({ length: hi - lo + 1 }, (_, i) => lo + i) : [0];
    return new Promise((done, fail) => {
        const next = (i: number): void => {
            if (i >= ports.length) {
                fail(new Error(`no free port in ${process.env['AW_TEST_PORTS']}`));
                return;
            }
            server.once('error', (e: NodeJS.ErrnoException) => (e.code === 'EADDRINUSE' && ports[i] !== 0 ? next(i + 1) : fail(e)));
            server.listen(ports[i], '127.0.0.1', () => done(server));
        };
        next(0);
    });
}

/** Runs a function on window.__game in the page (a plain function: its text is sent to the page). */
export function game<T>(page: Page, fn: string): Promise<T> {
    return page.evaluate(`(${fn})(window.__game)`) as Promise<T>;
}
