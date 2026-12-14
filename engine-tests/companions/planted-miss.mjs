import { StubWorld } from './src/stub-world.mjs';
import { straightWalk } from './src/scenarios.mjs';
import { measureC12 } from './src/metrics.mjs';

const world = new StubWorld();
const run = straightWalk(world, 1);
run.log[200].gearlings[0].wheelTurn = run.log[199].gearlings[0].wheelTurn;
const result = measureC12(run.log, world).companions['gearling-1'];
console.log(JSON.stringify({ planted: 'wheel rotation stops while the measured body keeps travelling', result }, null, 2));
if (result.pass) {
    console.error('UNEXPECTED PASS: the independent measurement accepted a planted wheel mismatch');
    process.exitCode = 2;
} else {
    console.error('EXPECTED FAIL: independent wheel/body travel mismatch was rejected');
    process.exitCode = 1;
}
