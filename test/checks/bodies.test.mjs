import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import check from '../../checks/live/bodies.mjs';
const run=make=>check({frames:Array.from({length:241},(_,i)=>({frame:i,ms:i*1000/60,bodies:[{
    id:'rover',kind:'gearling',position:[0,0,0],pose:[0,i,0,0,0,0,1],clipTime:i/60,gapMm:0,...make(i)
}]}))},registry.checks.find(c=>c.live===4));
test('running clock with frozen joints, sliding body, hover and stand-ins fail independently',()=>{
    assert.equal(run(()=>({})).status,'pass');
    assert.match(run(()=>({pose:[1,0,0,0,0,0,1]})).result.why,/freezeMs/);
    assert.match(run(i=>({pose:[1],position:[i,0,0]})).result.why,/slideMm/);
    assert.match(run(()=>({gapMm:6})).result.why,/hoverMm/);
    assert.match(run(()=>({standIn:true})).result.why,/standIn/);
});
test('a perfect two-second bob fails even when the tail moves',()=>{
    const tassel=i=>({id:'tassel',kind:'tassel',eyes:[[0,0,0,1]],tailLocal:[i*.002,0,0],bob:.006*Math.sin(i*Math.PI/60)});
    assert.match(run(tassel).result.why,/lifelessFloatMm/);
    assert.equal(run(i=>({...tassel(i),bob:tassel(i).bob+i*.0001})).status,'pass');
    assert.match(run(i=>({...tassel(i),tailLocal:[0,0,0]})).result.why,/stillEyesAndTailMs/);
});
