import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { defineConfig } from 'vite';
import { writeOnsets } from './tools/direction/onsets.mjs';
import { basisWorker } from './tools/morning/basis-static.mjs';
import { morningAssets } from './tools/morning/world-assets.mjs';
import { screenOverrides, wordsFor, type WordId } from './src/core/words.ts';

// Which copy of the game this is, written into the page at build time, so every film, report and the
// grown-up page can name it (the direction, section 8). AW_COPY names a frozen copy ("Copy A"); the
// commit is the source's. Read here, at build time: game code never reads the date or git itself.
function commit(): string {
    try {
        return execFileSync('git', ['rev-parse', '--short=8', 'HEAD'], { encoding: 'utf8' }).trim();
    } catch {
        return 'unknown';
    }
}
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version?: string };
const build = { copy: process.env['AW_COPY'] ?? 'working copy', commit: commit(), version: pkg.version ?? '0.0.0' };

// Relative base so the same build runs from a web link, a sub-folder or an offline copy (Riverheart's
// vite.config.ts). Every asset stays its own file, so manifests and byte reports see it.
export default defineConfig({
    base: './',
    plugins: [morningAssets(), basisWorker(), {
        name: 'voice-onsets', apply: 'build', buildStart: writeOnsets
    }, {
        name: 'authored-loading-words',
        transformIndexHtml(html, { filename }) {
            const file = join(dirname(filename), 'content/lines/screen.json');
            if (!existsSync(file)) return html;
            const written = screenOverrides(JSON.parse(readFileSync(file, 'utf8')));
            return html.replace(/(<[a-z]+ data-aw-word="([\w.-]+)"[^>]*>)[^<]*/g, (_, tag: string, id: WordId) => {
                // A saved player may be ashore. The browser hasn't opened the save yet.
                const text = wordsFor(id, id === 'loading' ? undefined : written)
                    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
                return tag + text;
            });
        }
    }, {
        // The browser paints nothing until every stylesheet the page's head links to is there, and leaves the empty white
        // tab on the screen meanwhile. So the built page carries its own stylesheet, in the link's place, and the dark
        // loading page shows from the page's first bytes. (The file stays too: a part that loads later may ask for it. And
        // a stylesheet that names other files stays linked: it looks for them from where it lies.)
        name: 'styles-in-the-page',
        transformIndexHtml: {
            order: 'post',
            handler: (html, { bundle = {} }) => html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)">/g, (link, name: string) => {
                const file = bundle[name], styles = file?.type === 'asset' ? String(file.source).trim() : '';
                return styles && !/url\(|@import|<\/style/i.test(styles) ? `<style>${styles}</style>` : link;
            })
        }
    }],
    define: { __AW_BUILD__: JSON.stringify(build) },
    build: {
        target: 'es2022',
        assetsInlineLimit: 0,
        chunkSizeWarningLimit: 2500,
        sourcemap: false
    },
    server: { host: '127.0.0.1', port: Number(process.env['AW_PORT'] ?? 5400), strictPort: true },
    preview: { host: '127.0.0.1', port: Number(process.env['AW_PORT'] ?? 5400), strictPort: true }
});
