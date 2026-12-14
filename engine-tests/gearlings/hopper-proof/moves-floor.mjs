// Opt in with NODE_OPTIONS on the hopper moves gate only (see README).
// This Playwright setup runs in the page, so it must be self-contained.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function studioFloor() {
    if (location.pathname !== '/page/index.html') return;
    addEventListener('DOMContentLoaded', async () => {
        const pc = await import(new URL('/engine/playcanvas.mjs', location.href).href);

        // The kit sets this class after it creates the shadow receiver and
        // before it loads the Gearling. Only change the receiver's albedo.
        function install() {
            if (!document.body.classList.contains('studio')) return;
            observer.disconnect();
            const { ground, device } = window.__gt.internals();
            const surface = ground.render.material;
            const tile = document.createElement('canvas');
            tile.width = tile.height = 4096;
            const ctx = tile.getContext('2d');
            ctx.fillStyle = '#f3f1ed';
            ctx.fillRect(0, 0, tile.width, tile.height);

            // A matte terrazzo surround provides stationary detail while
            // the springs move. Keep the pattern identical on every run.
            let seed = 5;
            const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
            const colours = ['#5a6974', '#927759', '#c7bab0', '#32434e', '#fcfcfb'];
            for (let i = 0; i < 110000; i++) {
                const x = rand() * tile.width, y = rand() * tile.height, r = 1 + 10 * rand() ** 2;
                ctx.fillStyle = colours[Math.floor(rand() * colours.length)];
                ctx.beginPath();
                const offset = rand() * Math.PI;
                for (let j = 0; j < 5; j++) {
                    const a = offset + j * 2 * Math.PI / 5;
                    const radius = r * (.5 + .65 * rand());
                    ctx.lineTo(x + radius * Math.cos(a), y + radius * Math.sin(a));
                }
                ctx.fill();
            }

            // Plain centre under the feet, with an inlaid edge. Let the
            // outside fade back into the existing neutral studio floor.
            for (const [r, colour] of [[231, '#9c8266'], [229, '#f0eeed'], [223, '#ad997a'], [221, '#ffffff']]) {
                ctx.fillStyle = colour;
                ctx.beginPath();
                ctx.arc(2048, 2048, r, 0, Math.PI * 2);
                ctx.fill();
            }
            const fade = ctx.createRadialGradient(2048, 2048, 1410, 2048, 2048, 2046);
            fade.addColorStop(0, 'rgba(255,255,255,0)');
            fade.addColorStop(1, '#ffffff');
            ctx.fillStyle = fade;
            ctx.fillRect(0, 0, tile.width, tile.height);

            const map = new pc.Texture(device, { name: 'studio terrazzo', width: tile.width, height: tile.height,
                format: pc.PIXELFORMAT_SRGBA8, mipmaps: true, anisotropy: 8 });
            map.addressU = map.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
            map.setSource(tile);
            // Centre one 6.40 m tile on the kit's 800 m plane.
            const scale = 125;
            surface.diffuseMapOffset.set((1 - scale) / 2, (1 - scale) / 2);
            surface.diffuseMapTiling.set(scale, scale);
            surface.diffuseMap = map;
            surface.update();
        }
        const observer = new MutationObserver(install);
        observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        install();
    }, { once: true });
}

// The shared CLI has no scene setup option. Register the fixture for just
// this launch, leaving the runner's routing, clock, capture and tests intact.
const [, entry, part, name, ...args] = process.argv;
if (entry && resolve(entry) === fileURLToPath(new URL('../run.mjs', import.meta.url)) &&
    part === 'film' && name === 'moves' && args.includes('--studio') && args[args.indexOf('--model') + 1] === 'hopper') {
    const { chromium } = await import('@playwright/test');
    const launch = chromium.launch;
    chromium.launch = async options => {
        chromium.launch = launch;
        const browser = await chromium.launch(options);
        browser.once('context', context => context.addInitScript(studioFloor));
        return browser;
    };
}
