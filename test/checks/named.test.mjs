import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import check,{hill,visitOf} from '../../checks/named.mjs';
import town from '../../content/story/beats/town.json' with {type:'json'};
test('a named target hidden on just one draw or revealed late fails',()=>{
    const frames=[0,1,2].map(frame=>({frame,ms:frame*16,target:'sails',line:frame?'town.3.01':null,
        speaking:!!frame,pointingHand:true,pixels:79,depthM:12}));
    const run=()=>check({frames},registry.checks.find(s=>s.live===1));
    assert.equal(run().status,'pass');
    frames[2].pixels=0;
    assert.match(run().result.why,/1 named/);
    frames[2].pixels=79; frames[0].depthM=null;
    assert.match(run().result.why,/absent before/);
});

// The Game Director, 17 Dec 2026, 5:33 PM: a line measured at the wrong visit must fail.
test('a town line measured outside its visit fails',()=>{
    const spec=registry.checks.find(s=>s.live===1);
    const frames=[0,1,2].map(frame=>({frame,ms:frame*16,target:'windmill_sails',line:frame?'3.05':null,
        visit:'town.mara',event:'town/mara/2/5',speaking:!!frame,pointingHand:true,pixels:79,depthM:12}));
    const run=()=>check({frames},spec);
    assert.equal(run().status,'pass');
    frames[2].event='town/walk/2/5';
    assert.match(run().result.why,/1 named draws measured outside town\.mara for 3\.05/);
    for (const f of frames) f.event='town/walk/2/5';
    assert.match(run().result.why,/2 named draws measured outside town\.mara for 3\.05/);
    for (const f of frames) f.event=undefined;
    assert.match(run().result.why,/measured outside town\.mara/);
    assert.equal(visitOf('town/mara/2/4'),'town.mara');
    assert.equal(visitOf(undefined),null);
});

test('every town reference names a line its visit really plays',()=>{
    for (const [line,{visit}] of Object.entries(hill)) {
        const found=town.visits.find(v=>v.part+'.'+v.visit===visit);
        assert.ok(found,line+': no visit '+visit);
        assert.ok(Object.hasOwn(found.lines,line),line+' is not a line of '+visit);
    }
    assert.deepEqual(Object.keys(hill).sort(),['3.01','3.04','3.05']);
});
