import { expect, it } from 'vitest';
import gate from '../../gate.json';
import { nodeProblem } from '../../tools/game/node-version.mjs';

it('refuses any Node but 22 and names the fix', () => {
    expect(nodeProblem('24.22.0')).toMatch(/this is Node 24\.22\.0; the gate runs on Node 22/);
    expect(nodeProblem('20.11.1')).toMatch(/the gate runs on Node 22/);
    expect(nodeProblem('22.18.0')).toBeNull();
});

it('checks the Node version before any other step', () => {
    expect(gate.steps[0]).toEqual({ name: 'node', run: [['node', 'tools/game/node-version.mjs']] });
});
