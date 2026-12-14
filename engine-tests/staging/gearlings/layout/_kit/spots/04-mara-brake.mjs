// Work spot 04. The rotor stays built when the top camera changes to the spare rail.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptDecoder} from 'meshoptimizer';
import {Mat4, Vec3} from 'playcanvas';
import {measure} from '../contacts.mjs';

const xyz = p => [p.x,p.y,p.z];
const rad = deg => deg * Math.PI / 180;
const box = (id,pos,size,colour,options={}) => ({id,kind:'box',pos,size,colour,...options});
const cylinder = (id,pos,size,colour,rot) => ({id,kind:'cylinder',pos,size,colour,rot});
const seat = (x,z) => [x,18,z];
const dial = {pos:seat(-91.395,-46.34), yaw:0, side:'R'};
const brake = {pos:seat(-93.38,-46.35), yaw:0, side:'L'};
const cx = -91.72;
const dark = '#341d14', pale = '#ffedb2';
const bench = box('brake.bench.top',[cx,18.70,-45.765],[2.70,.13,.46],'#815135');
const rail = box('spare.rail.bench',[-91.60,18.4,-47.85],[2.25,.80,.26],'#795441');
const pivot = [-92.97,18.81,-45.985];
const dialID = 'brake.dial.grip', leverID = 'brake.lever.grip';

// The rotor tilts and the two pairs of canvas fronts have different offsets.
// Compute the support plane under each shoe from the installed mill's triangles.
// Clip each candidate triangle to the shoe's footprint before taking maximum Z.
function front(triangles, width, height, radius, quarter) {
    const u = [1,0,-1,0][quarter], v = [0,1,0,-1][quarter];
    let depth = -Infinity;
    for (const tri of triangles) {
        let poly = tri.map(([x,y,z]) => [x*u+y*v, y*u-x*v-radius, z]);
        for (const [axis, bound] of [[0,width/2],[1,height/2]]) {
            for (const sign of [-1,1]) {
                const inside = [];
                for (let i=0; i<poly.length; i++) {
                    const a = poly[i], b = poly[(i+1)%poly.length];
                    const da = sign*a[axis]-bound, db = sign*b[axis]-bound;
                    if (da <= 0) inside.push(a);
                    if ((da > 0) !== (db > 0))
                        inside.push(a.map((n,j) => n + (b[j]-n)*da/(da-db)));
                }
                poly = inside;
            }
        }
        for (const p of poly) depth = Math.max(depth,p[2]);
    }
    assert(Number.isFinite(depth), 'No sail beneath a mounting shoe');
    return depth;
}

async function mountedBraces() {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
        .registerDependencies({'meshopt.decoder':MeshoptDecoder});
    const file = new URL('../../../../../../dist/morning-assets/mill.glb', import.meta.url);
    const doc = await io.read(fileURLToPath(file));
    const rotor = doc.getRoot().listNodes().find(n => n.getName() === 'windmill_sails');
    const world = new Mat4().set(rotor.getWorldMatrix());
    const tris = [];
    for (const child of rotor.listChildren()) {
        const toRotor = new Mat4().set(child.getMatrix());
        for (const mesh of child.getMesh().listPrimitives()) {
            const positions = mesh.getAttribute('POSITION'), indices = mesh.getIndices().getArray();
            const points = Array.from({length:positions.getCount()},(_,i) =>
                xyz(toRotor.transformPoint(new Vec3(...positions.getElement(i,[])))));
            for (let i=0; i<indices.length; i+=3)
                tris.push([points[indices[i]],points[indices[i+1]],points[indices[i+2]]]);
        }
    }

    const props = [], targets = [];
    for (const [colour, spans, radius] of [[dark,[1.2,1.2,1.2,1.2],3.55],[pale,[1,.95,1.05],6.25]]) {
        spans.forEach((span,i) => {
            const id = 'rotor.brace.' + (colour===dark ? 'dark.' : 'pale.') + (i+1);
            const frame = world.clone().mul(new Mat4().setFromEulerAngles(0,0,90*i));
            const rot = xyz(frame.getEulerAngles());
            const width = span + .24, height = .36;
            const depth = front(tris,width,height,radius,i);
            const place = (x,d) => xyz(frame.transformPoint(new Vec3(x,radius,depth+d)));
            // The contrasting mounting shoe sits flush on this blade. The actual strip
            // between its pin centres matches the timber in the wood layout.
            const trim = colour===dark ? '#ffcd76' : '#422115';
            props.push(
                box(id+'.shoe',place(0,.026),[width,height,.052],trim,{rot}),
                box(id+'.seat',place(0,.067),[width-.084,height-.092,.03],colour,{rot}),
                box(id,place(0,.1029),[span,.077,.0418],colour,{rot}),
            );
            for (const end of [-1,1]) props.push({id:id+'.pin.'+end,kind:'sphere',
                pos:place(end*span/2,.124),size:[.092,.092,.075],colour:trim});
            // A broad, separate recount target is centred on the real fitted bar.
            targets.push({id,reach:false,cameraIndex:0,screenSize:[width,width,.25]});
        });
    }
    const aim = xyz(world.transformPoint(new Vec3(0,0,0)));
    const eye = xyz(world.transformPoint(new Vec3(0,0,16)));
    return {props,targets,aim,eye};
}
const rotor = await mountedBraces();

