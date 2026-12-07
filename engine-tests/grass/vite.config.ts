import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// The grass test page, built on its own: node node_modules/vite/bin/vite.js build --config engine-tests/grass/vite.config.ts
// It loads the library's files from engine-tests/grass/library/ (setup.sh copies them there), outside the build.
export default defineConfig({
    root: resolve(import.meta.dirname, 'page'),
    base: './',
    publicDir: false,
    build: {
        outDir: resolve(import.meta.dirname, 'dist/page'),
        emptyOutDir: true,
        target: 'es2022',
        assetsInlineLimit: 0,
        sourcemap: false,
        reportCompressedSize: false
    },
    server: { host: '127.0.0.1', port: 5413, strictPort: true, fs: { allow: [resolve(import.meta.dirname, '../..')] } }
});
