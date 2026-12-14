// Replay the saved transfer, including the movement between the two wood grips.
// All hand positions come from actual scene rows. No reach to the far wood.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extent,measure,MAX_CROUCH_DROP} from '../_kit/contacts.mjs';
import spec from '../_kit/spots/03-mara-wood.mjs';
import {strokeFrame,strokeLog} from './log-stroke.mjs';

const {asks,kit,transferSamples}=JSON.parse(readFileSync(new URL('asks.json',import.meta.url)));
const shot=n=>asks.find(a=>a.id.startsWith(String(n).padStart(2,'0')+'-'));
const part=(a,id)=>a.props.find(p=>p.id===id);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b);
const edge=(p,i,sign=1)=>p.pos[i]+sign*extent(p,p.size)[i]/2;
const floor=a=>edge(part(a,'cargo.cage.floor'),1);
const wood=a=>part(a,'cargo.wood');
const lo=shot(7), rise=shot(42), hi=shot(8);
const loaded=[45,46,47], empty=[48,49,50];
const dock=part(hi,'upper.threshold'), [cx,,cz]=part(lo,'cargo.cage.floor').pos;
const stroke=wood(hi).pos[0]-wood(lo).pos[0];
near(stroke,.630);
near(wood(lo).pos[0],cx-.315);
near(wood(rise).pos[0],wood(lo).pos[0]);
near(MAX_CROUCH_DROP,.32);

// Each hand stroke has fixed feet, fixed yaw and a linearly changing drop.
// Thus the shoulder-to-contact vector interpolates linearly too. By the
// triangle inequality its length cannot exceed the longer endpoint length,
// even when the clock eases. Check the centre as well as both extremes.
const grip=(n,id)=>{
    const a=shot(n);
    assert.ok(a,'missing transfer view '+n);
    const s=spec.asks.find(s=>s.id===a.id);
    const {reaches}=measure(s,kit);
    assert.deepEqual(a.props,s.props);
    assert.deepEqual(a.reaches,JSON.parse(JSON.stringify(reaches)));
    assert.equal(a.reaches.length,1);
    const [r]=a.reaches;
    assert.equal(a.boy.contact,id);
    assert.equal(r.id,id);
    assert.ok(r.pass && r.stand.drop<=.32 && r.kind==='grip' && r.limit===.44);
    const [x,y,z]=r.stand.pos, base=n===7||n===51 ? part(a,'apron') : dock;
    near(y,edge(base,1));
    assert.ok(Math.abs(z-base.pos[2])+.28<=base.size[2]/2);
    assert.ok(Math.abs(x-base.pos[0])+.18<=base.size[0]/2);
    assert.ok(Math.abs(x-cx)>.44+.18,'stand enters cage');
    if(base===dock) assert.deepEqual(a.gate,hi.gate);
    return r;
};
for(const [seated,clear] of [[7,51],[8,52]]) {
    const a=grip(seated,'cargo.wood'), b=grip(clear,'cargo.wood');
    assert.deepEqual(a.stand,b.stand);
    assert.equal(a.side,'R'); assert.equal(b.side,'R');
    for(const axis of [0,2]) near(a.point[axis],b.point[axis]);
    near(b.point[1]-a.point[1],.08);
    near(edge(wood(shot(clear)),1,-1)-edge(part(shot(clear),'cargo.lip.0.1'),1),.032);
}
let peak=0;
for(const [j,n] of [...loaded,...empty].entries()) {
    const t=[0,.5,1,1,.5,0][j], a=shot(n), r=grip(n,'cargo.handle');
    assert.equal(r.side,'L');
    assert.deepEqual(r.stand.pos,shot(45).boy.pos);
    near(r.stand.yaw,-90);
    near(r.stand.drop,.32*(1-t));
    near(r.point[0],cx+.384); near(r.point[2],cz+.43);
    near(r.point[1],floor(a)+.44+t*stroke);
    near(r.distHoriz,.309);
    if(j<3) near(wood(a).pos[0],wood(lo).pos[0]+t*stroke);
    else assert.equal(wood(a),undefined);
    peak=Math.max(peak,r.dist3d);
}
console.log('PASS 10 logged transfer grips, including both lifts, loaded pull and empty reset. Handle max',peak,'m.');

