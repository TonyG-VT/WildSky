import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import check from '../../checks/live/progress.mjs';
test('the five stay on the slate at six, but a lost save or repeated reward fails',()=>{
    const seats=['lift','rover','lamp','crawler','flyer','hopper'].map((gearlingId,i)=>({gearlingId,padId:'pad.0'+(i+1)}));
    const run=x=>check({frames:[{frame:4,ms:800,seats:6,board:5,chalk:[5],total:6,credits:['roost.held-on'],marks:[],perches:seats,saved:seats,...x}]},
        registry.checks.find(c=>c.live===7));
    assert.equal(run({}).status,'pass');
    assert.match(run({saved:seats.slice(1)}).result.why,/save/);
    assert.match(run({total:5}).result.why,/total/);
    assert.match(run({credits:['a','a']}).result.why,/Duplicate/);
    assert.match(run({arrivals:[{visible:false}]}).result.why,/Off-screen/);
});
