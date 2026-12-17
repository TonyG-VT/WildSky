import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import * as audio from '../../checks/sound.mjs';
import turns from '../../checks/turns.mjs';
import {settings} from './support/settings.mjs';

const spec=n=>registry.checks.find(c=>c.live===n);
const listen=frames=>audio.default({frames,liveCapture:true},spec(3));
const talk=frames=>turns({frames,liveCapture:true},spec(6));
const line='town.3.01';
function speech({onset=90,mouth=90,card=0,logged=-17,masked=false}={}) {
    const at=1+logged/1000;
    const start={what:line,bus:'voice',at,edges:{first:0,last:0}};
    return Array.from({length:20},(_,frame)=>{
        const ms=frame*10,voice=ms<onset?0:.2;
        const litWord=ms<onset?-1:ms<150?0:1;
        const beds=masked && litWord===1?.3:.01;
        return {frame,ms,audio:1+ms/1000,playing:true,line,speaker:'tassel',wordScreen:0,wordCount:2,litWord,
            card:ms>=card?line:null,captionShown:ms>=card,mouthOpen:ms>=mouth,
            master:[.2,.2],effects:[0,0],beds,voice,starts:frame?[]:[start],requests:[],
            clips:[{...start,rms:voice,onset:ms>=onset?1000+onset:undefined}]};
    });
}
test('21 · quiet lead-in and a log one draw early do not move speech, caption or mouth',()=>{
    const r=listen(speech());
    assert.equal(r.status,'pass',r.result.why);
    assert.equal(r.result.reading.promises[0].mouthLagMs,0);
    assert.equal(r.result.reading.promises[0].audibleLagMs,90);
});
test('21 · mouth opening too late or too early fails, and a static or absent mouth cannot pass',()=>{
    for (const mouth of [60,120]) assert.match(listen(speech({mouth})).result.why,/mouth out of sync/);
    assert.match(listen(speech({mouth:Infinity})).result.why,/mouth never/);
    assert.match(listen(speech({mouth:0})).result.why,/held open/);
    assert.match(listen(speech().map(f=>({...f,mouthOpen:null}))).result.why,/no reading:.*mouth/);
});
test('21 · a caption visible only after speech starts fails even with a correct mouth',()=>{
    assert.match(listen(speech({card:100})).result.why,/caption late/);
    assert.equal(listen(speech({card:90})).status,'pass');
});
test('21 · lab mouth shape and the recording edge are independently measured',()=>{
    const actor={findByName:name=>name==='Mouth'?{enabled:true,getLocalScale:()=>({y:.011})}:null};
    assert.equal(audio.speakingShape(actor),false);
    actor.findByName=()=>({enabled:true,getLocalScale:()=>({y:.011+.041})});
    assert.equal(audio.speakingShape(actor),true);
    const pcm=new Float32Array(4800);
    pcm.fill(.5,0,960);
    const frames=speech();
    frames[0].clips[0].edges=audio.voiceEdges({sampleRate:48000,numberOfChannels:1,
        getChannelData:()=>pcm,length:pcm.length});
    assert.match(listen(frames).result.why,/cut off/);
});
test('4 · one buried word fails even when the other clears, a missing word meter cannot pass',()=>{
    assert.match(listen(speech({masked:true})).result.why,/voice masked/);
    assert.match(listen(speech().map(f=>f.litWord===1?{...f,master:[0,0]}:f)).result.why,/voice masked/);
    assert.match(listen(speech().map(f=>({...f,wordCount:3}))).result.why,/no reading:.*word/);
});
test('19 · a 12 ms click is on time even if the whole-draw meter does not clear until draw two',()=>{
    const start={what:'click:tap',at:1.011,bus:'effects'};
    const frames=[0,.00028,.00115].map((rms,frame)=>({frame,ms:16*frame,audio:1+.016*frame,
        voice:0,master:[.2,.2],effects:[rms,0],beds:0,starts:frame===1?[start]:[],
        requests:frame?[]:[{command:'click',file:'tap',at:0}],clips:frame?[{...start,rms,onset:1012}]:[]}));
    const r=listen(frames);
    assert.equal(r.status,'pass',r.result.why);
    assert.equal(r.result.reading.promises[0].heardFrame,1);
    for (const f of frames.slice(1)) f.clips[0].onset=1017;
    assert.match(listen(frames).result.why,/audible onset out of sync/);
});
test('17 · measured listening pose and the Director’s sound settings are explicit',()=>{
    assert.equal(settings.clockFarM,19.828);
    assert.equal(settings.soundFrameMs,16.67);
    assert.equal(settings.voiceTimingStart,'audibleWords');
    assert.equal(settings.audibleRms,.001);
});

function pair({gap=1400,choice=false}={}) {
    const frames=[];
    for (const [line,speaker,start] of [['A','one',0],['B','two',100+gap]]) {
        for (let i=0;i<=10;i++) {
            const ms=start+i*10,playing=i<10,voiceRms=playing?.2:0;
            const s={what:line,bus:'voice',at:start/1000};
            frames.push({frame:frames.length,ms,audio:ms/1000,line:playing?line:null,speaker,playing,
                starts:i?[]:[s],clips:playing?[{...s,rms:voiceRms}]:[],wordScreen:0,wordCount:2,litWord:i<5?0:1,
                voiceRms,voices:+playing,background:.05,buried:false,reaction:true,listenerDot:1,
                cut:false,choice:choice&&!playing,card:playing?line:null,cards:+playing,cardTop:900,cardLeft:600,cardSlide:0});
        }
    }
    return frames;
}
test('3 · the card must hold still horizontally, including during its vertical entrance',()=>{
    const frames=pair();
    assert.equal(talk(frames).status,'pass');
    frames[1].cardLeft++;
    assert.match(talk(frames).result.why,/Caption moved within A/);
    delete frames[1].cardLeft;
    assert.match(talk(frames).result.why,/no reading: caption position/);
});
test('4 · check 6 reads every word, including the whole final line',()=>{
    const frames=pair();
    for (const f of frames) if (f.line==='B' && f.litWord===1) f.background=.3;
    assert.match(talk(frames).result.why,/B buried/);
});
test('16 · automatic turns use both ends of the measured Slow range, player choice time is free',()=>{
    assert.equal(talk(pair({gap:1580})).status,'pass');
    assert.match(talk(pair({gap:4000})).result.why,/Above slow talk pace/);
    assert.equal(talk(pair({gap:4000,choice:true})).status,'pass');
    assert.equal(talk(pair({gap:890,choice:true})).status,'pass');
    assert.equal(talk(pair({gap:890}).map(f=>({...f,speaker:'one'}))).status,'pass');
});
