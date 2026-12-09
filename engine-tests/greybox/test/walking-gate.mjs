// Each process owns its Ammo heap. A failure on either installed tier fails the gate.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
for (const tier of ['high', 'low']) {
    const out = path.resolve(here, '../../../test-results/haven-walking', tier);
    for (const script of ['water-mill', 'reach', 'bots', 'ferry']) {
        console.log(`Haven ${tier}: ${script}`);
        const run = spawnSync(process.execPath, [path.join(here, script + '.mjs'), '--out', out], {
            env: { ...process.env, HAVEN_TIER: tier }, stdio: 'inherit'
        });
        if (run.error) throw run.error;
        if (run.status !== 0) process.exit(run.status ?? 1);
    }
}
