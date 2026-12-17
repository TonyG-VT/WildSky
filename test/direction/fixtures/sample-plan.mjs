// Points the release stops at the sample plan beside this file. game.mjs loads this with --import in the tools'
// child processes, so no test ever reads the approved plan. The gate's and the release's own commands never load
// it. On code that has no tools/direction/stops.mjs it does nothing.
import { fileURLToPath } from 'node:url';

const stops = await import('../../../tools/direction/stops.mjs').catch(error => {
    if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    return {};
});
if (stops.approvedPlan) stops.approvedPlan.file = fileURLToPath(new URL('./plan.md', import.meta.url));
