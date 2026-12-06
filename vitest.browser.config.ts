import { defineConfig } from 'vitest/config';

// The real-browser checks (npm run test:browser): the built page (dist/) in Playwright's Chromium and
// WebKit. Run `npm run build` first; the gate does. No server and no port: Playwright hands the built
// files to the browser itself (test/browser/built-page.ts). One file at a time: they share the Mac's GPU.
export default defineConfig({
    test: {
        include: ['test/browser/**/*.test.ts'],
        environment: 'node',
        fileParallelism: false,
        testTimeout: 180_000,
        hookTimeout: 120_000
    }
});
