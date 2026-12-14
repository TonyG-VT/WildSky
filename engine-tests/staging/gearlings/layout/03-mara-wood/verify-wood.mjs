// Run with Node from this checkout. Read the hand-off data, the actual mesh used
// by the pictures and the kit's lift. Never infer a grip from the cart's origin.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {NodeIO, getBounds} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptDecoder} from 'meshoptimizer';
import {Entity, Mat4, Vec3, Quat} from 'playcanvas';
import {buildShorterLift} from '../_kit/standins.mjs';
import {measure,extent} from '../_kit/contacts.mjs';
import './verify-transfer.mjs';
import './verify-carrier.mjs';

const {asks,kit}=JSON.parse(readFileSync(new URL('asks.json',import.meta.url)));
const one=id=>asks.find(a=>Number(a.id.slice(0,2))===id);
const piece=(a,id)=>[...a.props,...a.friends].find(p=>p.id===id);
const vec=p=>new Vec3(...p);
const mat=a=>new Mat4().set(a);
const close=(actual,expected,e=1e-6)=>assert.ok(Math.abs(actual-expected)<=e,actual+' vs '+expected);
const xyz=(p,q,e)=>p.forEach((v,i)=>close(v,q[i],e));
const m=n=>n.toFixed(6);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
await MeshoptDecoder.ready;
const read=path=>io.read(fileURLToPath(new URL('../../../../../'+path,import.meta.url)));

let count=0;
for (const a of asks) {
    const targets=a.targets.map(t=> {
        const r=a.reaches.find(r=>r.id===t.id);
        return r?{...t,stand:{...r.stand,side:r.side}}:t;
    });
    const {reaches,active}=measure({...a,gearlings:a.friends,targets,active:a.boy?.contact},kit);
    assert.deepEqual(JSON.parse(JSON.stringify(reaches)),a.reaches);
    assert.ok(reaches.every(r=>r.pass));
    if(active) xyz(active.stand.pos,a.boy.pos);
    for (const overlap of a.occlusions) {
        assert.equal(overlap.id,active?.id,a.id+' hides '+overlap.id);
        assert.ok(overlap.parts.every(p=>['glove','palm','fingertip'].includes(p)),
            a.id+' check sightline past '+overlap.parts.join(', '));
    }
    count+=reaches.length;
}
console.log(asks.length+' frames, '+count+' reaches reconstructed from the named pieces and stands.');
for (const [i,min] of [90,85,65,70,90,85].entries()) {
    const a=one(10+i), stop=piece(a,'wood.rack.stop');
    const bars=a.props.filter(p=>p.id.startsWith('rack.bar.'));
    const origin=stop.pos[0]+stop.size[0]/2;
    for (const b of bars) close(b.pos[0]-b.size[0]/2,origin);
    assert.deepEqual(bars.map(p=>Math.round(100*p.size[0])).sort((x,y)=>x-y),[0,5,10,15,20,25].map(d=>d+min));
    assert.equal(a.reaches.filter(r=>r.id.startsWith('rack.bar.')).length,6);
    close(piece(a,'boy.string.mark').pos[0]-origin,[1,.9,.85,.8,.95,1.05][i]);
}

// Vertical-only motion means the swept box of each component is exactly the
// union of the start and finish extents, including every intermediate height.
const lo=one(7), hi=one(8);
const floor=piece(lo,'cargo.cage.floor'), dx=floor.size[0]/2;
const post=piece(lo,'cargo.cage.post.0.0');
const [x,,z]=floor.pos;
close(2*(x-post.pos[0])-post.size[0],.80);
close(2*(z-post.pos[2])-post.size[2],1.35);
const east=x+dx;
const mill=(await read('dist/morning-assets/mill.glb')).getRoot();
const nodes=mill.listNodes().filter(n=>n.getMesh());
const west=Math.min(...nodes.map(n=>getBounds(n).min[0]));
assert.ok(west>east,'Full-height cargo run intersects the mill envelope');
const threshold=piece(hi,'upper.threshold');
const thresholdGap=threshold.pos[0]-threshold.size[0]/2-east;
assert.ok(thresholdGap>=0 && thresholdGap<=.025);
const shoe=piece(lo,'cargo.cage.guide.0'), guide=piece(lo,'guide.0');
close(shoe.pos[2]-shoe.size[2]/2,guide.pos[2]+guide.size[2]/2);
const clearHead=piece(hi,'hoist.crosshead').pos[1]-piece(hi,'hoist.crosshead').size[1]/2 -
    (piece(hi,'cargo.cage.eye').pos[1]+piece(hi,'cargo.cage.eye').size[0]/2);
