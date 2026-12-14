// Independent regression checks for the first visit. Run directly or via verify-wood.
// Read the spec so a bad edit fails before any pictures have to be regenerated.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extent, geometry, measure, shoulderAt} from '../_kit/contacts.mjs';
import spec from '../_kit/spots/03-mara-wood.mjs';

const {kit} = JSON.parse(readFileSync(new URL('asks.json',import.meta.url)));
const shot = n => spec.asks[n-1];
const part = (a,id) => [...a.props,...a.gearlings].find(p=>p.id===id);
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-6, a+' vs '+b);
const fmt = x => x.toFixed(6);
const failures = [];
function check(label,fn) {
    try { fn(); console.log('PASS',label); }
    catch(e) { failures.push(label+' — '+e.message); }
}

// A planted high drop used to make the original upper load appear reachable.
check('Measured crouch cannot be exceeded',()=>{
    const stand={pos:[0,0,0],yaw:0,side:'R',drop:.59};
    const target={id:'floor',stand,reachKind:'grip',face:'top'};
    const props=[{id:target.id,pos:[-.0935,.0385,.378],size:[.0418,.077,1]}];
    const [r]=measure({props,targets:[target]},kit).reaches;
    near(r.stand.drop,.32);
    near(shoulderAt(stand,'R',kit)[1],.5324);
    near(r.dist3d,Math.hypot(.378,.5324-.077));
    assert.equal(r.pass,false);
    for (const drop of [NaN,Infinity,-.001]) {
        assert.throws(()=>measure({props,targets:[{...target,stand:{...stand,drop}}]},kit));
    }
});
let contacts=0;
for (const a of spec.asks) {
    const limited = a.targets.map(t=>t.stand ?
        {...t,stand:{...t.stand,drop:Math.min(.32,t.stand.drop)}} : t);
    for (const r of measure({...a,targets:limited},kit).reaches) {
        contacts++;
        const requested = a.targets.find(t=>t.id===r.id).stand.drop;
        check(a.id+' '+r.id+' drop '+fmt(requested)+' reach '+fmt(r.dist3d),()=>{
            assert.ok(r.pass,'out of reach at measured crouch');
            assert.ok(requested<=.32,'stand asks for too much drop');
            if (/^(17|21)-/.test(a.id)) assert.ok(r.distHoriz<.30);
        });
    }
}
assert.equal(contacts,112);

