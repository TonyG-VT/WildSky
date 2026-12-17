import fs from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { main } from '../../tools/game/engine-boundary.mjs';
import baseline from '../../tools/game/engine-boundary-baseline.json';
import gate from '../../gate.json';

const command = gate.steps.find(step => step.name === 'boundary')!.run[0] as string[];
const camera = 'src/parts/ferry/camera.ts';
const original = baseline[camera][0];
const read = fs.readFileSync;
afterEach(() => { vi.restoreAllMocks(); });

// Run the gate's arguments on the real tree. Plant changes in memory only.
function run(changes: Record<string, string> = {}) {
    vi.spyOn(fs, 'readFileSync').mockImplementation((file, options) =>
        changes[String(file)] ?? read(file, options));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const status = main(command.slice(2));
    return { status, errors: errors.mock.calls.flat().join('\n') };
}

it('runs the boundary gate on the current tree', () => {
    expect(command.slice(0, 2)).toEqual(['node', 'tools/game/engine-boundary.mjs']);
    expect(command).toContain('tools/game/engine-boundary-baseline.json');
    const result = run();
    expect(result.status, result.errors).toBe(0);
});

it('rejects a ninth file even with a copy of a recorded import', () => {
    const result = run({ 'src/parts/part.ts': original });
    expect(result.status).toBe(1);
    expect(result.errors).toContain('src/parts/part.ts');
});

it.each([
    original,
    "import 'playcanvas';",
    "export { Color } from 'playcanvas';",
    "const pc = require('playcanvas');",
    "const subpath = import('playcanvas/foo');"
])('rejects another engine import in a recorded file (%s)', extra => {
    const result = run({ [camera]: original + ';\n' + extra });
    expect(result.status).toBe(1);
    expect(result.errors).toContain(camera);
});

it('rejects a newly imported name even when the import count stays the same', () => {
    const result = run({ [camera]: original.replace('Vec3', 'Color, Vec3') });
    expect(result.status).toBe(1);
    expect(result.errors).toContain('Color, Vec3');
});

it('passes when an import goes away and says which baseline entry can shrink', () => {
    const result = run({ [camera]: '// ' + original });
    expect(result.status).toBe(0);
    expect(result.errors).toContain('baseline can shrink: ' + camera);
});

it('keeps the same eight paths and declarations in KNOWN-LIMITS and the baseline', () => {
    const doc = read('docs/KNOWN-LIMITS.md', 'utf8').split('## boundary\n')[1].split('\n## ')[0];
    const rows = [...doc.matchAll(/^\| `(src\/.*?)` \| `[0-9a-f]{64}` \| \d+ \| `(.+)` \|$/gm)];
    expect(rows).toHaveLength(8);
    expect(Object.fromEntries(rows.map(([, file, statement]) => [file, [statement]]))).toEqual(baseline);
});
