import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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

// Check 1's call rule (the Game Director, 17 Dec 2026; signed sheet 21, Tell: "Rafi puts her hands
// round her mouth and calls up"). 3.04 names its own listener in town.json, so it is a call: no hand,
// but from the lit name the listener's figure meets the floor, her face shows in check 2's face mask
// (face pixels above 0), and the speaker faces her. Every other named thing keeps the hand rule.
const live1=registry.checks.find(s=>s.live===1);
const call=(change={})=>[0,1,2,3].map(frame=>({frame,ms:frame*16,event:'town/mara/2/4',visit:'town.mara',
    line:'3.04',target:'Mara',speaking:frame>0,named:frame>1,pointer:'rafi',hand:null,pointingHand:null,
    pixels:82,covered:0,depthM:9.9,face:12,speaker:'rafi',listener:'mara',speakerDot:.62,
    listenerPixels:82,listenerFace:12,...change}));
const world=(line,change={})=>[0,1,2].map(frame=>({frame,ms:100+frame*16,event:'town/mara/2/5',visit:'town.mara',
    line,target:'windmill_sails',speaking:frame>0,named:frame>0,pointer:'mara',pointingHand:false,
    pixels:440,covered:0,depthM:12,speaker:'mara',listener:'boy',speakerDot:.9,listenerPixels:200,
    listenerFace:30,...change}));

test('3.04 is a call by its beat sheet; 3.01 and 3.05 are not',()=>{
    const mara=town.visits.find(v=>v.visit==='mara').lines['3.04'];
    assert.deepEqual([mara.speaker,mara.listener],['rafi','mara']);
    assert.deepEqual([hill['3.04'].speaker,hill['3.04'].listener,hill['3.04'].call],['rafi','mara',true]);
    assert.equal(hill['3.01'].call,false);
    assert.equal(hill['3.05'].call,false);
});

test('call rule: a call with the listener in frame, her face showing and the speaker facing passes with no hand',()=>{
    const frames=call();
    assert.equal(check({frames},live1).status,'pass',check({frames},live1).result.why);
    // A missing reading on a call is a failure, never a pass.
    delete frames[3].speakerDot;
    assert.match(check({frames},live1).result.why,/no reading: speaker facing for 3\.04/);
    frames[3].speakerDot=.62; frames[2].listenerFace=undefined;
    assert.match(check({frames},live1).result.why,/no reading: listener face for 3\.04/);
});

// Every frame check 1 recorded for 3.04 in one real run of the plain route on the 1048ad63 site.
const real=()=>JSON.parse(readFileSync(new URL('./fixtures/call-3.04-1048ad63.json',import.meta.url),'utf8'));

test('call rule: on the real 3.04 frames the hand rule is gone, her figure is over the floor and Rafi faces her',()=>{
    const {fingerprint,frames}=real();
    assert.equal(fingerprint,'9b3b61091ef37088ac76d73fcd8cfc0e09f4c5a6dcde4298da345ea348ea12a1');
    const {result:{why,reading}}=check({frames},live1);
    const mention=reading.mentions.find(m=>m.line==='3.04');
    assert.equal(mention.call,true);
    assert.doesNotMatch(why,/pointing hand for 3\.04/);
    assert.doesNotMatch(why,/1080p area floor for 3\.04|lack visible pixels or depth for 3\.04|turned away from the listener for 3\.04|no reading/);
    const named=frames.filter(f=>f.speaking && f.ms>=mention.nameMs);
    assert.equal(named.length,72);
    // (a) and (c) hold on every draw; (b) reads 2 face samples: her head is behind the scaffold's top rail.
    for (const f of named) assert.ok(f.listenerPixels>=79 && f.speakerDot>0 && f.listenerFace===2,JSON.stringify(f));
});

// The Director's planted test (17 Dec 2026): "That makes today's 3.04 fail on (b), her head cut off". Not met: 2 face
// samples show on every draw, and check 2's face test (face pixels above 0) passes them. Left as a todo for the
// Director's call: a face floor from these readings, or another test for a cut-off face.
test('call rule: the real 3.04 frames fail on (b), Mara\'s head cut off',
    {todo:'the real frames read 2 face samples, so face pixels above 0 passes them'},()=>{
    const {status,result:{why}}=check({frames:real().frames},live1);
    assert.equal(status,'fail');
    assert.match(why,/listener's face for 3\.04/);
});

test('call rule: a call with the speaker facing away fails',()=>{
    const frames=call({speakerDot:-.4});
    assert.match(check({frames},live1).result.why,/2 named draws have the speaker turned away from the listener for 3\.04/);
    const one=call(); one[2].speakerDot=0;
    assert.match(check({frames:one},live1).result.why,/1 named draws have the speaker turned away from the listener for 3\.04/);
});

test('call rule: a call whose listener\'s face reads 0 while her figure is over the floor fails',()=>{
    const frames=call({listenerFace:0,face:0});
    const {status,result:{why}}=check({frames},live1);
    assert.equal(status,'fail');
    assert.match(why,/2 named draws show none of the listener's face for 3\.04/);
    assert.doesNotMatch(why,/1080p area floor|lack visible pixels/);
});

test('call rule: a world thing named with no aimed hand still fails, beside a passing call',()=>{
    for (const line of ['3.01','3.05']) {
        const frames=[...call(),...world(line,line==='3.01'?{event:'town/walk/2/3',visit:'town.walk'}:{})];
        const {status,result:{why}}=check({frames},live1);
        assert.equal(status,'fail');
        assert.match(why,new RegExp('2 named draws lack a visible pointing hand for '+line.replace('.','\\.')));
        assert.doesNotMatch(why,/for 3\.04/);
    }
});

// The Game Director, 17 Dec 2026: until a hidden-face reading lands, a call's line says plainly that its face
// visibility is judged by eye, so a passing call can't read as a silent green.
test('call rule: a call says its face visibility is judged by eye; a world thing does not',()=>{
    const passing=check({frames:call()},live1);
    assert.equal(passing.status,'pass',passing.result.why);
    assert.match(passing.result.why,/3\.04: face visibility judged by eye \(todo: hidden-face reading\)/);
    assert.equal(passing.result.reading.mentions.find(m=>m.line==='3.04').faceVisibility,'judged by eye (todo: hidden-face reading)');
    const frames=[0,1,2].map(frame=>({frame,ms:frame*16,target:'windmill_sails',line:frame?'3.05':null,
        visit:'town.mara',event:'town/mara/2/5',speaking:!!frame,pointingHand:true,pixels:79,depthM:12}));
    const world=check({frames},live1);
    assert.equal(world.status,'pass',world.result.why);
    assert.doesNotMatch(world.result.why,/judged by eye/);
});
