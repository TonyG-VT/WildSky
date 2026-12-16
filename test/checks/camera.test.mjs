import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import check from '../../checks/live/camera.mjs';
test('one in 200 may dip below 30% but none can disappear',()=>{
    const frames=Array.from({length:200},(_,i)=>({frame:i,ms:i*16,fraction:i?.3:.2,angle:4,
        weight:i===0?1:0,glance:i===0?'mara':null}));
    const run=()=>check({frames,inputMs:0},registry.checks.find(c=>c.live===9));
    assert.equal(run().status,'pass');
    frames[1].fraction=.299;
    assert.match(run().result.why,/30%/);
    frames[1].fraction=.3; frames[0].fraction=0;
    assert.match(run().result.why,/hidden/);
    frames[0].fraction=.3; frames[1].weight=1; frames[1].glance='mara';
    assert.match(run().result.why,/immediately/);
});
