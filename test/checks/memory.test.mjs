import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import check from '../../checks/live/memory.mjs';
test('preserve a completed visit exactly once and count strict slow-frame boundaries',()=>{
    const progress={orin:true,bea:false}, before={part:'town',progress,stored:progress,credits:['a']};
    const frames=Array.from({length:100},(_,i)=>({frame:i,ms:i*16,dt:16}));
    const run=change=>check({frames,loadMs:31000,reloadMs:1800,before,warmBothBrowsers:true,
        after:{...before,resumed:true,...change}},registry.checks.find(c=>c.live===10));
    assert.equal(run({}).status,'pass');
    assert.match(run({credits:['a','a']}).result.why,/duplicate/);
    assert.match(run({progress:{orin:false}}).result.why,/missing/);
    frames[1].dt=20;
    assert.equal(run({}).status,'pass');
    frames[2].dt=20;
    assert.match(run({}).result.why,/Frame rate/);
});