assert.deepEqual(transferSamples,strokeLog({asks,kit}));
assert.equal(transferSamples.length,122);
const arrival=shot(45);
for(const r of transferSamples) {
    const delta=r.point[1]-floor(hi)-.44;
    const loaded=r.film==='carrier';
    const a=strokeFrame(r.frame,loaded);
    near(r.shoeX,wood(lo).pos[0]+delta);
    near(r.stand.drop,.32*(1-delta/stroke));
    assert.deepEqual(r.stand.pos,arrival.boy.pos);
    if(loaded) near(r.woodX,r.shoeX);
    else assert.equal(r.woodX,null);
    assert.ok(r.dist3d<=peak && r.pass);
    // Check the entire assembly between key poses. A parked guide or stop
    // must never drift with the wood, even on a frame without a still.
    for(const p of arrival.props) {
        if(!loaded && p.id==='cargo.wood') continue;
        const q=part(a,p.id);
        const across=/^cargo\.(shoe|lip|tie|tongue|clamp|wood)\b/.test(p.id);
        const up=/^cargo\.(arm|handle|slider)\b/.test(p.id);
        near(q.pos[0],p.pos[0]+(across?delta:0));
        near(q.pos[1],p.pos[1]+(up?delta:0));
        near(q.pos[2],p.pos[2]);
        assert.deepEqual(q.size,p.size);
        assert.deepEqual(q.rot,p.rot);
    }
}
console.log('PASS all 122 film samples match the stroke and measured shoulder.');

// Assert the belt is continuous. In the XY plane each straight portion
// terminates at the pitch radius of both rollers. The working runs are
// tangent and point east and up respectively, with equal belt displacement.
const inside=(a,b,i)=>edge(a,i,-1)>=edge(b,i,-1)-1e-6 && edge(a,i)<=edge(b,i)+1e-6;
function joined(a,b) {
    for(const i of [0,1,2])
        assert.ok(Math.max(edge(a,i,-1),edge(b,i,-1))<=Math.min(edge(a,i),edge(b,i))+1e-6,
            a.id+' disconnected from '+b.id);
}
const lengths=new Set([.65,1.25]);
for(let n=10;n<=15;n++) for(const p of shot(n).props)
    if(p.id.startsWith('rack.bar.')) lengths.add(p.size[0]);
