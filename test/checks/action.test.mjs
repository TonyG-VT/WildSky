import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import check from '../../checks/live/action.mjs';
test('a committed action needs all three channels on time and exactly one effect',()=>{
    const frame={frame:2,ms:26.67,sound:true,tapRms:.2,masterRms:.2,change:true,reaction:true};
    const run=(x,effects=1)=>check({input:{frame:1,ms:10,accepted:true,binding:'click',trusted:true,shown:true},
        effects,saved:true,stored:true,followUp:[{frame:3,ms:40,saved:true}],
        frames:[{...frame,...x}]},registry.checks.find(s=>s.live===8));
    assert.equal(run({}).status,'pass');
    assert.match(run({sound:false}).result.why,/Missing sound/);
    assert.match(run({frame:3}).result.why,/Late/);
    assert.match(run({ms:26.68}).result.why,/Late/);
    assert.match(run({},2).result.why,/duplicate/);
});
