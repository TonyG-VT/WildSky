// Run after render-spot.mjs. Verifies the saved files against the piece lists
// and recomputes the distances independently from the working side and stance.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { measure } from './contacts.mjs';

const copy = x => JSON.parse(JSON.stringify(x));
const boy = readFileSync(new URL('boy.mjs',import.meta.url),'utf8');
const near = (x,y) => assert(Math.abs(x-y) < 1e-6, x+' differs from '+y);
const where = (a,id) => [...a.props,...a.friends,...a.extras].find(p=>p.id===id);
const count = (arr,pattern) => arr.filter(p=>pattern.test(p.id)).length;
const dimensions = async url => {
    const {width,height,format} = await sharp(fileURLToPath(url)).metadata();
    assert.deepEqual([width,height,format],[1920,1080,'jpeg']);
};

for (const spot of ['02-roost','03-mara-wood','04-mara-brake']) {
    const spec = (await import('./spots/'+spot+'.mjs')).default;
    const url = file => new URL('../'+spot+'/'+file,import.meta.url);
    const read = file => readFileSync(url(file),'utf8');
    const {asks,kit,plan} = JSON.parse(read('asks.json'));
    const checks = JSON.parse(read('layout-check.json')).frames;
    const reports = JSON.parse(read('layout-check-report.json')).frames;
    const rows = read('reach-table.md').split('\n').filter(line=>line.includes('| PASS'));
    // boy.mjs also imports browser-only clothing modules. Compare its numeric
    // constants directly, without loading any model into Node.
    for (const [key,value] of Object.entries(kit))
        assert.equal(value,Number(boy.match(new RegExp('\\b'+key+':\\s*([0-9.]+)'))?.[1]),key);
    assert.deepEqual([kit.leanGrip,kit.leanTap],[.44,.52]);
    assert.deepEqual(plan,copy({zones:spec.topDown?.zones,route:spec.topDown?.route}));
    assert.deepEqual(asks.map(a=>a.id),spec.asks.map(a=>a.id));
    assert.deepEqual(readdirSync(url('frames/')).filter(n=>n.endsWith('.jpg')).sort(),asks.map(a=>a.id+'.jpg').sort());
    assert.equal(checks.length,asks.length);
    assert.equal(reports.length,asks.length);
    await dimensions(url('top-down.jpg'));
    let row=0;
    for (const [i,a] of asks.entries()) {
        const source = spec.asks[i], c = checks[i], report = reports[i];
        assert.deepEqual(a.props,copy(source.props || []),a.id);
        assert.deepEqual(a.friends,copy(source.gearlings || []),a.id);
        assert.deepEqual(a.extras,copy(source.extras || []),a.id);
        assert.deepEqual(a.camera,copy(source.cameras ? {dual:source.cameras} : source.camera));
        assert.deepEqual(a.targets,copy(source.targets.map(({stand,...rest})=>rest)));
        assert.deepEqual(a.caption,source.caption);
        assert.deepEqual(a.gate,source.gate);
        const {reaches,active}=measure(source,kit);
        assert.ok(reaches.every(r=>r.pass && r.stand.drop<=.32));
        // 94a398c's approved roost still and table are frozen. Verify the
        // original row independently AND require its live, capped tap to fit.
        const expected=copy(reaches);
        if (spot==='02-roost' && a.id==='15-touch-waiting' && a.boy.drop===.36) {
            assert.equal(active.id,'waiting.hopper');
            assert.equal(active.stand.drop,.32);
            near(active.dist3d,.464140);
            const row=expected.find(r=>r.id===active.id);
            row.stand.drop=source.targets.find(t=>t.id===active.id).stand.drop;
            row.shoulder[1]=row.stand.pos[1]+kit.shoulderHeightFromGround-row.stand.drop;
            row.dist3d=+Math.hypot(...row.point.map((v,i)=>v-row.shoulder[i])).toFixed(6);
            near(row.dist3d,.447824);
        }
        assert.deepEqual(a.reaches,expected);
        if (active) {
            const stand=expected.find(r=>r.id===active.id).stand;
            assert.deepEqual(a.boy,{...stand,side:active.side,pose:active.kind,contact:active.id});
        } else assert.deepEqual(a.boy,source.boy ? copy({yaw:0,pose:'stand',...source.boy}) : null);
        assert.deepEqual([c.name,report.frame,a.frame,c.picture,report.picture],[a.id,a.id,'frames/'+a.id+'.jpg',a.frame,a.frame]);
        assert.deepEqual(Object.keys(c.things).sort(),a.targets.map(t=>t.id).sort());
        assert.deepEqual(c.safe,a.safe);
        // The checker considers the whole picture. A split view also needs each
        // target inside its own camera pane, even along the internal seam.
        for (const t of a.targets) {
            const {x,y,rx,ry}=c.things[t.id];
            const pane=(a.camera.dual ?? [a.camera])[t.cameraIndex ?? 0];
            const [left,bottom,width,height]=pane.rect ?? [0,0,1,1];
            assert(x-rx >= left*1920 && x+rx <= (left+width)*1920 &&
                y-ry >= (1-bottom-height)*1080 && y+ry <= (1-bottom)*1080, a.id+' '+t.id);
        }
        assert.deepEqual(report.flags,[]);
        assert.equal(report.things,a.targets.length);
        await dimensions(url(a.frame));
        for (const r of a.reaches) {
            const {pos:[x,y,z],yaw,drop}=r.stand;
            const rad = yaw*Math.PI/180, offset = (r.side==='R' ? -1 : 1)*kit.shoulderHalfSpan;
            const shoulder = [x+offset*Math.cos(rad), y+kit.shoulderHeightFromGround-drop, z-offset*Math.sin(rad)];
            const d = Math.hypot(...r.point.map((n,i)=>n-shoulder[i]));
            near(r.dist3d,d);
            assert(r.pass && d <= (r.kind==='tap' ? .520 : .440), a.id+' '+r.id);
            assert(rows[row].startsWith('| '+a.id+' | '+r.id+' ') && rows[row].includes('| '+r.dist3d.toFixed(4)+' |'));
            row++;
        }
    }
    assert.equal(row,rows.length);
    if (spot.startsWith('02')) {
        for (const i of [6,16,19]) assert.equal(count(asks[i-1].reaches,/^bell\./),10);
        assert.equal(count(asks[0].reaches,/^pad\./),3);
        assert.equal(count(asks[21].reaches,/^pad\./),10);
        for (const [index,n] of [[3,7],[4,9]]) {
            const trial = structuredClone(spec.asks[index]);
            const r = measure(trial,kit).active;
            assert.equal(r.id,'bell.'+n);
            near(r.point[0],where(asks[index],r.id).pos[0]);
            trial.props.find(p=>p.id==='bell.'+(n+1)).pos[0] += 1;
            assert.deepEqual(measure(trial,kit).active,r);
            trial.props.find(p=>p.id===r.id).pos[0] += 1;
            assert(!measure(trial,kit).active.pass);
            trial.targets.find(t=>t.id===r.id).touchPoint=r.point;
            assert.throws(()=>measure(trial,kit),/surrogate/);
        }
    } else if (spot.startsWith('03')) {
        for (const a of asks.slice(9,15)) assert.equal(count(a.reaches,/^rack\.bar\./),6);
        const a = asks[2], bar = where(a,'wood.brace.90');
        near(bar.pos[0]-bar.size[0]/2,where(a,'bolt.1').pos[0]);
        near(where(a,'bolt.2').pos[0]-bar.pos[0]-bar.size[0]/2,.05);
        near(a.reaches[0].point[0],bar.pos[0]+bar.size[0]/2);
    } else {
        const a = asks[0];
        assert.equal(count(a.targets,/^rotor\.brace\.dark/),4);
        assert.equal(count(a.targets,/^rotor\.brace\.pale/),3);
        assert.equal(count(a.targets,/^lamp\.bay\./),10);
        const lamps=a.props.filter(p=>p.id.startsWith('lamp.glass.'));
        assert.equal(lamps.length,8);
        assert.equal(lamps.filter(p=>p.emissive).length,7);
        assert.equal(count(asks[2].props,/^lamp\.glass\./),0);
        for (const [i,d,p] of [[2,5,3],[11,2,3],[12,5,2],[13,3,3],[14,2,2]]) {
            const rr=asks[i-1].reaches;
            assert.equal(count(rr,/^spare\.dark/),d);
            assert.equal(count(rr,/^spare\.pale/),p);
        }
        const high = structuredClone(spec.asks[4]);
        high.props.find(p=>p.id==='brake.lever.grip').pos[1]=19.311;
        assert(!measure(high,kit).active.pass);
    }
    const all = asks.flatMap(a=>a.reaches);
    const max = kind => Math.max(0,...all.filter(r=>r.kind===kind).map(r=>r.dist3d));
    console.log(spot,asks.length,'frames',checks.reduce((s,c)=>s+Object.keys(c.things).length,0),
        'screen targets',all.length,'passes. Longest grip',max('grip'),'tap',max('tap') || 'none');
}
