import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import check from '../../checks/live/turns.mjs';
test('a clean handoff needs no arbitrary pause but cannot share audio or shift its card',()=>{
    const frames=['A','A','B','B',null].map((line,i)=>({frame:i,ms:i*16,line,playing:!!line,
        choice:false,cut:false,buried:false,listenerDot:1,voices:line?1:0,cards:line?1:0,card:line,cardTop:400,voiceRms:.2,audio:i*.016,starts:i===0||i===2?[{at:i*.016}]:[],event:line}));
    const run=(events=[])=>check({frames,events},registry.checks.find(c=>c.live===6));
    assert.equal(run().status,'pass');
    assert.match(run([{event:'A',cause:'line.ended',ms:44}]).result.why,/Overlapping/);
    frames[1].cardTop++;
    assert.match(run().result.why,/moved/);
    frames[2].choice=true;
    assert.match(run().result.why,/choice/);
});