assert.ok(clearHead>0);
// The cage has one translational degree of freedom. Check every moving component
// against the new fixed pieces, including the gate jambs and the guide towers.
// A guide shoe may touch the outside of its rail. Rope and eye are attached.
const moving=lo.props.filter(p=>p.id.startsWith('cargo.cage.'));
const fixed=new Map([one(1),one(3),hi].flatMap(a=>a.props)
    .filter(p=>!p.id.startsWith('cargo.')&&!p.id.startsWith('hoist.rope.')).map(p=>[p.id,p]));
const supports=lo.props.filter(p=>p.id.startsWith('cargo.cradle.'));
assert.equal(supports.length,2);
// The cage arrives with the carrier still WEST. Sweep the entire insert
// and its load up to that state, before the handle moves.
const insert=lo.props.filter(p=>p.id.startsWith('cargo.') && !moving.includes(p));
for(const p of [...moving,...insert]) {
    const top=piece(one(45),p.id), size=extent(p,p.size);
    close(top.pos[1]-p.pos[1],5.69);
    for(const i of [0,2]) close(p.pos[i],top.pos[i]);
    assert.deepEqual(top.size,p.size);
    assert.deepEqual(top.rot,p.rot);
    for(const q of fixed.values()){
        const dims=extent(q,q.size);
        const gap=Math.max(...[0,1,2].map(i=>Math.max(
            q.pos[i]-top.pos[i],p.pos[i]-q.pos[i])-(size[i]+dims[i])/2));
        assert.ok(gap>=-1e-6,p.id+' through '+q.id);
    }
}
console.log(moving.length+' moving components plus '+supports.length+ ' rails ('+insert.length+' insert parts including load) swept against '+fixed.size+' stationary props.');
const gate=hi.gate;
close(gate.max[2]-gate.min[2],1.32);
close(gate.min[2],threshold.pos[2]-threshold.size[2]/2);
close(gate.max[2],threshold.pos[2]+threshold.size[2]/2);
for(const a of [lo,hi]) {
    const base=piece(a,a===lo?'apron':'upper.threshold');
    const pos=a.boy.pos;
    close(pos[1],base.pos[1]+base.size[1]/2);
    for(const i of [0,2]) assert.ok(Math.abs(pos[i]-base.pos[i])+(i===2?.28:.18)<=base.size[i]/2);
}
// The two supports carry every rack choice across the entire slide, with
// space between for the glove. Limits include the longer 1.25 m distractor.
const mid=one(42);
for(const a of [lo,mid,hi]) {
    const f=piece(a,'cargo.cage.floor'), load=piece(a,'cargo.wood');
    const deck=f.pos[1]+f.size[1]/2;
    close(load.pos[0],x+(a===hi ? .315 : -.315));
    close(load.pos[2],z);
    for(const p of supports) {
        const rail=piece(a,p.id);
        assert.deepEqual(rail.size,p.size);
        close(rail.pos[1]-rail.size[1]/2,deck);
        const shoe=piece(a,'cargo.shoe.'+supports.indexOf(p));
        close(rail.pos[1]+rail.size[1]/2,shoe.pos[1]-shoe.size[1]/2);
        close(shoe.pos[1]+shoe.size[1]/2,load.pos[1]-load.size[1]/2);
        close(rail.pos[0],x);
        close(rail.pos[2],p.pos[2]);
        assert.ok(rail.size[0]/2>=.315+load.size[0]/2 && rail.size[0]/2<.4);
        assert.ok(Math.abs(rail.pos[2]-z)+rail.size[2]/2<.65/2);
        assert.ok(Math.abs(rail.pos[2]-z)-rail.size[2]/2>.10);
    }
    assert.ok(supports[0].pos[2]<z && supports[1].pos[2]>z);
    assert.ok(1.25/2<z-post.pos[2]-post.size[2]/2);
    assert.ok(Math.abs(load.pos[0]-x)+load.size[0]/2<.40);
    assert.ok(Math.abs(load.pos[2]-z)+load.size[2]/2<.675);
    const p=piece(a,'high.post.lip'), line=piece(a,'hoist.rope.1');
    close(line.pos[1]-line.size[1]/2,p.pos[1]+p.size[1]/2);
    const route=a.props.filter(b=>b.id.startsWith('hoist.rope.'));
    // The return slopes north. Check the saved boxes in world axes here.
    // verify-transfer also checks the actual joints along the pitched centreline.
    const spans=route.map(r=>extent(r,r.size));
    for (let i=1;i<route.length;i++) {
        const prev=route[i-1];
        route[i].pos.forEach((v,k)=>assert.ok(Math.abs(v-prev.pos[k])<=(spans[i-1][k]+spans[i][k])/2));
    }
}
console.log('Clear cargo floor 0.80 × 1.35 m. Mill meshes '+nodes.length+'. West bound '+m(west)+
    ', swept east bound '+m(east)+', minimum separation '+m(west-east)+' m, threshold '+m(thresholdGap)+
    ' m, headroom to beam '+m(clearHead)+' m.');

