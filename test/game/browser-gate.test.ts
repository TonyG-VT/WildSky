import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { browserProblems, limits } from '../../tools/game/browser-gate.mjs';

function run() {
    return limits.map(({ file, name, line, column, message }) => {
        const failure = { name: 'AssertionError', message, stacks: [{ file: resolve(file), line, column }] };
        const result = { state: 'failed', errors: [failure] };
        const tests = [{ fullName: name, result: () => result }];
        return {
            relativeModuleId: file, errors: (): Error[] => [],
            state: () => result.state,
            children: {
                *allSuites() {},
                *allTests(state?: string) { yield* tests.filter(t => !state || t.result().state === state); }
            },
            tests, result, failure
        };
    });
}

it('accepts exactly the recorded assertions, including the intermittent bakery case', () => {
    const modules = run();
    expect(browserProblems(modules, [])).toEqual([]);
    const bakery = modules.find(m => m.relativeModuleId.includes('bakery'))!;
    bakery.result.state = 'passed';
    bakery.result.errors = [];
    expect(browserProblems(modules, [])).toEqual([]);
});

it('rejects an extra failed test even in a known file', () => {
    const modules = run();
    const town = modules[0]!;
    town.tests.push({ fullName: 'planted third failure', result: () => town.result });
    expect(browserProblems(modules, [])).toEqual([expect.stringContaining('planted third failure')]);
});

it('requires an update when a required failure passes and rejects missing or skipped tests', () => {
    for (const mod of run().filter(m => !m.relativeModuleId.includes('bakery'))) {
        const modules = run();
        const current = modules.find(m => m.tests[0]!.fullName === mod.tests[0]!.fullName)!;
        current.result.state = 'passed';
        current.result.errors = [];
        expect(browserProblems(modules, [])).toEqual([expect.stringMatching(/Limit ended.*KNOWN-LIMITS/)]);
        current.result.state = 'skipped';
        expect(browserProblems(modules, []).length).toBeGreaterThan(0);
        expect(browserProblems(modules.filter(m => m !== current), [])).toEqual([expect.stringContaining('Missing test')]);
    }
});

it('requires one assertion at the exact frame and rejects errors outside the test', () => {
    for (const [i] of limits.entries()) {
        const modules = run();
        const current = modules[i]!;
        current.failure.stacks[0]!.line++;
        expect(browserProblems(modules, [])).toHaveLength(1);
        current.failure.stacks[0]!.line--;
        current.failure.message += 'different';
        expect(browserProblems(modules, [])).toHaveLength(1);
    }
    const modules = run();
    modules[0]!.result.errors.push(modules[0]!.failure);
    expect(browserProblems(modules, [])).toHaveLength(1);
    modules[0]!.result.errors.pop();
    modules[0]!.errors = () => [new Error('setup')];
    expect(browserProblems(modules, [new Error('unhandled')])).toHaveLength(2);
});