function lever(angle,catchLift) {
    const length = .24 + catchLift;
    const dx = -length*Math.sin(rad(angle)), dy = length*Math.cos(rad(angle));
    const [x,y,z] = pivot;
    const gripZ = z - .135;
    return [
        box('brake.lever.base',[x+.02,y-.015,z+.022],[.10,.10,.10],'#485364'),
        cylinder('brake.lever.hinge',pivot,[.075,.08,.075],'#e7b650',[90,0,0]),
        box('brake.lever.arm',[x+dx/2,y+dy/2,z],[.038,length,.038],'#243247',{rot:[0,0,angle]}),
        cylinder('brake.lever.axle',[x+dx,y+dy,(z+gripZ)/2],[.038,z-gripZ,.038],'#414c5c',[90,0,0]),
        cylinder(leverID,[x+dx,y+dy,gripZ],[.075,.154,.075],'#e85130',[90,0,0]),
    ];
}

function controls(setting,lit,angle,catchLift) {
    const props = [
        bench,
        box('brake.bench.brass',[cx,18.765,-45.985],[2.7,.045,.035],'#dfb65f'),
        ...[-1,1].map(d => box('brake.trestle.'+d,[cx+d*1.026,18.3175,-45.765],[.13,.635,.40],'#664126')),
        box('brake.backboard',[cx,19.12,-45.64],[2.56,.70,.06],'#754d36'),
        box('brake.cap',[cx,19.49,-45.64],[2.58,.06,.12],'#563720'),
        box('brake.dial.stand',[cx,18.81,-45.955],[.15,.09,.082],'#8c6435'),
        cylinder('brake.dial.body',[cx,19.005,-45.96],[.38,.105,.38],'#be8936',[90,0,0]),
        cylinder('brake.dial.rim',[cx,19.005,-46.017],[.34,.018,.34],'#283342',[90,0,0]),
        cylinder(dialID,[cx,18.84,-46.075],[.070,.11,.070],'#df9938',[90,0,0]),
        box('brake.dial.face',[cx,19.015,-46.045],[.15,.15,.046],'#ebe7d5',
            {text:setting===null ? '' : String(setting),bg:'#fff6d9',fg:'#142332',border:'#ac7831',circle:true}),
        ...lever(angle,catchLift),
    ];
    for (let i=0; i<=10; i++) {
        const angle = 130-26*i;
        const point = r => [cx + r*Math.sin(rad(angle)),19.005+r*Math.cos(rad(angle)),-46.034];
        props.push(box('brake.tick.'+i,point(.149),[.011,.027,.01],'#ffe4a8',{rot:[0,0,-angle]}));
        if (i===setting) props.push(box('brake.pointer',point(.135),[.018,.049,.012],'#ed6a33',{rot:[0,0,-angle]}));
    }
    for (const [i,n] of [0,10].entries())
        props.push(box('brake.limit.'+n,[cx+(.5-i)*.190,18.85,-46.04],[.075,.066,.012],'#fff4ce',
            {text:String(n),bg:'#fff4ce',fg:'#211913',border:''}));

    const targets = [];
    for (let i=0; i<10; i++) {
        const x = cx + (4.5-i)*.24;
        const selected = i < (setting ?? 0), on = i < lit;
        const id = 'lamp.bay.'+i;
        // The ring belongs to the socket. Empty bays have open centres and no glass.
        props.push(
            box('lamp.stem.'+i,[x,19.22,-45.725],[.07,.04,.14],'#94612c'),
            cylinder('lamp.socket.'+i,[x,19.24,-45.79],[.11,.10,.11],'#b78741',[0,0,0]),
            {id,kind:'torus',pos:[x,19.37,-45.77],rot:[-58,0,0],size:[.20,.20,.20],
                colour:selected?'#fff4cf':'#ab8965',emissive:selected?'#ffd677':undefined,
                emissiveIntensity:.6},
        );
        if (selected) props.push({id:'lamp.glass.'+i,kind:'sphere',pos:[x,19.37,-45.77],
            size:[.16,.16,.13],colour:on?'#ffd65e':'#252638',
            ...(on?{emissive:'#ffad13',emissiveIntensity:1.25}:{gloss:.22})});
        targets.push({id,cameraIndex:1,reach:false});
    }
    targets.push(
        {id:'brake.dial.face',reach:false,cameraIndex:1},
        {id:dialID,label:'Turn 0–10',cameraIndex:1,reachKind:'grip',stand:dial},
        {id:leverID,label:'Pull '+angle+'°',cameraIndex:1,reachKind:'grip',stand:brake},
    );
    return {props,targets};
}

