#!/usr/bin/env node
// Builds the proof page (page/) with Vite into page/build/, the way the game is built: the page imports the
// game's own stage, save and recovery code from src/, so the proofs run what the game runs.
//   node engine-tests/walkin-device/build.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
await build({
    configFile: false,
    root: path.join(HERE, 'page'),
    base: './',
    publicDir: path.join(REPO, 'public'),
    logLevel: 'warn',
    define: { __AW_BUILD__: JSON.stringify({ copy: 'engine proof 3 and 4', commit: 'proof', version: '0.0.0' }) },
    build: {
        outDir: path.join(HERE, 'page', 'build'),
        emptyOutDir: true,
        target: 'es2022',
        assetsInlineLimit: 0,
        chunkSizeWarningLimit: 4000,
        sourcemap: false
    }
});
console.log('built', path.join(HERE, 'page', 'build'));
