import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import named from '../../checks/named.mjs';
import speaker from '../../checks/speaker.mjs';

const spec=n=>registry.checks.find(c=>c.live===n);
const nameFrames=()=>[0,1,2].map(frame=>({frame,ms:frame*1000/60,target:'windmill_sails',
    line:frame?'town.3.01':null,speaking:!!frame,pixels:79,depthM:12,pointingHand:true}));
const pair={frame:1,ms:16,line:'town.3.01',speaker:'tassel',listener:'rafi',speakerFace:23,listenerFace:7,
    clear:true,speakerDot:.9,listenerDot:.9,distanceM:2.5};

test('F1 · a named thing needs a pointing hand reading when named and until the line ends',()=>{
    const frames=nameFrames();
    assert.equal(named({frames},spec(1)).status,'pass');
    delete frames[2].pointingHand;
    assert.match(named({frames},spec(1)).result.why,/no reading.*hand/i);
    frames[2].pointingHand=false;
    assert.equal(named({frames},spec(1)).status,'fail');
    frames[2].pointingHand=true;
    delete frames[1].depthM;
    assert.match(named({frames},spec(1)).result.why,/no reading.*depth/i);
});

test('F1 · distance decides earshot even when the call declaration is missing',()=>{
    const run=change=>speaker({frames:[{...pair,...change}]},spec(2));
    assert.equal(run({}).status,'pass');
    assert.equal(run({distanceM:7.149}).status,'pass');
    assert.match(run({distanceM:23.978}).result.why,/distant call/);
    assert.match(run({distanceM:27}).result.why,/no reading.*distant call/i);
    assert.match(run({distanceM:null}).result.why,/no reading.*separation/i);
    assert.match(run({listenerDot:NaN}).result.why,/no reading.*facing/i);
    assert.match(run({speakerFace:undefined}).result.why,/no reading.*face/i);
    assert.match(run({clear:undefined}).result.why,/no reading.*sight/i);
});
