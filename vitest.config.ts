import { defineConfig } from 'vitest/config';

// The game's own tests in test/ (Node, no browser). Browser tests (test/browser) run apart, with
// `npm run test:browser`, after `npm run build` (the gate does both).
export default defineConfig({
    define: { __AW_BUILD__: JSON.stringify({ copy: 'test', commit: 'test', version: '0.0.0' }) },
    test: {
        include: ['test/**/*.test.ts', 'tools/game/test/**/*.test.ts', 'engine-tests/cast-orin-plum/test/**/*.test.ts'],
        exclude: ['test/browser/**', '**/fixtures/**', 'node_modules/**', 'dist/**'],
        environment: 'node',
        testTimeout: process.env['FC_RUNS'] === undefined ? 60_000 : 600_000
    }
});