// Sample the grip from the same installed GLB and clip time as the stage.
// These channels use linear or step sampling. No morph is active.
const a=one(2), cart=piece(a,'grabber.on-deck'), lift=piece(a,'lift.shorter');
const root=(await read('library/aw-gearling-grabber/grabber.glb')).getRoot();
for(const channel of root.listAnimations().find(c=>c.getName()===cart.clip).listChannels()) {
    const sampler=channel.getSampler(), times=sampler.getInput().getArray(), values=sampler.getOutput();
    const i=times.findIndex(v=>v>=cart.clipTime), path=channel.getTargetPath();
    assert.ok(i>0 && ['STEP','LINEAR'].includes(sampler.getInterpolation()));
    const t=sampler.getInterpolation()==='STEP' ? 0 : (cart.clipTime-times[i-1])/(times[i]-times[i-1]);
    const left=values.getElement(i-1,[]), right=values.getElement(i,[]);
    const n=channel.getTargetNode();
    if(path==='rotation') {
        const q=new Quat().slerp(new Quat(...left),new Quat(...right),t);
        n.setRotation([q.x,q.y,q.z,q.w]);
    } else if(path==='weights') {
        close(left[0],0);close(right[0],0);
    } else {
        n[path==='translation'?'setTranslation':'setScale'](left.map((v,k)=>v+(right[k]-v)*t));
    }
}
const marker=root.listNodes().find(n=>n.getName()==='grip').getWorldTranslation();
const grip=[cart.pos[0]+marker[2],cart.pos[1]+marker[1],cart.pos[2]-marker[0]];
const hinge=piece(a,'bolt.1').pos;
xyz(grip,hinge,.0002);
console.log('Grip local '+marker.map(m).join(', ')+'. Marker to pin '+m(vec(grip).distance(vec(hinge)))+' m.');
const min=[Infinity,Infinity,Infinity],max=min.map(v=>-v);
const jaw=[Infinity,Infinity], wheels=new Map();
for (const node of root.listNodes().filter(n=>n.getMesh()&&n.getSkin())) {
    const skin=node.getSkin(), joints=skin.listJoints();
    const matrices=joints.map((j,i)=>mat(j.getWorldMatrix()).mul(mat(skin.getInverseBindMatrices().getElement(i,[]))));
    for(const p of node.getMesh().listPrimitives()) {
        const positions=p.getAttribute('POSITION'), indices=p.getAttribute('JOINTS_0'), weights=p.getAttribute('WEIGHTS_0');
        for(let i=0;i<positions.getCount();i++) {
            const point=vec(positions.getElement(i,[])), ids=indices.getElement(i,[]), scale=weights.getElement(i,[]);
            const world=new Vec3();
            for(let k=0;k<4;k++) if(scale[k]) world.add(matrices[ids[k]].transformPoint(point).mulScalar(scale[k]));
            const {x,y,z}=world;
            [x,y,z].forEach((v,k)=>{ min[k]=Math.min(min[k],v); max[k]=Math.max(max[k],v); });
            const name=joints[ids[0]].getName();
            if(name.startsWith('wheel.')) wheels.set(name, Math.min(wheels.get(name)??Infinity,y));
            if(name.startsWith('jaw.') && Math.abs(y-marker[1])<.024 && Math.abs(z-marker[2])<.032) {
                const side=Number(name.endsWith('L'));
                jaw[side]=Math.min(jaw[side],Math.abs(x)-piece(a,'wood.brace.100').size[2]/2);
            }
        }
    }
}
// Use the actual PlayCanvas stand-in geometry. This isolated Node process has no
// graphics device. Skip only render component registration, retain all transforms.
function assembly() {
    const add=Entity.prototype.addComponent;
    try {
        Entity.prototype.addComponent=kind=>assert.equal(kind,'render');
        const e=buildShorterLift(new Entity('base'),lift.id,lift);
        e.syncHierarchy();
        return e.children;
    } finally {
        Entity.prototype.addComponent=add;
    }
}
const support=assembly(), feet=support.filter(p=>p.name==='foot.pad');
const deck=support.find(p=>p.name==='deck'), centre=deck.getPosition(), half=deck.getLocalScale().clone().mulScalar(.5);
close(centre.y+half.y,cart.pos[1],.00001);
close(half.z,.42); close(half.x,.25);
const margins=[cart.pos[0]+min[2]-centre.x+half.z, centre.x+half.z-cart.pos[0]-max[2],
    cart.pos[2]-max[0]-centre.z+half.x, centre.z+half.x-cart.pos[2]+min[0]];
