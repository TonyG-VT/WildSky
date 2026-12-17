import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import progress from '../../checks/progress.mjs';
import camera from '../../checks/camera.mjs';
import memory from '../../checks/memory.mjs';
const spec=n=>registry.checks.find(c=>c.live===n);
const seats=['lift','rover','lamp'].map((gearlingId,i)=>({gearlingId,padId:'pad.0'+(i+1)}));
const credits=['roost.held-on'];
const f={frame:1,ms:17,seats:3,board:0,counted:false,chalk:[0],total:3,perches:seats,saved:seats,credits,marks:[]};
const arrive={...f,arrivals:[{id:credits[0],visible:true,bodies:seats.map(s=>s.gearlingId)}]};
const reload={...f,arrivals:[],resumed:true};

test('F10 roost needs new visible seats, the same saved arrival on reload and no repeated arrival',()=>{
    const run=(first,second)=>progress({route:'roost',priorCredits:[],frames:[first,second]},spec(7));
    assert.equal(run(arrive,reload).status,'pass');
    assert.match(run({...arrive,arrivals:[]},reload).result.why,/no reading/);
    assert.match(run(arrive,{...reload,resumed:false}).result.why,/reload/);
    assert.match(run(arrive,{...reload,credits:['other']}).result.why,/credit/i);
    assert.match(run(arrive,{...reload,arrivals:arrive.arrivals}).result.why,/Duplicate/);
    assert.match(run({...arrive,total:undefined},reload).result.why,/no reading/);
});
test('F10 do not accept a pause that advances or a replay that changes credits',()=>{
    const progress={orin:true}, before={part:'town',progress,stored:progress,credits};
    const checkpoint={frame:1,ms:30,credits,paused:true};
    const run=(pause,replayed=credits)=>memory({route:'persistence',before,after:{...before,resumed:true},
        pause,replay:{...checkpoint,paused:false,credits:replayed},loadMs:300,reloadMs:900,frames:[{frame:1,ms:17,dt:16}]},spec(10));
    const pause=[checkpoint,{...checkpoint,frame:2}];
    assert.equal(run(pause).status,'pass');
    assert.match(run([]).result.why,/no reading/);
    assert.match(run([checkpoint,{...checkpoint,ms:46,frame:2}]).result.why,/pause/i);
    assert.match(run(pause,[...credits,...credits]).result.why,/replay/i);
});
const frame=(i,glance,weight=0)=>({frame:i,ms:i*1000/60,glance,weight,angle:glance?35:0,fraction:.8,position:[0,0,i/60]});
test('F10 help must end even with no key and drag follow must start at two seconds',()=>{
    const frames=[frame(0,'mill',1),frame(1,null)];
    const idle=[frame(0,'mill',1),frame(469,null)];
    const drag=wait=>Array.from({length:130},(_,i)=>({...frame(i,null),held:i===0,touchMoving:i>0,lookYaw:30,behind:i>wait?10:0}));
    const run=(automatic,touch,moving=frames)=>camera({route:'help',frames:moving,inputMs:0,automatic,touch},spec(9));
    assert.equal(run(idle,drag(120)).status,'pass');
    assert.match(run([idle[0],frame(481,null)],drag(120)).result.why,/8 s/);
    assert.match(run(idle,drag(40)).result.why,/drag/);
    assert.match(run(idle,drag(130)).result.why,/drag/);
    assert.match(run(idle,[]).result.why,/no reading/);
    assert.match(run(idle,drag(120),frames.map(f=>({...f,position:[0,0,0]}))).result.why,/control/);
});

test('Director: mark the two measured dock stalls KNOWN and fail another anywhere else',()=>{
    const progress={orin:true}, before={part:'town',progress,stored:progress,credits};
    const story={name:'story',tier:'high',device:'webgpu',marks:{playing:1000},
        display:[1367.2,1468,1568.7,1585]};
    const run=dock=>memory({before,after:{...before,resumed:true},loadMs:300,reloadMs:900,
        frames:[{frame:1,ms:17,dt:16}],dock},spec(10));
    const row=run(story);
    assert.equal(row.status,'pass');
    assert.match(row.result.why,/KNOWN.*NUMBERS\.md/);
    assert.deepEqual(row.result.reading.dock.gaps.map(g=>[g.status,g.startMs,g.dt]),
        [['KNOWN',367.2,100.8],['KNOWN',468,100.7]]);
    const extra=run({...story,display:[...story.display,1686]});
    assert.equal(extra.status,'fail');
    assert.match(extra.result.why,/585.*101 ms/);
    assert.match(extra.result.why,/KNOWN/);
    assert.equal(run({...story,tier:'low'}).status,'fail');
    assert.equal(run({...story,display:[1367.2,1470]}).status,'fail');
    assert.equal(run({...story,device:'webgl2',display:[1287.9,1390.1]}).status,'pass');
    assert.match(run({...story,marks:{}}).result.why,/no reading/);
});
