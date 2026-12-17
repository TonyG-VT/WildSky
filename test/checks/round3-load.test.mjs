import test from 'node:test';
import assert from 'node:assert/strict';
import * as launcher from './play.mjs';
import registry from '../../checks/registry.json' with {type:'json'};

const control=(slow=0)=>({visible:true,times:[0,...Array.from({length:100},(_,i)=>
    (i+1)*16+Math.min(i+1,slow)*4)]});
const row=status=>({status,result:{reading:{},why:status==='pass'?'ok':'miss'}});
test('R3 #20 · a simultaneous empty-page miss leaves all four live measurements unsettled',()=>{
    for (const n of [3,6,8,10]) {
        const spec=registry.checks.find(c=>c.live===n);
        assert.match(spec.reads,/empty page/);
        const result=launcher.withControl(row('fail'),control(2));
        assert.equal(result.status,'unsettled');
        assert.equal(result.result.why,'not settled under load');
        assert.equal(result.result.captureControl.under20,.98);
        assert.equal(result.result.captureControl.times.length,101);
        assert.equal(launcher.withControl(row('fail'),control(1)).status,'fail');
        assert.equal(launcher.withControl(row('pass'),control()).status,'pass');
    }
});
test('R3 #20 · missing, hidden and malformed control samples never pass',()=>{
    for (const empty of [null,{visible:false,times:[0,16]},{visible:true,times:[0]},
        {visible:true,times:[0,16,16]},{visible:true,times:[0,NaN]}]) {
        const result=launcher.withControl(row('pass'),empty);
        assert.equal(result.status,'unsettled');
        assert.match(result.result.why,/no reading: empty page/);
    }
});
