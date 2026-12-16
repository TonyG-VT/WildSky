import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import sound from '../../checks/live/sound.mjs';
import turns from '../../checks/live/turns.mjs';
import action from '../../checks/live/action.mjs';

function missing(check,n,data) {
    const row=check(data,registry.checks.find(c=>c.live===n));
    assert.equal(row.status,'fail');
    assert.match(row.result.why,/no reading/i);
}
test('F1 · sound needs an independent source, mirrored views and approach for a placed cue',()=>{
    missing(sound,3,{frames:[{frame:1,ms:100,audio:1,starts:[{what:'bell:hit',bus:'effects',at:1}],
        requests:[{command:'bell',file:'hit',pan:.2,at:100}],effects:[.15,.2],master:[.15,.2],voice:0,beds:0}]});
});
test('F1 · a missing background meter cannot establish audibility',()=>{
    missing(sound,3,{frames:[{frame:1,ms:100,audio:1,starts:[{what:'A',bus:'voice',at:1}],
        requests:[],line:'A',voice:.2,effects:[0,0],master:[.2,.2]}]});
});
test('F1 · a caption plan alone cannot establish voice counts, attention and cuts',()=>{
    const frames=['A','A',null,'B','B',null].map((line,i)=>({frame:i,ms:i*16,line,playing:!!line,card:line,
        cardTop:400,choice:false,voiceRms:line?.2:0,audio:i*.016,starts:[0,3].includes(i)?[{what:line,at:i*.016}]:[]}));
    missing(turns,6,{frames});
});
test('F1 · a logged tap with no measured level cannot establish a response',()=>{
    missing(action,8,{input:{frame:0,ms:0,accepted:true,shown:true},effects:1,saved:true,
        frames:[{frame:1,ms:16,sound:true,change:true,reaction:true}]});
});
