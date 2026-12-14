// Final step after render-spot, local to 03. Preserve the usual per-picture
// rows and save the two 30 fps strokes separately in the same asks.json.
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {measure} from '../_kit/contacts.mjs';
import {pull} from '../_kit/spots/03-mara-wood.mjs';

export function strokeFrame(i,loaded) {
    const t=loaded ? i/60 : 1-i/60;
    return pull(loaded?'carrier':'return',t*t*(3-2*t),loaded);
}
export function strokeLog({kit,asks}) {
    const rows=[];
    for(const loaded of [true,false]) for(let i=0;i<=60;i++) {
        const a=strokeFrame(i,loaded);
        const {active:r}=measure(a,kit);
        assert.ok(r.pass && r.stand.drop<=.32 && r.id==='cargo.handle');
        const x=id=>a.props.find(p=>p.id===id)?.pos[0];
        if(i%30===0) {
            const key=asks[(loaded?44:47)+i/30];
            assert.deepEqual(key.props,a.props);
            assert.deepEqual(key.reaches,JSON.parse(JSON.stringify([r])));
        }
        rows.push({film:a.id,frame:i,shoeX:x('cargo.shoe.0'),woodX:x('cargo.wood')??null,...r});
    }
    return JSON.parse(JSON.stringify(rows));
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
    const file=process.argv[2]??new URL('asks.json',import.meta.url);
    const data=JSON.parse(readFileSync(file));
    assert.equal(data.spot,'03-mara-wood');
    data.transferSamples=strokeLog(data);
    writeFileSync(file,JSON.stringify(data,null,2)+'\n');
    console.log('Logged',data.transferSamples.length,'transfer samples at 30 fps.');
}