function spares([n,m]) {
    const props = [rail,box('spare.rail.bar',[-91.60,18.825,-47.80],[2.16,.05,.11],'#c99557')];
    const targets = [];
    for (const [name,count,x0,colour] of [['dark',n,-92.55+(5-n)*.22,dark],['pale',m,-91.351,pale]]) {
        for (let i=0; i<count; i++) {
            const id = 'spare.'+name+'.'+(i+1), x = x0 + i*.22;
            const pos = [x,19.02,-47.80];
            props.push(box(id,pos,[.13,.34,.09],colour));
            const end = name==='pale' && i===count-1;
            const stand = {pos:seat(pos[0]+(end ? .215 : -.09),-47.415),yaw:180,side:end?'L':'R'};
            targets.push({id,label:'Load '+name+' '+(i+1),cameraIndex:0,reachKind:'grip',stand,face:end?'east':'south'});
        }
    }
    return {props,targets};
}

const top = {rect:[0,.46,1,.54],ortho:true};
const rotorCam = {...top,name:'sails',orthoHeight:9.55,eye:rotor.eye,aim:rotor.aim,clearColor:'#72add8'};
const railCam = {...top,name:'spare rail',orthoHeight:.39,eye:[-91.665,19.47,-48.94],
    aim:[-91.665,19.02,-47.80],far:1.96,clearColor:'#344a5b'};
const consoleCam = {name:'controls',rect:[0,.12,1,.34],ortho:true,orthoHeight:.625,
    eye:[-91.81,20.24,-47.80],aim:[-91.81,19.065,-45.92],clearColor:'#506478'};
const band = {name:'caption-band',rect:[0,0,1,.12],ortho:true,orthoHeight:1,layers:[],
    eye:[0,0,0],aim:[0,0,-1],clearColor:'#161b22'};

function frame(id,title,caption,{load,setting=null,lit=0,angle=12,lift=0,active,hold=false}={}) {
    const lower = controls(setting,lit,angle,lift);
    const upper = load ? spares(load) : rotor;
    const beat = load
        ? 'Spare pickup only. '+load[0]+' dark and '+load[1]+' pale on the rail. Keep the rotor installed. Return to the dial by the north route.'
        : 'Count the installed four dark and three pale. '+(hold?'Hold for touch recount.':'No reaction before pull.');
    return {
        id,title,caption,beat,active,
        boy:hold ? brake : dial,
        props:[...rotor.props,...lower.props,...(load?upper.props:[])],
        targets:[...upper.targets,...lower.targets],
        cameras:[load?railCam:rotorCam,consoleCam,band],
        safe:{left:.03,top:.02,right:.97,bottom:.88},
        gearlings:[],
    };
}

