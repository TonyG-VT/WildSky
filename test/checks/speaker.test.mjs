import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import check from '../../checks/live/speaker.mjs';
test('an unseen or unanswered far call fails even with a clear direct ray',()=>{
    const f={frame:23,ms:380,line:'town.3.03',speakerFace:23,listenerFace:7,clear:true,
        speakerDot:.9,listenerDot:.9,distanceM:27,farCall:true,reason:'scaffold',reply:'town.3.04'};
    const run=change=>check({frames:[{...f,...change}]},registry.checks.find(s=>s.live===2));
    assert.equal(run({}).status,'pass');
    assert.match(run({speakerFace:0}).result.why,/missing speaker/);
    assert.match(run({reply:null}).result.why,/unanswered/);
    assert.match(run({clear:false}).result.why,/line of sight/);
});
