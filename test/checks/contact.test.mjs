import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import check from '../../checks/live/contact.mjs';
test('grip and seam limits include the boundary but no excess',()=>{
    const run=(mm,seam=1)=>check({frames:[{frame:1,ms:14,grips:[{part:'palm',mm}],
        seams:[{part:'join',mm:seam}]}]},registry.checks.find(c=>c.live===5));
    for (const mm of [3,-1]) assert.equal(run(mm).status,'pass');
    for (const mm of [3.01,-1.01]) assert.match(run(mm).result.why,/Grip/);
    assert.match(run(0,1.01).result.why,/Seam/);
});
test('cumulative planted drift cannot hide in individually tiny steps',()=>{
    const run=dx=>check({frames:[0,1,2].map(i=>({frame:i,ms:i*16,bodies:[{kind:'boy',id:'boy',
        position:[0,0,0],pose:[i],boots:[0,1].map(x=>({ankle:[x+i*dx,0,0],gapMm:0,vertices:1}))}]}))},
        registry.checks.find(c=>c.live===5));
    assert.equal(run(.000004).status,'pass');
    assert.match(run(.000006).result.why,/slide/);
});