const bounds = p => {
    const {center,size}=geometry(p);
    return {center, half:extent(p,size).map(d=>d/2)};
};
// The return is pitched about X. In addition to the three world axes use its
// local Z normal. A positive interval gap on any axis proves disjoint boxes.
function clearance(line,object) {
    const b=bounds(object), d=b.center.map((v,i)=>v-line.pos[i]);
    const half=bounds(line).half;
    const gap=d.map((v,i)=>Math.abs(v)-b.half[i]-half[i]);
    const angle=line.rot[0]*Math.PI/180, s=Math.sin(angle), c=Math.cos(angle);
    assert.equal(line.rot[1],0); assert.equal(line.rot[2],0);
    return Math.max(...gap,Math.abs(c*d[2]-s*d[1])-Math.abs(c)*b.half[2]-Math.abs(s)*b.half[1]-line.size[2]/2);
}
for (const n of [1,7,8,41,42]) {
    const a=shot(n), lip=part(a,'high.post.lip'), lines=a.props.filter(p=>p.id.startsWith('hoist.rope.'));
    const [down,across]=lines;
    check(a.id+' line bears on full lip',()=>{
        assert.equal(lines.length,5);
        const [x,y,z]=lip.pos, [w,h,l]=lip.size;
        near(down.pos[0]+down.size[0]/2,x-w/2);
        near(across.pos[1]-across.size[1]/2,y+h/2);
        assert.ok(Math.abs(across.pos[2]-z)+across.size[2]/2<=l/2);
        assert.ok(Math.abs(across.pos[0]-x)+w/2<=across.size[0]/2);
        // Test the actual pitched ends, not just overlapping bounding boxes.
        const angle=down.rot[0]*Math.PI/180;
        const end=sign=>[0,Math.cos(angle),Math.sin(angle)].map((d,i)=>
            down.pos[i]+sign*d*(down.size[1]-.022)/2);
        const knot=part(a,'tie.knot'), bottom=end(-1), top=end(1);
        assert.ok(Math.hypot(bottom[0]-knot.pos[0],bottom[1]-knot.pos[1])<knot.size[0]/2);
        near(bottom[2],knot.pos[2]);
        near(top[0],across.pos[0]-across.size[0]/2+.011);
        near(top[1],across.pos[1]); near(top[2],across.pos[2]);
        for (let i=2;i<lines.length;i++) {
            const wheel=part(a,'sheave.'+(i-2));
            assert.ok(clearance(lines[i],lines[i-1])<=1e-6);
            for (const line of [lines[i-1],lines[i]]) {
                const axis=line.size.indexOf(Math.max(...line.size));
                wheel.pos.forEach((v,j)=>near(Math.abs(v-line.pos[j]),j===axis ? (line.size[j]-.022)/2 : 0));
            }
        }
        const eye=part(a,'cargo.cage.eye'), drop=lines.at(-1);
        assert.ok(Math.hypot(drop.pos[0]-eye.pos[0],drop.pos[1]-drop.size[1]/2-eye.pos[1])<eye.size[0]/2);
        near(drop.pos[2],eye.pos[2]);
    });
    if (!a.gearlings.some(g=>g.id==='crawler.high')) continue;
    for (const id of ['crawler.high','crawler.shank','crawler.hook']) {
        const gap=Math.min(...lines.map(line=>clearance(line,part(a,id))));
        check(a.id+' rope to '+id+' gap '+fmt(gap),()=>assert.ok(gap>0,'overlap'));
    }
}

// CHECK-FINAL 382 reserves a separate empty trip. Check dimensions only.
// Measure to the underside of the lowest overhead member, not its centre.
check('Empty cage and upper opening fit a 0.56 m wide, 1.25 m tall rider',()=>{
    const empty=shot(1), floor=part(empty,'cargo.cage.floor'), [x,,z]=floor.pos;
    const deck=floor.pos[1]+floor.size[1]/2;
    assert.ok(!empty.props.some(p=>p.id.startsWith('cargo.cradle')||p.id==='cargo.wood'));
    const post=part(empty,'cargo.cage.post.0.0');
    const width=2*Math.abs(x-post.pos[0])-post.size[0], length=2*Math.abs(z-post.pos[2])-post.size[2];
    const yoke=part(empty,'cargo.cage.yoke');
    const headroom=yoke.pos[1]-yoke.size[1]/2-deck-kit.height;
    const gate=shot(8).gate, opening=gate.max[2]-gate.min[2];
    const threshold=part(shot(8),'upper.threshold'), apron=part(empty,'apron');
    near(width,.8); near(length,1.35); near(yoke.pos[1]-deck,1.52);
    near(headroom,.2425); near(opening,1.32);
    // Gate max Y is a shader clip bound. The jambs have no lintel.
    near(gate.max[1],19.30);
    near(threshold.pos[1]+threshold.size[1]/2,18);
    near(deck-apron.pos[1]-apron.size[1]/2,.21);
    const controls=measure(shot(6),kit).reaches;
    const westEdge=x-floor.size[0]/2;
    for (const r of controls) assert.ok(westEdge-r.point[0]>r.limit,'revisit control reach from the cage');
    console.log('Lower controls west of cage edge (m)',controls.map(r=>fmt(westEdge-r.point[0])));
    for (const dimension of [width,length,opening]) assert.ok(dimension>.56);
    console.log('Empty margins per side/end, overhead, per jamb (m)',[(width-.56)/2,(length-.56)/2,headroom,(opening-.56)/2].map(fmt));
});

assert.equal(failures.length,0,'\n'+failures.join('\n'));
