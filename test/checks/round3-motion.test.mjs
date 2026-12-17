import test from 'node:test';
import assert from 'node:assert/strict';
import {motionReadings} from './support/motion/reader.mjs';
import {settings} from './support/settings.mjs';
import {result} from './support/adapter.mjs';
import registry from '../../checks/registry.json' with {type:'json'};

const track=make=>motionReadings(Array.from({length:settings.bodyDraws},(_,i)=>({
    frame:i,ms:i*1000/60,bodies:[{id:'test',kind:'person',position:[0,0,0],pose:[i],...make(i*1000/60,i)}]
})))[0];
const loop=bob=>track(t=>({kind:'tassel',id:'tassel',bob:bob(t),eyes:[[0,0,0,1]],tailLocal:[t/1000,0,0]}));
const ease=x=>x*x*(3-2*x);

test('R3 #7 · repeated eased and baked loops at whole and fractional sample periods',()=>{
    for (const period of [2500,1500/.97]) {
        const trace=loop(t=>.02*ease(1-Math.abs(2*(t%period)/period-1)));
        assert.ok(trace.faults.lifelessFloatMm);
        assert.ok(Math.abs(trace.float.periodMs-period)<1000/60);
    }
    const key=i=>.02*Math.sin(2*Math.PI*i/(24*2.5));
    assert.ok(loop(t=>{
        const k=t*24/1000, j=Math.floor(k);
        return key(j)+(k-j)*(key(j+1)-key(j));
    }).faults.lifelessFloatMm);
    assert.ok(!loop(t=>.02*Math.sin(t/100)+.01*Math.sin(t/311)).faults.lifelessFloatMm);
});
test('R3 #8 · both measured good staging examples constrain the common floor',()=>{
    assert.match(registry.checks.find(c=>c.live===1).source,/greeting\/READY.md:515/);
    assert.equal(settings.targetPixels1080,Math.min(734,79)*36);
});
test('R3 #9 · allow measured noise on either side of contact, still reject now-buffer hover',()=>{
    const planted=gapMm=>track(()=>({id:'boy',kind:'boy',gapMm,
        boots:[0,1].map(()=>({vertices:1,gapMm,ankle:[0,0,0]}))}));
    assert.ok(!planted(4.165578746384072+settings.sinkNoiseMm).faults.hoverMm);
    assert.ok(!planted(4.166511747832304).faults.hoverMm);
    assert.ok(planted(18.78642).faults.hoverMm);
});
test('R3 #10 · sub-precision flicker cannot hide a frozen pose, cumulative movement counts',()=>{
    const pose=a=>[0,0,0,0,Math.sin(a/2),0,Math.cos(a/2)];
    const still=track((t,i)=>({pose:pose((i%2)*.001*Math.PI/180)}));
    assert.ok(still.faults.freezeMs);
    assert.ok(!track((t,i)=>({pose:pose(i*.001*Math.PI/180)})).faults.freezeMs);
});
test('R3 #11 · runner preview and preview.ended each apply all five channels to their own draw',()=>{
    const entry=kind=>({kind,ms:1,id:kind,draw:1,applications:['camera','caption','animation','sound','input']
        .map(channel=>({event:kind,channel}))});
    for (const kind of ['preview','preview.ended']) {
        const events=[entry('beat.enter'),entry(kind)];
        const status=()=>result({}, {events,runnerAttached:true},{},[],[{frame:1,ms:1}]).status;
        assert.equal(status(),'pass');
        events[1].applications.pop();
        assert.equal(status(),'fail');
    }
});
test('R3 #17 · rotor and local ray limits use measured or authored values',()=>{
    assert.equal(settings.poweredRps,.01);
    assert.equal(settings.supportAboveM,.45);
    assert.equal(settings.clockFarM,19.828);
});