const miss = {hold:true,setting:8,lit:7,angle:50,lift:.008};
const asks = [
    frame('01-dual-camera-rotor-and-console','Eight set, one stays dark','Count the braces again.',miss),
    frame('02-bench-rail-spare-braces','Spare rail · 5 + 3','Set the lamps for these pieces.',{load:[5,3]}),
    frame('03-count-first','Start · all bays empty','How many braces are on the sails?'),
    frame('04-set-before-pull','Eight selected, no reaction','Pull to try your setting.',{setting:8,active:dialID}),
    frame('05-grip','First grip','',{setting:8,active:leverID}),
    frame('06-catch','Lift the catch 8 mm','',{setting:8,active:leverID,lift:.008}),
    frame('07-pull','Halfway through the pull','',{setting:8,active:leverID,lift:.008,angle:31}),
    frame('08-full-pull','Full throw · before the first pass','',{setting:8,active:leverID,lift:.008,angle:50}),
    frame('09-one-unserved','Six set, one brace unserved','Count the braces again.',{...miss,setting:6,lit:6}),
    frame('10-match','Correct pull · reveal only on success','4 + 3 = 7',{...miss,setting:7}),
    frame('11-two-three','Spare rail · 2 + 3','Set the lamps for these pieces.',{load:[2,3]}),
    frame('12-five-two','Spare rail · 5 + 2','Set the lamps for these pieces.',{load:[5,2]}),
    frame('13-three-three','Spare rail · 3 + 3','Set the lamps for these pieces.',{load:[3,3]}),
    frame('14-two-two','Spare rail · conditional 2 + 2','Set the lamps for these pieces.',{load:[2,2]}),
    frame('15-load-last','Last spare in the largest load','',{load:[5,3],active:'spare.pale.3'}),
];

function footprint({pos:[x,,z],size:[w,,d]},label) {
    return {x0:x-w/2,z0:z-d/2,x1:x+w/2,z1:z+d/2,label};
}
const deck = {x0:-93.85,z0:-50.53,x1:-89.98,z1:-45.47,label:'Working deck'};
const hatch = {x0:-92.96,z0:-46.77,x1:-92.24,z1:-45.91,label:'Hatch'};
const zones = [deck,hatch,footprint(bench,'Console'),footprint(rail,'Spare rail')];
const span = {x0:deck.x0,x1:deck.x0+6,z0:-48.612,z1:-47.373,label:'6 m across to loft'};
const crossing = x => seat(x,-47.13);
const walk = [crossing(-92.60), crossing(dial.pos[0]),dial.pos,crossing(dial.pos[0]),
    crossing(brake.pos[0]),brake.pos];
const loading = asks[1].targets.filter(t=>t.id.startsWith('spare.')).map(t=>t.stand.pos);
const route = [...walk,crossing(brake.pos[0]),crossing(loading[0][0]),...loading,
    crossing(loading.at(-1)[0]),crossing(dial.pos[0]),dial.pos];

// A 30 cm walking radius from windmill-v6-walking.json. Axis-aligned centre
// segments against axis-aligned obstacles give the exact continuous clearance.
const obstacles = [...zones.slice(1),
    {x0:-93.027,z0:-46.151,x1:-92.898,z1:-46.019}, // west ladder stile
    {x0:-92.357,z0:-46.128,x1:-92.228,z1:-45.996}, // east stile
    {x0:-93.836,z0:-46.364,x1:-93.711,z1:-45.907}, // outer brace
    {x0:-90.969,z0:-46.411,x1:-90.231,z1:-45.789}, // loose crate before move
];
for (let i=1; i<route.length; i++) {
    const [x,,z] = route[i-1], [u,,v] = route[i];
    assert(x===u || z===v);
    assert(Math.min(x-deck.x0, deck.x1-x,z-deck.z0,deck.z1-z) >= .30);
    for (const {x0,z0,x1,z1} of obstacles) {
        const dx = Math.max(0,x0-Math.max(x,u),Math.min(x,u)-x1);
        const dz = Math.max(0,z0-Math.max(z,v),Math.min(z,v)-z1);
        assert(Math.hypot(dx,dz) >= .30, 'Route blocked near '+x+','+z);
    }
}

export default {folder:'04-mara-brake',title:'04 · Mara’s brake',fixed:true,
    worldPieces:['island','mill'],asks,topDown:{zones:[...zones,span],route}};

// Replay after rendering. A linear catch followed by a monotone 12°→50° arc
// keeps each coordinate between these endpoint extrema. Bound the entire box.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const {kit} = JSON.parse(readFileSync(new URL('../../04-mara-brake/asks.json',import.meta.url)));
    const sweep = asks.slice(4,8).map(a=>measure(a,kit).active);
    const bounds = [0,1,2].map(i=>Math.max(...sweep.map(r=>Math.abs(r.point[i]-r.shoulder[i]))));
    const max = Math.hypot(...bounds);
    assert(max < kit.leanGrip, 'Pull exceeds grip limit');
    console.log('Full pull upper bound',max,'m. Limit',kit.leanGrip,'m. Route segments clear',route.length-1);
}
