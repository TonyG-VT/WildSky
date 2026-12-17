import test from 'node:test';
import assert from 'node:assert/strict';
import * as play from './play.mjs';
import {deckSeams,motionReadings} from './support/motion/reader.mjs';
import contact from '../../checks/contact.mjs';
import registry from '../../checks/registry.json' with {type:'json'};
const board=(x,z=0,name='Deck board',y=0,h=.07)=>({name,enabled:true,render:{meshInstances:[
    {aabb:{center:{x,y,z},halfExtents:{x:.235,y:h,z:1}}}
]}});
const visit=(nodes,spacingMm=10)=>{
    const seams=deckSeams({find:fn=>nodes.filter(fn)},spacingMm);
    return contact({frames:[{frame:1,ms:0,seams}]},registry.checks.find(c=>c.live===5));
};
test('R3 #6 · read both deck declarations, never infer spacing from measured gaps',()=>{
    const data=play.deckDeclarations();
    assert.equal(data.brake,10);
    assert.equal(data.roost,3);
    assert.equal(visit([board(0),board(.48)],null).status,'fail');
    assert.equal(visit([board(0),board(.48)],data.brake).status,'pass');
    assert.equal(visit([board(0),board(.49)],data.brake).status,'fail');
});
test('R3 #6 · only long edges get the declared spacing, with one millimetre either way',()=>{
    for (const gap of [9,10,11]) assert.equal(visit([board(0),board(.47+gap/1000)]).status,'pass');
    for (const gap of [8,12]) assert.equal(visit([board(0),board(.47+gap/1000)]).status,'fail');
    assert.equal(visit([board(0),board(0,2.01)]).status,'fail');
    assert.equal(visit([board(0),board(0,2.001)]).status,'pass');
});
test('R3 #6 · joists, rail and upright cannot float away from the deck',()=>{
    for (const name of ['Deck joist','Deck rail','Deck upright']) {
        const s=name.endsWith('joist')?-1:1;
        assert.equal(visit([board(0),board(.48),board(0,0,name,s*.14)]).status,'pass');
        assert.equal(visit([board(0),board(.48),board(0,0,name,s*.15)]).status,'fail');
    }
});
test('R3 #6 · a wheel dipping through a spaced deck still fails',()=>{
    const [track]=motionReadings([0,1].map(frame=>({frame,ms:frame*1000/60,bodies:[
        {kind:'gearling',id:'rover',gapMm:0,position:[0,0,0],pose:[frame],
            wheels:[{at:[0,.07,0],radius:.079,q:[0,0,0,1],deckTop:0}]}
    ]})));
    assert.ok(track.faults.wheelSinkMm);
});
