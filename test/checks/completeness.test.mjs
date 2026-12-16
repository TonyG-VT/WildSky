import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import {result} from '../../checks/adapter.mjs';
import progress from '../../checks/live/progress.mjs';
import camera from '../../checks/live/camera.mjs';
import memory from '../../checks/live/memory.mjs';
const spec=n=>registry.checks.find(c=>c.live===n);
const missing=row=>{
    assert.equal(row.status,'fail');
    assert.match(row.result.why,/no reading/i);
};
test('F1 absent draw times say no reading',()=>{
    missing(result(spec(1),{}, {},[],[]));
    missing(result(spec(1),{}, {},[],[{frame:1,ms:null}]));
});
test('F1 a missing credit log is not the same as zero credits',()=>{
    const seats=['lift','rover','lamp'].map((gearlingId,i)=>({gearlingId,padId:'pad.0'+(i+1)}));
    missing(progress({frames:[{frame:0,ms:0,board:0,seats:3,perches:seats,saved:seats,chalk:[0],marks:[]}]},spec(7)));
});
test('F1 camera cannot pass with a missing sample, even inside the 0.5% allowance',()=>{
    const frames=Array.from({length:200},(_,i)=>({frame:i,ms:i*16,glance:i<1?'mill':null,weight:i?0:1,angle:0,fraction:.9}));
    delete frames[14].fraction;
    missing(camera({frames,inputMs:0},spec(9)));
});
const visit={part:'town',progress:{orin:true},stored:{orin:true},credits:['roost.held-on']};
const replay=(dt,extra={})=>memory({frames:dt.map((dt,i)=>({frame:i,ms:i*16.667,dt})),loadMs:500,reloadMs:900,
    before:visit,after:{...visit,resumed:true},...extra},spec(10));
test('F1 invalid timing or missing save evidence fails as no reading',()=>{
    missing(replay([16,NaN,16]));
    missing(replay([16],{after:{...visit,resumed:true,stored:null}}));
});
test('F2 cold diagnostic can pass at TIE-3 boundaries with a mean below 60',()=>{
    const times=Array(95).fill(1000/60).concat(17,17,17,17,20);
    assert.equal(replay(times).status,'pass');
    times[0]=17;
    assert.match(replay(times).result.why,/Frame rate/);
    times[0]=16;
    times[98]=20;
    assert.match(replay(times).result.why,/Frame rate/);
});
