import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import registry from '../../checks/registry.json' with {type:'json'};
import defaults from '../../checks/default-checks.json' with {type:'json'};
import {directionLog,installDefaults} from '../../checks/adapter.mjs';

test('all executable files have a registry row, including the reader and adapter',async()=>{
    assert.equal(registry.version,1);
    assert.equal(registry.defaults,'0.4.0');
    assert.equal(defaults.list.version,registry.defaults);
    const rows=registry.checks;
    assert.equal(new Set(rows.map(c=>c.id)).size,26);
    const stock=rows.filter(c=>!c.live);
    assert.deepEqual(stock.map(c=>c.id),defaults.checks.map(c=>c.id));
    assert.equal(stock.filter(c=>c.look?.packet && c.look.fail_if).length,7);
    const files=readdirSync(new URL('../../checks/',import.meta.url),{recursive:true})
        .filter(f=>/\.(?:[cm]?[jt]sx?|py|sh|zsh|check\.json)$/.test(f));
    assert.deepEqual(new Set(rows.map(c=>c.file)),new Set(files));
    for (const r of rows) for (const key of ['reads','limit','source','watcher','version']) assert.ok(r[key],r.id);
    const live=rows.filter(c=>c.live);
    assert.deepEqual(live.map(c=>c.live),[1,2,3,4,5,6,7,8,9,10]);
    for (const r of live) {
        const m=await import('../../checks/'+r.file);
        assert.equal(typeof m.capture,'function');
        assert.equal(typeof m.default,'function');
    }
});

test('consume history once and unsubscribe on a runner change',()=>{
    const game={},listeners=new Set(),log=directionLog(game);
    assert.equal(log.current(),undefined);
    game.direction={events:()=>[{id:'first',applications:[]}],subscribe:fn=>{
        listeners.add(fn);
        return ()=>listeners.delete(fn);
    }};
    assert.equal(log.current().id,'first');
    for (const fn of listeners) fn({id:'second',applications:[{channel:'sound',event:'second'}]});
    assert.equal(log.current().id,'second');
    game.direction={...game.direction,events:()=>[]};
    log.current();
    assert.equal(listeners.size,1);
    log.close();
    assert.equal(listeners.size,0);
    assert.equal(log.events.length,2);
});

test('build-checks sees seconds, monotonic sequence, declared moments and the actual save',()=>{
    globalThis.window={};globalThis.innerWidth=1920;globalThis.innerHeight=1080;
    const inspector={listeners:new Set()};
    const game={ready:true,errors:[],now:()=>1234,captions:()=>({line:null}),sound:()=>({started:[]}),
        run:{state:()=>({current:'town'}),parts:()=>[{id:'town'}]},
        save:{read:()=>({sections:{run:{current:'ferry'}}})}};
    const stage={declared:()=>({first:'start'}),draw:()=>({frame:{cut:0},track:{actors:[],solids:[]}})};
    const close=installDefaults(game,inspector,stage);
    const h=window.__checks;
    assert.equal(h.ready,false);
    for (const read of inspector.listeners) read({root:{find:()=>[],findComponents:()=>[]}});
    assert.equal(h.ready,true);
    assert.deepEqual(h.declared().moments,['start','town']);
    assert.equal(h.frame().resume_moment,'ferry');
    assert.equal(h.frame().t,1.234);
    assert.deepEqual(h.events(0),[{kind:'moment',id:'town',seq:1,t:1.234}]);
    assert.deepEqual(h.events(1),[]);
    close();
    assert.equal(inspector.listeners.size,0);
});