for(const n of [7,42,...loaded,8,...empty,51,52]) {
    const a=shot(n), get=id=>part(a,'cargo.'+id), y=floor(a);
    const slider=get('slider'), clamp=get('clamp'), handle=get('handle');
    const dx=handle.pos[1]-y-.44;
    assert.ok(dx>=-1e-6 && dx<=stroke+1e-6);
    near(clamp.pos[0],cx-.315+dx);
    near(slider.pos[1],handle.pos[1]);
    for(const [i,axis,start,end] of [[0,0,0,1],[1,1,1,2],[2,1,3,2],[3,0,0,3]]) {
        const belt=get('belt.'+i);
        for(const [sign,index] of [[-1,start],[1,end]]) {
            const wheel=get('roller.'+index);
            near(edge(belt,axis,sign),wheel.pos[axis]);
            near(Math.abs(belt.pos[1-axis]-wheel.pos[1-axis]),wheel.size[0]/2);
            near(belt.pos[2],wheel.pos[2]);
        }
    }
    assert.ok(inside(clamp,get('belt.0'),0) && inside(slider,get('belt.1'),1));
    for(const chain of [['handle','arm','slider','belt.1'],['slider','track'],
        ['belt.0','clamp','tongue','shoe.1','tie','shoe.0']])
        for(let i=1;i<chain.length;i++) joined(get(chain[i-1]),get(chain[i]));
    for(const i of [0,1]) {
        const rail=get('cradle.'+i), shoe=get('shoe.'+i);
        near(shoe.pos[0],clamp.pos[0]);
        near(edge(rail,1,-1),y); near(edge(rail,1),edge(shoe,1,-1));
        near(edge(shoe,1),y+.30);
        assert.ok(inside(shoe,rail,0) && inside(shoe,rail,2));
        for(const sign of [-1,1]) {
            const lip=get('lip.'+i+'.'+sign), stop=get('stop.'+i+'.'+sign);
            joined(stop,rail); joined(lip,shoe);
            near(stop.pos[1],shoe.pos[1]); near(stop.pos[2],shoe.pos[2]);
            near(sign*(edge(stop,0,-sign)-edge(shoe,0,sign)),sign<0?dx:stroke-dx);
            near(sign*(edge(lip,0,-sign)-shoe.pos[0]),.023);
            near(edge(lip,1,-1),edge(shoe,1));
            if(!wood(a)) continue;
            const bar=wood(a);
            near(bar.pos[0],shoe.pos[0]); near(bar.pos[2],cz);
            near(edge(bar,1,-1)-edge(shoe,1),n>=51?.08:0);
            near(sign*(edge(lip,0,-sign)-edge(bar,0,sign)),.0021);
            if(n<51) assert.ok(edge(lip,1)>bar.pos[1],'lip below centre of mass');
            for(const length of lengths)
                assert.ok(Math.abs(shoe.pos[2]-cz)+shoe.size[2]/2<=length/2-.065+1e-6);
        }
    }
    if(wood(a)) {
        assert.deepEqual(wood(a).size,[.0418,.077,1]);
        near(edge(get('tie'),1),y+.295);
        assert.ok(get('shoe.0').pos[2]<cz && get('shoe.1').pos[2]>cz);
        // The longest bar clears the south drive and passes below the
        // raised handle on exit. The empty return starts after removal.
        for(const p of a.props.filter(p=>/^cargo\.(back|roller|belt|track|slider|clamp)/.test(p.id)))
            assert.ok(edge(p,2,-1)>cz+Math.max(...lengths)/2);
        assert.ok(edge(handle,1,-1)>edge(wood(a),1) || n===51 && edge(handle,0,-1)>edge(wood(a),0));
    }
}
console.log('PASS closed drive and four positive stops. Both seats support all',lengths.size,
    'lengths, 0.065 m end overlap minimum, 0.0021 m lateral play per side.');

// Keep the later passenger hardware envelope out of the clear floor.
// Remove the insert as one unit, also for the folded crew.
const doc=readFileSync(new URL('layout.md',import.meta.url),'utf8');
assert.ok(doc.includes('11-mara-week-later') && doc.includes('passenger control'));
assert.ok(!doc.includes('0.05 overhead'));
const bare=shot(1), y=floor(bare);
assert.ok(!bare.props.some(p=>p.id.startsWith('cargo.')&&!p.id.startsWith('cargo.cage.')));
const north=part(bare,'cargo.cage.end.0');
const pad={pos:[cx+.0935,y+.85,cz-.645],size:[.16,.13,.06]};
near(edge(pad,2,-1),edge(north,2));
assert.ok(edge(pad,2)<cz-.28);
for(const sign of [-1,1]){
    const gate={pos:[cx+sign*.42,y+.62,cz],size:[.034,.84,1.35]};
    assert.ok(sign*(edge(gate,0,-sign)-cx)>=.4 && sign*(edge(gate,0,sign)-cx)<=.44);
    for(const end of [0,1]) joined(gate,part(bare,'cargo.cage.post.'+Number(sign>0)+'.'+end));
}
console.log('PASS separate later layout reservation. Side gate planes and north rail control mount fit the empty cage.');