assert.equal(feet.length,4);
for(const foot of feet) {
    const p=foot.getPosition(), h=foot.getLocalScale().clone().mulScalar(.5);
    close(p.y-h.y,lift.pos[1],.00001);
    assert.ok(p.x-h.x>-93.85 && p.x+h.x<-89.98 && p.z-h.z>-50.53 && p.z+h.z<-46.77);
}
const pins=feet.map(p=>p.getPosition().x);
assert.ok(Math.min(...pins)<cart.pos[0] && Math.max(...pins)>cart.pos[0]);
console.log('All four support pads at y=18. Deck centre '+[centre.x,centre.y,centre.z].map(m).join(', ')+'.');
console.log('Loaded margins along deck / across '+margins.map(m).join(', ')+' m.');
console.log('Tyres to deck '+[...wheels.values()].map(m).join(', ')+' m. Jaw clearance '+jaw.map(m).join(', ')+' m.');
assert.ok(margins.every((v,i)=>v>=(i<2 ? .100 : .0645)));
close(margins[0],margins[1],.002);
close(margins[2],margins[3],.002);
assert.ok(wheels.size===4&&[...wheels.values(),...jaw].every(d=>Math.abs(d)<.002));
close(cart.pos[1],lift.pos[1]+lift.deckY);
for (const scene of asks.filter(s=>s.friends.some(f=>f.slug==='lift'))) {
    const first=piece(scene,'bolt.1'), far=piece(scene,'bolt.2');
    assert.deepEqual(piece(scene,lift.id),lift);
    assert.deepEqual(piece(scene,cart.id),cart);
    xyz(first.pos,hinge);
    const beam=scene.props.find(p=>p.id.startsWith('wood.brace.'));
    const dir=new Quat().setFromEulerAngles(...beam.rot).transformVector(new Vec3(beam.size[0]/2,0,0));
    const near=vec(beam.pos).sub(dir), end=vec(beam.pos).add(dir);
    close(near.distance(vec(hinge)),0);
    if(scene.id.startsWith('03-')) close(vec(far.pos).distance(end),.05);
    if(scene.id.startsWith('20-')) close(vec(far.pos).distance(end),0);
    const row=scene.reaches.find(r=>r.id===beam.id);
    if(row) close(vec(row.point).distance(end),beam.rot[2]===0 ? .0385 : 0);
}
console.log('Every lifted shot keeps the same first pin, clip, cart and deck. Short gap 0.050 m. Fitted gap zero.');

// The board turns around the bolt. Interpolate the planted stance changes
// and hand location on that rotating end. Never interpolate the end in space.
for(const numbers of [[17,18,19,20],[21,22,3]]) {
    let maxReach=0, minGap=Infinity;
    for(let i=0;i<numbers.length-1;i++) {
        const [u,v]=numbers.slice(i,i+2).map(n=>one(n));
        const [s,t]=[u,v].map(a=>a.reaches.find(r=>r.id.startsWith('wood.brace.')));
        const start=piece(u,s.id), finish=piece(v,t.id);
        for(let tick=0;tick<=100;tick++) {
            const k=tick/100;
            const mix=(p,q)=>p+(q-p)*k;
            const deg=mix(start.rot[2],finish.rot[2]);
            const q=new Quat().setFromEulerAngles(0,0,deg);
            const beam={...start,rot:[0,0,deg],pos:vec(hinge).add(q.transformVector(new Vec3(start.size[0]/2,0,0))).toArray()};
            const stand={side:s.side,yaw:mix(s.stand.yaw,t.stand.yaw),drop:mix(s.stand.drop,t.stand.drop),
                pos:s.stand.pos.map((v,j)=>mix(v,t.stand.pos[j]))};
            const contact={id:s.id,face:'east',local:true,stand,reachKind:'grip',liftFraction:mix(s.liftFraction,t.liftFraction)};
            const r=measure({props:[beam],targets:[contact]},kit).reaches[0];
            assert.ok(r.pass);
            maxReach=Math.max(maxReach,r.dist3d);
            const projection=hinge[0]-(centre.x+half.z);
            const atDeck=hinge[1]-projection*Math.tan(deg*Math.PI/180)-start.size[1]/(2*Math.cos(deg*Math.PI/180));
            minGap=Math.min(minGap,atDeck-cart.pos[1]);
        }
    }
    assert.ok(minGap>0);
    console.log('Swing through '+numbers.join(' → ')+'. Max grip '+m(maxReach)+' m, deck edge clears by at least '+m(minGap)+' m.');
}
