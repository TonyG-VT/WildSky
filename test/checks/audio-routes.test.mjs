import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import * as sound from '../../checks/sound.mjs';
import turns from '../../checks/turns.mjs';
import * as action from '../../checks/action.mjs';

const spec=n=>registry.checks.find(c=>c.live===n);
const mix={master:[.2,.2],effects:[0,0],voice:0,beds:.01};
test('F7 · silent lead-in measured independently of a start logged on time',()=>{
    const frames=Array.from({length:6},(_,i)=>({...mix,frame:i,ms:i*16,audio:i*.016,requests:[],line:'A',playing:true,
        starts:i?[]:[{bus:'voice',what:'A',at:0}],voice:i>=3?.2:0}));
    assert.match(sound.default({frames},spec(3)).result.why,/audible.*out of sync/);
    frames[1].voice=.2;
    assert.equal(sound.default({frames},spec(3)).status,'pass');
    frames.forEach(f=>f.beds=.3);
    assert.match(sound.default({frames},spec(3)).result.why,/masked/);
});
test('F7 · source in camera space, mirrored stereo and approach, independent of game pan',()=>{
    // follow-sound/READY.md:46–50 mirrored 3D ears and rise.
    const gain=dB=>10**(dB/20);
    const frames=[[-34.757,-36.531],[-36.551,-34.714],[-36.551+9.065,-34.714+9.065]].map((db,i)=>({
        ...mix,frame:i,ms:i*300,audio:i*.3,beds:0,voice:0,effects:db.map(gain),
        camera:{position:[0,0,0],forward:[i?-1:1,0,0]},listener:[0,0,i===2?-6:0],
        starts:[{bus:'effects',what:'orin-clock-click:bell',at:i*.3}],
        requests:[{command:'orin-clock-click',file:'bell',pan:0,at:i*300,source:[0,0,-12]}]}));
    const read=()=>sound.default({frames},spec(3));
    assert.equal(read().status,'pass',read().result.why);
    frames[1].effects.reverse();
    assert.match(read().result.why,/side/);
    frames[1].effects.reverse();
    frames[2].effects=[.001,.002];
    assert.match(read().result.why,/approach/);
});
function exchange(gap=1290) {
    // Equal-duration samples, 1.29 s between the end of A and start of B at -40 dBFS.
    return Array.from({length:100+gap/10+101},(_,i)=>{
        const active=i<100 || (i>=100+gap/10 && i<200+gap/10),ms=i*10;
        const line=active?(i<100?'A':'B'):null;
        return {frame:i,ms,audio:ms/1000,line,playing:active,card:line,choice:false,cardTop:900,
            cardSlide:0,background:.01,voices:+active,cards:+active,cut:false,buried:false,listenerDot:.7,reaction:active,
            voiceRms:active?.2:0,starts:i===0||i===100+gap/10?[{what:line,bus:'voice',at:ms/1000}]:[]};
    });
}
const readTurns=frames=>turns({frames},spec(6));
test('F8 · slow handoff at 1290 ms, with actual overlapping sources, attention and response faults',()=>{
    const clean=readTurns(exchange());
    assert.equal(clean.status,'pass',clean.result.why);
    assert.match(readTurns(exchange(890)).result.why,/slow/);
    const frames=exchange();
    frames[230].voices=2;
    frames[30].listenerDot=-1;
    frames.forEach(f=>f.reaction=false);
    const why=readTurns(frames).result.why;
    for (const fault of [/Stacked/,/listener/,/reaction/]) assert.match(why,fault);
});
test('F8 · only the designed caption entry is allowed',()=>{
    const frames=exchange();
    for (const f of frames.slice(0,25)) {
        f.cardSlide=12*(1-f.ms/250);
        f.cardTop+=f.cardSlide;
    }
    assert.equal(readTurns(frames).status,'pass');
    const moving=exchange();
    for (const f of moving.slice(0,100)) {
        f.cardSlide=12*(1-f.ms/1000);
        f.cardTop+=f.cardSlide;
    }
    assert.match(readTurns(moving).result.why,/moved/);
    frames[40].cardTop-=2;
    assert.match(readTurns(frames).result.why,/moved/);
});
test('F9 · a binding needs page receipt, a measured tap and a completed save',()=>{
    const data={input:{frame:1,ms:10,accepted:true,shown:true,binding:'click',trusted:true},effects:1,saved:true,
        frames:[{frame:2,ms:25,change:true,reaction:true,sound:true,tapRms:0,masterRms:.2}],
        followUp:[{frame:3,ms:40,saved:true}],stored:true};
    const read=()=>action.default(data,spec(8));
    assert.match(read().result.why,/silent/);
    data.frames[0].tapRms=.1;
    assert.equal(read().status,'pass',read().result.why);
    data.followUp=[];
    assert.match(read().result.why,/no reading/);
});
test('F9 · Playwright runs the visible Bea binding',async()=>{
    const clicks=[];
    const page={keyboard:{press:async()=>{}},waitForFunction:async()=>{},
        locator:selector=>({click:async()=>clicks.push(selector)})};
    await action.play({page,collect:async()=>({shown:true})});
    assert.deepEqual(clicks,['[data-reply="bea-who-me"]']);
});
