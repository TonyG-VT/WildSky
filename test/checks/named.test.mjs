import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import check from '../../checks/live/named.mjs';
test('a named target hidden on just one draw or revealed late fails',()=>{
    const frames=[0,1,2].map(frame=>({frame,ms:frame*16,target:'sails',line:frame?'town.3.01':null,
        speaking:!!frame,pointingHand:true,pixels:32,depthM:12}));
    const run=()=>check({frames},registry.checks.find(s=>s.live===1));
    assert.equal(run().status,'pass');
    frames[2].pixels=0;
    assert.match(run().result.why,/1 named/);
    frames[2].pixels=32; frames[0].depthM=null;
    assert.match(run().result.why,/absent before/);
});
