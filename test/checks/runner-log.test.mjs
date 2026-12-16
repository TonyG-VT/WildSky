import test from 'node:test';
import assert from 'node:assert/strict';
import {directionLog,drawContext,result} from '../../checks/adapter.mjs';

// runner-2/events.json. Enter events own applications, signals refer to an event.
const id='ferry/greeting/1/2',ms=1166.6;
const beat={id,kind:'beat.enter',cause:'framed',part:'ferry',visit:'greeting',beat:'Greet',
    variant:'restart',revision:4,ms,draw:40,choice:null,line:'1.01',
    applications:['camera','animation','sound','caption','input'].map((channel,i)=>({
        channel,action:['pair','greet','1.01','line','steer'][i],event:id
    }))};
test('a runner replays history, sends signals and binds the five applications to a draw',()=>{
    const listeners=new Set(), hook=history=>({events:()=>history,subscribe:fn=>{
        listeners.add(fn);
        return ()=>listeners.delete(fn);
    }});
    const game={direction:hook([beat]),captions:()=>({}),now:()=>ms},app={root:{findComponents:()=>[]}};
    const log=directionLog(game);
    const frame=()=>drawContext(app,game,log,40);
    assert.equal(frame().event,id);
    assert.equal(frame().line,beat.line);
    const ended={kind:'signal',cause:'line.ended',event:id,ms:3900};
    for(const read of listeners) read(ended);
    assert.equal(frame().event,id);
    assert.equal(frame().beat,'Greet');
    assert.deepEqual(log.events,[beat,ended]);
    const row=result({id:'live-6'},{events:log.events},{},[],[frame()]);
    assert.equal(row.status,'pass');
    assert.deepEqual(row.result.runnerEvents,[beat,ended]);
    game.direction=hook([]);
    assert.equal(frame().event,undefined);
    assert.equal(listeners.size,1);
    log.close();
    assert.equal(listeners.size,0);
});
test('F1 reject an empty runner feed and a beat with an application from another beat',()=>{
    for (const events of [[],[{...beat,applications:beat.applications.map((a,i)=>i?a:{...a,event:'other'})}]]) {
        const row=result({id:'live-1'},{events,runnerAttached:true},{},[],[{frame:1,ms:0}]);
        assert.equal(row.status,'fail');
        assert.match(row.result.why,/no reading.*runner/i);
    }
});
