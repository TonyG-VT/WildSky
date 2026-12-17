import { expect, it } from 'vitest';
import gate from '../../gate.json';

// Vitest takes only .test.ts files, so the gate runs the two direction suites with commands of their own.
// This pin runs under Vitest, so it still runs when either of those commands goes missing.
it('runs Vitest and both direction suites in the quick gate', () => {
    expect(gate.steps.filter(step => step.name === 'tests')).toEqual([{ name: 'tests', run: [
        ['node', 'node_modules/vitest/vitest.mjs', 'run'],
        ['node', '--test', 'test/direction/used.test.mjs'],
        ['node', '--test', 'test/direction/release.test.mjs']
    ] }]);
});
