import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { basisWorker } from '../../tools/morning/basis-static.mjs';
import { restoreBuilt } from './tools/restore-built.mjs';

// The grey box's page, built on its own (it draws with the game's own stage, light and air, so it is TypeScript and
// needs a build): node node_modules/vite/bin/vite.js build --config engine-tests/greybox/vite.config.ts
// It loads the grey box's GLB files from /art/3d/greybox/ outside the build (run.mjs and film.mjs serve the repo).
export default defineConfig({
    plugins: [basisWorker(), { name: 'restore-locked-world', buildStart: restoreBuilt }],
    root: resolve(import.meta.dirname, 'page'),
    base: './',
    // the game's public/ (the Basis transcoder in vendor/basis), so the page's stage can decode KTX2 textures from the
    // built pieces' web copies, as the game does (src/stage/decoders.ts)
    publicDir: resolve(import.meta.dirname, '../../public'),
    cacheDir: resolve(import.meta.dirname, '../../node_modules/.vite-greybox'),
    define: { __AW_BUILD__: JSON.stringify({ copy: 'grey box', commit: 'grey box', version: '0.0.0' }) },
    build: {
        outDir: resolve(import.meta.dirname, 'dist/page'),
        emptyOutDir: true,
        target: 'es2022',
        assetsInlineLimit: 0,
        sourcemap: false,
        reportCompressedSize: false,
        chunkSizeWarningLimit: 6000
    }
});
