import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../../checks/registry.json' with {type:'json'};
import check from '../../checks/live/sound.mjs';

test('a requested and started cue can still be silent or lack source evidence',()=>{
    const f={frame:1,ms:120,audio:2,requests:[{command:'ring',file:'bell',at:120,pan:0}],
        starts:[{what:'ring:bell',at:2,bus:'effects'}],voice:0,beds:0,master:[.12,.23],effects:[.1,.2]};
    const run=x=>check({frames:[{...f,...x}]},registry.checks.find(c=>c.live===3));
    assert.equal(run({}).status,'pass');
    assert.match(run({master:[0,0]}).result.why,/silent/);
    assert.match(run({requests:[{...f.requests[0],pan:.2}]}).result.why,/no reading.*side/);
    assert.match(run({starts:[]}).result.why,/missing/);
    assert.match(run({clips:[{what:'ring:bell',at:2,rms:0}]}).result.why,/silent/);
});
