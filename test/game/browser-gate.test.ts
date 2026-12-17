import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { browserProblems, limits } from '../../tools/game/browser-gate.mjs';

function run(cases = limits) {
    return cases.map(({ file, name, line, column, message }) => {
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

// Keep the retired assertion as a planted failure, independent of today's limits.
function morningRun() {
    const modules = run([...limits, {
        file: 'test/browser/story-run.browser.test.ts',
        name: 'the story run in Chromium > plays from the title through all 18 parts in order (including Quit + reload + Keep playing, mill-1, bea-1, and both cards) and returns to the title',
        line: 154, column: 66, message: "expected 'intro' to be 'count' // Object.is equality"
    }]);
    for (const { relativeModuleId, result } of modules) {
        if (relativeModuleId.includes('part-town')) continue;
        result.state = 'passed';
        result.errors = [];
    }
    return { modules, roost: modules.find(m => m.relativeModuleId.includes('story-run'))! };
}

it('requires the roost to pass and rejects the former intro instead of count failure at 154:66', () => {
    expect(browserProblems(morningRun().modules, [])).toEqual([]);

    const problems = (change: (roost: ReturnType<typeof morningRun>['roost']) => void) => {
        const { modules, roost } = morningRun();
        roost.result.state = 'failed';
        roost.result.errors = [roost.failure];
        change(roost);
        return browserProblems(modules, []);
    };
    expect(problems(() => {})).toEqual([expect.stringMatching(/^Unexpected failed result for .*story-run/)]);
    const elsewhere: Record<string, Parameters<typeof problems>[0]> = {
        'another line': ({ failure }) => { failure.stacks[0]!.line = 145; },
        'another column': ({ failure }) => { failure.stacks[0]!.column = 53; },
        'another phase at the same place': ({ failure }) => { failure.message = failure.message.replace("'intro'", "'hunt'"); },
        'a timeout at the same place': ({ failure }) => { failure.name = 'TimeoutError'; },
        'two failures': ({ failure, result }) => { result.errors.push(failure); },
        'the same failure in the file\'s other reload test': ({ tests }) => {
            tests[0]!.fullName = 'the story run in Chromium > resumes town, the roost and Mara on reload, and asks before a new game';
        }
    };
    for (const [name, change] of Object.entries(elsewhere)) {
        expect(problems(change), name).toEqual([expect.stringMatching(/^Unexpected failed result for .*story-run/)]);
    }
});

it('rejects an extra failed test even in a known file', () => {
    const modules = run();
    const town = modules[0]!;
    town.tests.push({ fullName: 'planted third failure', result: () => town.result });
    expect(browserProblems(modules, [])).toEqual([expect.stringContaining('planted third failure')]);
});

it('requires an update when a required failure passes and rejects missing or skipped tests', () => {
    for (const mod of run()) {
        const modules = run();
        const current = modules.find(m => m.tests[0]!.fullName === mod.tests[0]!.fullName)!;
        current.result.state = 'passed';
        current.result.errors = [];
        // The two town starts must fail as recorded. The bakery may pass.
        expect(browserProblems(modules, [])).toEqual(mod.relativeModuleId.includes('part-town')
            ? [expect.stringMatching(/Limit ended.*KNOWN-LIMITS/)] : []);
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
