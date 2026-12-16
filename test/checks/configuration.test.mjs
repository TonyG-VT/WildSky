import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import registry from '../../checks/registry.json' with {type:'json'};
import progress from '../../checks/progress.mjs';

test('F13 slate uses counted state, then the fixed group subtotals',()=>{
    const group=['lift','rover','lamp','crawler','flyer','hopper','digger','tractor','grabber','paddleboat'];
    function run(n,counted,board) {
        const seats=group.slice(0,n).map((gearlingId,i)=>({gearlingId,padId:'pad.'+String(i+1).padStart(2,'0')}));
        return progress({frames:[{frame:1,ms:0,seats:n,board,perches:seats,saved:seats,
            chalk:[board],credits:['roost.held-on'],marks:[],counted}]},registry.checks.find(c=>c.live===7)).status;
    }
    for (let n=1;n<5;n++) {
        assert.equal(run(n,false,0),'pass');
        assert.equal(run(n,true,n),'pass');
        assert.equal(run(n,true,0),'fail');
        assert.equal(run(n,false,n),'fail');
    }
    for (let n=5;n<=10;n++) assert.equal(run(n,false,n>=10?10:n>=8?8:5),'pass');
});
test('F15 one settings object for unrated limits and reading windows',async()=>{
    const {settings}=await import('./support/settings.mjs');
    for(const key of ['targetPixels','earshotM','hoverMm','sinkNoiseMm','freezeMs','sineResidual',
        'effectsMs','perchToleranceM','captionEntryMs','captionEntryPx','namedDraws','speakerDraws',
        'soundDraws','turnDraws','bodyDraws','walkDraws','roostDraws','actionDraws','actionWaitDraws',
        'memoryMinMs','memoryMaxMs','memoryDraws','helpSearchDraws','helpLeadDraws','touchDraws'])
        assert.ok(settings[key]>0,key);
    assert.ok(Object.isFrozen(settings));
    for(const row of registry.checks.filter(c=>c.live)){
        assert.match(row.source,/settings\.mjs/);
        assert.ok(row.missing,row.id);
    }
});
test('F16 the 16 defaults name the deciding script and the wiring can enumerate every script',()=>{
    const stock=registry.checks.filter(c=>!c.live);
    assert.equal(stock.length,16);
    for(const row of stock) assert.equal(row.file,'default_checks.mjs',row.id);
    const files=readdirSync(new URL('../../checks/',import.meta.url));
    assert.deepEqual(new Set(files),new Set(['registry.json',...registry.checks.map(c=>c.file)]));
    for(const path of files) assert.match(path,/^(registry\.json|[ -~]+\.mjs)$/);
});
test('F17 address reads PORT and defaults to 5491 without starting a browser',async()=>{
    const {address}=await import('./play.mjs');
    assert.equal(address({}),'http://127.0.0.1:5491');
    assert.equal(address({PORT:'5544'}),'http://127.0.0.1:5544');
    for(const PORT of ['bad','0','5491/other','65536']) assert.throws(()=>address({PORT}),/PORT/);
});
