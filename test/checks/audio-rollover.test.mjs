import assert from 'node:assert/strict';
import test from 'node:test';
import * as sound from '../../checks/live/sound.mjs';

for (const capacity of [2000,500]) test('F14 · '+capacity+'-entry ring still records identical adjacent starts once each',()=>{
    const rows=Array.from({length:capacity},()=>({at:1,what:'bell'}));
    const read=sound.cursor(rows.slice());
    const one={at:1,what:'bell'};
    rows.push(one);
    rows.shift();
    assert.deepEqual(read(rows.slice()),[one]);
    assert.deepEqual(read(rows.slice()),[]);
    const two={at:1,what:'bell'},three={at:1,what:'bell'};
    assert.deepEqual(read([...rows.slice(2),two,three]),[two,three]);
});
