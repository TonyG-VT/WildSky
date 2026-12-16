import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import check from '../../checks/live/turns.mjs';

test('a slow handoff respects runner end events, cards, cuts and choices',()=>{
    const frames=['A','A',null,'B','B',null].map((line,i)=>{
        const ms=i*16+(i>=3?1300:0);
        return {frame:i,ms,line,playing:!!line,listenerDot:1,choice:false,cut:false,buried:false,reaction:true,
            voices:line?1:0,cards:line?1:0,card:line,cardTop:400,cardSlide:0,voiceRms:line?.2:0,background:0,
            audio:ms/1000,starts:i===0||i===3?[{what:line,at:ms/1000}]:[],event:line};
    });
    const run=(events=[])=>check({frames,events},registry.checks.find(c=>c.live===6));
    assert.equal(run().status,'pass');
    assert.match(run([{kind:'signal',event:'A',cause:'line.ended',ms:1400}]).result.why,/Overlapping/);
    frames[1].cardTop++;
    assert.match(run().result.why,/moved/);
    frames[3].choice=true;
    assert.match(run().result.why,/choice/);
    frames[3].cut=true;
    assert.match(run().result.why,/incomplete cut/);
});
