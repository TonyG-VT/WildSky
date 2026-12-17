import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import memory from '../../checks/memory.mjs';
import action,{arm} from '../../checks/action.mjs';

const spec=n=>registry.checks.find(c=>c.live===n);
const progress={orin:true},before={part:'town',progress,stored:progress,credits:['a']};
const visit={liveCapture:true,fingerprint:'visit',before,after:{...before,resumed:true},
    loadMs:300,reloadMs:900,frames:[{frame:1,ms:17,dt:16}]};
const story={name:'story',tier:'high',device:'webgl2',fingerprint:'visit',
    marks:{playing:1000},display:[987.2,1004.4,1104.4,1204.4,1287.5,1389.7,1406.4]};
const replay=dock=>memory({...visit,dock},spec(10));

test('Round 3 #5: a town pass cannot claim a dock reading without the story trace',()=>{
    const row=replay(undefined);
    assert.equal(row.status,'pass');
    assert.match(row.result.why,/no reading: dock/i);
    assert.equal(row.result.reading.dock.status,'no reading');
});

test('Round 3 #15: keep the display interval spanning playing separate from later stalls',()=>{
    const dock={...story,display:[962.4,1317.5,1334.2]};
    const row=replay(dock);
    assert.equal(row.status,'pass');
    assert.deepEqual(row.result.reading.dock.crossing,{startMs:-37.6,dt:355.1});
    assert.deepEqual(row.result.reading.dock.gaps,[]);
    assert.match(replay({...story,display:[1002,1019]}).result.why,/no reading.*crossing/);
});

test('Round 3 #15: the story trace must belong to the same sealed site',()=>{
    for (const fingerprint of [undefined,'another visit']) {
        const row=replay({...story,fingerprint});
        assert.equal(row.status,'fail');
        assert.match(row.result.why,/no reading: dock.*fingerprint/);
        assert.doesNotMatch(row.result.why,/KNOWN/);
    }
});

test('Round 3 #15: use World’s line 28 and its measured WebGL2 spread only',()=>{
    assert.match(spec(10).known[0].source,/NUMBERS\.md:28,/);
    for (const start of [287.5,287.9,288]) {
        const row=replay({...story,display:[987.2,1004.4,1104.4,1204.4,1000+start,1102.2+start]});
        if (start<=287.9) {
            assert.equal(row.status,'pass');
            assert.match(row.result.why,/KNOWN/);
        } else assert.equal(row.status,'fail');
    }
});

function click() {
    const input={frame:10,ms:1000,received:5000,audio:1,binding:'click',trusted:true,shown:true,
        accepted:true,early:false,scaleTips:4};
    const frames=[{frame:11,ms:1016.67,wall:5012,sound:true,tapRms:.2,tapLagMs:5,
        masterRms:.2,effectRms:.2,change:true,reaction:true,scaleTips:5}];
    return {liveCapture:true,input,effects:1,saved:true,stored:true,frames,followUp:[{scaleTips:5,saved:true}]};
}
const answer=run=>action(run,spec(8));

test('Round 3 #13: a tap below the measured floor fails even when an onset was logged',()=>{
    const run=click();
    assert.equal(answer(run).status,'pass');
    run.frames[0].tapRms=10**(-70/20);
    assert.equal(answer(run).status,'fail');
    assert.match(answer(run).result.why,/silent tap|quiet/);
});

test('Round 3 #14: a measured quiet tap is a sound fault, not a missing onset reading',()=>{
    const run=click();
    Object.assign(run.frames[0],{tapRms:10**(-70/20),tapLagMs:null});
    assert.match(answer(run).result.why,/silent tap|quiet/);
    assert.doesNotMatch(answer(run).result.why,/no reading/);
});

test('Round 3 #13: require one new scale tip, including later draws after the reply',()=>{
    for (const field of ['frames','followUp']) {
        const run=click();
        run[field][0].scaleTips++;
        assert.match(answer(run).result.why,/duplicate/i);
    }
    const run=click();
    run.followUp[0].scaleTips=run.frames[0].scaleTips=run.input.scaleTips;
    assert.match(answer(run).result.why,/missing.*scale/i);
    run.input.scaleTips=undefined;
    assert.match(answer(run).result.why,/no reading.*scale/i);
});

test('Round 3 #13: the page listener reads eligibility and scale tips at click receipt',async()=>{
    const previous=globalThis.window;
    let listener;
    globalThis.window={addEventListener:(name,fn)=>{if (name==='click') listener=fn;},removeEventListener(){}};
    // The test only arms the meter, so no sound node is started.
    const bus={connect(){},disconnect(){}};
    const context={createAnalyser:()=>({}),createChannelSplitter:()=>bus};
    const state={stage:{scaleTips:4},beaPromptVisible:true,spoken:[],
        save:{bea:{alonePrompted:true,aloneAnswered:false}}};
    const game={run:{jump:async()=>{}},morning:{place(){}},town:{state:()=>state},now:()=>1000,audioTime:()=>1,
        sound:()=>({started:[]}),soundTaps:()=>({master:{...bus,context},effects:bus,voice:bus,ducked:bus})};
    const ctx={game,draw:()=>10,inspector:{listeners:new Set()}};
    try {
        await arm(ctx);
        state.beaPromptVisible=false;
        listener({target:{closest:()=>true},isTrusted:true});
        assert.equal(ctx.answer.input.early,true);
        assert.equal(ctx.answer.input.scaleTips,4);
        const run=click();
        run.input.early=ctx.answer.input.early;
        assert.match(answer(run).result.why,/early/i);
    } finally {
        ctx.answer?.close();
        globalThis.window=previous;
    }
});
