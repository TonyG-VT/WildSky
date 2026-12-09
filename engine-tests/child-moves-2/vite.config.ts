import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
    root: import.meta.dirname,
    base: './',
    publicDir: resolve(import.meta.dirname, '../../public'),
    server: { host: '127.0.0.1', port: 5450, strictPort: true },
    preview: { host: '127.0.0.1', port: 5450, strictPort: true },
    build: { outDir: 'dist', emptyOutDir: false, target: 'es2022', reportCompressedSize: false, chunkSizeWarningLimit: 3500 }
});
