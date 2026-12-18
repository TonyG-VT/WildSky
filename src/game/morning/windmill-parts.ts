// Mara's visit on the live Haven scene. All engine nodes, lenses, gestures and
// drawing resources live on this side of the part / renderer boundary.
import {
    Color, Entity, type GraphNode, Mesh, MeshInstance, PIXELFORMAT_RGBA8, PROJECTION_ORTHOGRAPHIC,
    PROJECTION_PERSPECTIVE, Quat, StandardMaterial, Texture, Vec3, Vec4,
} from 'playcanvas';
import { brass, cream, group, iron, shapes, wood, type Shapes } from './props.ts';
import { pointAlong, threadPoints, type ThreadSpec } from '../../core/sky/threads.ts';
import { Threads } from '../../world/sky/parts.ts';
import type { Sky } from '../../world/sky/sky.ts';
import type { Shell } from '../shell.ts';
import type { MillState } from '../../parts/mill-1/lesson.ts';
import type { WorkPose } from '../../parts/mill-1/travel.ts';
import type { Point3 } from '../../core/child-pose.ts';
import type { WalkFrame } from './island-walk.mjs';
import type { MorningWorld } from './island-world.mjs';
import { shotFor } from '../../parts/mill-1/views.ts';
import {
    brakeTime, clamp, ease, OAK, RED, ROPE_TOP, ROPE_FOOT, ROTOR_PASS, sensorAngle, slot, YARN, type Point
} from '../../parts/mill-1/stage-geometry.ts';
import { between, mountKit, pin, point, ring, stockStage, workers, type Draw, type Mark } from './windmill-cord.ts';

export interface MillHost {
    root: Entity;
    player: Entity;
    mara: Entity;
    tassel: Entity;
    world: MorningWorld;
    restoreWalk(position: Point3, yaw: number): void;
    activate(on: boolean): void;
    clearPose?: () => void;
    takeControl?: () => boolean;
    step?: (dt: number, frame: WalkFrame, walking: boolean) => WalkFrame;
    running: boolean;
}

export async function createMillStage(shell: Shell, root: Entity, sky: Sky) {
    const sails = root.findByName('windmill_sails');
    if (!(sails instanceof Entity)) throw new Error('Missing windmill sails in Haven');
    const world = group(root,'Mara’s workshop');
    const make = shapes();
    const crew = await workers(shell,world,make);
    const kit = mountKit(world,make);
    const stock = stockStage(world,make,kit);
    const brake = brakeStage(shell,world,sails,make);
    const ending = payoff(shell,root,world,sky,make);
    const start = point(ROPE_TOP), end = point(ROPE_FOOT);
    start.y += 1.16; end.y += 1.16;
    between(make(world,'Descent rope','cylinder',YARN,0,0,0,1,1,1),start,end,.032);
    for(const p of [start,end]){
        make(world,'Rope post','cylinder',wood,p.x,p.y-.49,p.z-.14,.079,1.36,.079);
        make(world,'Rope cleat','box',wood,p.x,p.y,p.z-.07,.079,.082,.25);
    }
    sky.addWorldMaterials(world);
    const anchors=new Map<string,Vec3>();
    const mark: Mark = (id,pos)=>anchors.set(id,Array.isArray(pos)?point(pos):pos instanceof Entity?pos.getPosition().clone():pos.clone());
    let t=0, elapsed=0, phase='', destroyed=false;
    function update(s:MillState, dt:number, fraction=0, player?:Entity, work?:WorkPose) {
        if(destroyed)return;
        t+=dt;
        elapsed=s.phase===phase?elapsed+dt:0;
        phase=s.phase;
        anchors.clear();
        let motion=elapsed;
        if (work?.action==='swing' && s.phase==='second') motion=.66*work.progress;
        const d:Draw={s,dt,t,elapsed:motion,fraction:clamp(fraction),mark,player,work};
        kit.hoist.update(d);
        crew.update(d);
        stock(d);
        brake.update(d);
        ending.update(d);
        mark('rope',start);
    }
    return {update,point:(id:string)=>anchors.get(id)?.clone(),destroy(){
        if(destroyed)return;
        destroyed=true;
        crew.destroy();
        brake.destroy();
        ending.destroy();
        kit.destroy();
        world.destroy();
        anchors.clear();
    }};
}

// Sails, spare rail and ten lamps.
const DARK = '#341d14', PALE = '#ffedb2';
const depths = [1.00348,.731,.96276,.75465,.97496,.73721,.96567];
const lengths = [1.2,1.2,1.2,1.2,1,.95,1.05];

function panel(world: Entity, make: Shapes) {
    const root = group(world,'landing_panel',-91.72,18,-46.31);
    root.setLocalEulerAngles(0,180,0);
    make(root,'windmill_gauge_bench','box',wood,0,.70,-.545,2.7,.13,.46);
    make(root,'edge','box',brass,0,.765,-.325,2.7,.039,.038);
    for(const side of [-1,1])make(root,'trestle','box',OAK,side*1.026,.3175,-.545,.13,.635,.40);
    make(root,'brake.backboard','box',OAK,0,1.12,-.67,2.56,.70,.06);
    make(root,'brake.cap','box',wood,0,1.49,-.67,2.58,.06,.12);
    pin(root,make,'brake.dial.rim',0,1.005,-.340,.37,brass,.120);
    pin(root,make,'brake.dial.face',0,1.005,-.273,.317,iron,.02);
    const knob=pin(root,make,'brake.dial.grip',0,.84,-.235,.07,brass,.11);
    make(root,'brake.mount','box',iron,1.25,.76,-.372,.21,.23,.15);
    const hinge=group(root,'brake.lever.hinge',1.25,.81,-.325);
    pin(hinge,make,'pivot',0,0,0,.13,brass,.14);
    make(hinge,'brake.lever.arm','box',iron,0,.124,0,.048,.248,.037);
    const grip=pin(hinge,make,'brake.lever.grip',0,.24,.135,.075,RED,.154);
    const bays=Array.from({length:10},(_,i)=>{
        const b=group(root,'bay_'+i,(i-4.5)*.24,1.37,-.54);
        make(b,'lamp.socket','cylinder','#ba893d',0,-.13,0,.108,.1,.108);
        const rim=ring(b,make,0,0,0,.092,'#967758',.014);
        const selected=ring(b,make,0,0,0,.093,'#fff3ab',.022);
        for(const e of [rim,selected])e.setLocalEulerAngles(-28,0,0);
        const empty=make(b,'globe_empty','sphere','#686561',0,0,0,.135,.135,.108);
        const glass=make(b,'globe_off','sphere','#212739',0,0,0,.157,.157,.132);
        const lit=make(b,'globe_lit','sphere',cream,0,0,0,.16,.16,.14);
        return {b,rim,selected,empty,glass,lit};
    });
    function pull(t:number,lift:boolean){
        hinge.setLocalEulerAngles(0,0,-12-38*t);
        grip.setLocalPosition(0,lift?.248:.24,.135);
    }
    return {root,knob,grip,bays,pull};
}

function inscription(shell: Shell, world: Entity, make: Shapes) {
    const surface=document.createElement('canvas');
    surface.width=640;
    surface.height=150;
    const ctx=surface.getContext('2d')!;
    const texture=new Texture(shell.stage.device,{width:640,height:150,format:PIXELFORMAT_RGBA8,mipmaps:false});
    const text=new StandardMaterial();
    text.diffuseMap=texture;
    text.emissiveMap=texture;
    text.emissive.set(.5,.5,.5);
    text.update();
    const plaque=make(world,'brake.equation','box',iron,-91.72,19.033,-46.123,.93,.212,.02);
    plaque.setLocalEulerAngles(0,180,0);
    plaque.render!.meshInstances[0].material=text;
    let before='';
    return {
        show(sum:string){
            plaque.enabled=!!sum;
            if(!sum || before===sum)return;
            before=sum;
            ctx.fillStyle='#193736';ctx.fillRect(0,0,640,150);
            ctx.strokeStyle='#dbab5d';ctx.lineWidth=8;ctx.strokeRect(5,5,630,140);
            ctx.font='bold 108px Georgia';ctx.textAlign='center';ctx.textBaseline='middle';
            ctx.fillStyle='#fff2bf';ctx.fillText(sum,320,80,580);
            texture.setSource(surface);
        },
        destroy(){text.destroy();texture.destroy();},
    };
}

function braces(sails: Entity, make: Shapes) {
    return lengths.map((length,i)=>{
        const e=group(sails,'rotor.brace.'+(i<4?'dark.':'pale.')+(i%4+1));
        e.setLocalEulerAngles(0,0,90*(i%4));
        const r=i<4?3.55:6.25, depth=depths[i];
        const trim=i<4?brass:DARK;
        make(e,'mount','box',trim,0,r,depth-.077,length+.24,.36,.052);
        make(e,'brace','box',i<4?DARK:PALE,0,r,depth-.02,length+.14,.256,.065);
        for(const side of [-1,1])pin(e,make,'end pin',side*length/2,r,depth+.025,.092,trim,.075);
        return e;
    });
}

function spareLoad(root: Entity, make: Shapes, dark:number, pale:number){
    const stand=group(root,'spare.rail',-91.60,18,-47.85);
    make(stand,'spare_rail_bench','box',wood,0,.745,0,2.25,.11,.26);
    make(stand,'spare_rail_bar','box',brass,0,.825,.05,2.22,.05,.088);
    for(const x of [-.91,.91])make(stand,'leg','box',OAK,x,.35,0,.14,.70,.22);
    const samples:Entity[]=[];
    for(let i=5-dark;i<5+pale;i++){
        const old=i<5;
        const piece=group(stand,old?'spare.dark.'+i:'spare.pale.'+(i-4),old?-.95+.22*i:.249+.22*(i-5),.85,.05);
        make(piece,'sample','box',old?DARK:PALE,0,.17,0,.13,.34,.09);
        for (const y of [.045,.295]) pin(piece,make,'pin',0,y,-.05,.030,old?brass:iron,.02);
        const glow=make(piece,'old wood highlight','box',brass,0,.17,-.051,.132,.036,.012);
        glow.enabled=false;
        samples.push(piece);
    }
    return {stand,samples};
}

export function brakeStage(shell: Shell, root: Entity, sails: Entity, make: Shapes){
    const console=panel(root,make);
    const plaque=inscription(shell,root,make);
    const seven=braces(sails,make);
    const ends=lengths.map((_,i)=>{
        const e=group(sails,'count sensor '+i);
        e.setLocalEulerAngles(0,0,(i%4)*90);
        if (i>=4) {
            // Bare iron seats are visible from below before the first repair.
            for (const sign of [-1,1]) {
                const x=sign*lengths[i]/2;
                make(e,'empty seat','box',iron,x,6.25,depths[i]-.067,.21,.38,.065);
                pin(e,make,'seat stud',x,6.25,depths[i]-.015,.099,brass,.039);
            }
        }
        return e;
    });
    const glints=lengths.map((span,i)=>make(ends[i],'brass outline','box',brass,0,i<4?3.55:6.25,depths[i]+.082,span+.19,.068,.015));
    const lamps=['#ffd34b','#f38336'].map(hex=>{
        const glow=new StandardMaterial();
        glow.diffuse=new Color().fromString(hex);
        glow.emissive=new Color().fromString(hex);
        glow.emissiveIntensity=1.45;
        glow.update();return glow;
    });
    const sensor=make(root,'rail.pickup','box',brass,0,0,0,.104,.082,.07);
    let rail:ReturnType<typeof spareLoad> | null=null, load=-1, release=0;
    function update({s,mark,t,dt,elapsed,fraction}:Draw){
        const scanning=s.phase==='scan', upper=brakeTime(s), spare=upper&&!s.running&&s.sum>0;
        // Each timed sensor event moves the rotor through one sector. Failures
        // hold the actual angle, so a recount uses the same seven pieces.
        const sample = scanning ? fraction : 0;
        const progress = sensorAngle(s.passed, sample);
        const current = !s.sum && scanning && sample>.58 ? ROTOR_PASS[s.passed] : -1;
        release=s.running?release+dt:0;
        const crank=(s.job>=5?2:s.job>0?1:0)+(s.phase==='rotate'?ease(fraction):0);
        const yaw=-45-crank*90-(s.sum?0:progress)-release*28;
        sails.setLocalEulerAngles(0,0,yaw+(s.tied?0:Math.sin(t*2.3)*1.6));
        mark('hub',sails);
        seven.forEach((e,i)=>{
            e.enabled=i<4+s.braces;
            glints[i].enabled=!spare&&(s.hint==='6.T43'?i<4:s.touches.includes(i)||i===current);
            if (!spare&&e.enabled)mark('brace'+i, ends[i].getWorldTransform().transformPoint(new Vec3(0,i<4?3.55:6.25,depths[i])));
        });
        const id=spare?s.sum:-1;
        if(load!==id){
            rail?.stand.destroy();
            load=id;
            rail=spare?spareLoad(root,make,s.dark,s.pale):null;
        }
        sensor.enabled=!!rail&&scanning;
        if(rail){
            rail.samples.forEach((piece,i)=>{
                const p=piece.getPosition();
                const tick=s.hint==='6.T43'?i<s.dark:s.touches.includes(i);
                piece.findByName('old wood highlight')!.enabled=s.hint==='6.T43'&&i<s.dark;
                const trip=scanning&&s.passed===i?Math.sin(fraction*Math.PI):0;
                piece.setLocalEulerAngles(-9*trip,0,(tick?8:0));
                mark('brace'+i,[p.x,p.y+.17,p.z]);
                if(scanning&&s.passed===i)sensor.setLocalPosition(p.x,18.87+.08*trip,-47.89);
            });
        }
        const handle=scanning?(s.passed?1:ease(fraction/.46)):Number(['result','recount','sumOffer','release'].includes(s.phase)||s.running);
        console.pull(handle,Boolean(handle)||scanning&&fraction>.05);
        console.knob.setLocalEulerAngles(90,0,-26*s.rings.length);
        console.bays.forEach(({b,rim,selected,empty,glass,lit},i)=>{
            const order=s.rings.indexOf(i);
            selected.enabled=order>=0;
            rim.enabled=order<0;
            empty.enabled=order<0;
            glass.enabled=order>=s.lit;
            lit.enabled=order>=0&&order<s.lit;
            if(lit.enabled)lit.render!.meshInstances[0].material=lamps[(s.sum?order:ROTOR_PASS[order])<s.dark?0:1];
            mark('lamp'+i,b);
        });
        mark('grip',console.grip);
        mark('knob',console.knob);
        plaque.show(s.phase==='result'?s.dark+' + '+s.pale+' = '+s.lit:'');
    }
    const rest=sails.getLocalRotation().clone();
    return {update,destroy(){
        sails.setLocalRotation(rest);
        for (const item of [...seven,...ends]) item.destroy();
        plaque.destroy();
        for (const lamp of lamps) lamp.destroy();
    }};
}

// A single finite delivery along a world thread, sharing its curve, shader,
// light and material. The sky's repeating inter-island traffic stays separate.
function delivery(shell:Shell, world:Entity, sky:Sky) {
    const span:ThreadSpec = {id:'mill.bakery',from:[-82,23,-43],to:[-26,5,-1],slack:0};
    const root=group(world,'Plum’s thread');
    const line=new Threads(shell.stage.device,[span],sky.layer.id,root);
    const defaultBeads=root.findByName('aw-sky-beads') as Entity;
    const material=defaultBeads.render!.meshInstances[0].material!;
    defaultBeads.enabled=false;
    const beads=group(root,'Mill spool');
    const mesh=new Mesh(shell.stage.device);
    const xyz=new Float32Array(120), normal=new Float32Array(120);
    const corners=new Float32Array(80), display=new Float32Array(80);
    const indices:number[]=[];
    for(let i=0;i<10;i++){
        corners.set([-1,-1,1,-1,1,1,-1,1],8*i);
        const k=4*i;
        indices.push(k,k+1,k+2,k,k+2,k+3);
        for(let j=0;j<4;j++)normal[3*(k+j)+2]=1;
    }
    mesh.setPositions(xyz);mesh.setNormals(normal);mesh.setUvs(0,corners);mesh.setUvs(1,display);
    mesh.setIndices(indices);mesh.update();
    beads.addComponent('render',{layers:[sky.layer.id],castShadows:false,receiveShadows:false});
    const instance=new MeshInstance(mesh,material,beads);
    instance.drawOrder=40;
    instance.cull=false;
    beads.render!.meshInstances=[instance];
    root.enabled=false;
    const path=new Float32Array(3*64);
    let shipping=0;
    function update({s,dt,mark}:Draw){
        mark('beads',[-54,14,-22]);
        root.enabled=s.beads>0;
        if(!root.enabled)return;
        shipping+=dt;
        const f=sky.model.frame(shell.clock.now);
        line.update({...f,light:sky.air(),threads:[{spec:span,light:ease(shipping/.4)}]});
        threadPoints(span,f.timeSec,64,path,line.shape);
        for(let i=0;i<10;i++){
            const u=s.phase==='done'?1:clamp((shipping-.08-i*.18)/3.6);
            const centre=pointAlong(path,64,u,[0,0,0]);
            for(let j=0;j<4;j++){
                xyz.set(centre,(4*i+j)*3);
                display[(4*i+j)*2]=.6;
                display[(4*i+j)*2+1]=i<s.beads?ease(u/.03)*ease((1-u)/.04):0;
            }
        }
        mesh.setPositions(xyz);mesh.setNormals(normal);mesh.setUvs(0,corners);mesh.setUvs(1,display);
        mesh.update(undefined,false);
    }
    return {update,destroy(){
        root.destroy();
        for(const mat of line.materials)mat.destroy();
    }};
}

// Newer spring trees need no particular branch or root mesh. Prefer the
// authored fork when present. Otherwise grow from the trunk at the same seat.
function branchAtSpring(root:Entity,world:Entity,make:Shapes){
    const tree=root.findByName('AWST_YoungSpring');
    const fork=tree?.findByName('AWST_Branch_001') as Entity|undefined;
    const depth=tree?.findByName('AWST_RootDepth_002');
    if(depth)depth.enabled=false;
    if(fork)return fork;
    const p=tree?.getPosition()??new Vec3(-86.25,20.28,-79.75);
    const branch=group(world,'Spring fork',p.x+.10,p.y+2.44,p.z+.06);
    const limb=(to:Vec3,from:Vec3,width:number)=>{
        between(make(branch,'fork','cylinder','#795131',0,0,0,1,1,1),from,to,width);
    };
    const crook=point([.61,.29,.14]);
    limb(crook,new Vec3(),.105);
    for(const [x,y,z] of [[1.14,.90,.20],[.58,.76,.50],[1.37,.44,.42]]){
        const end=new Vec3(x,y,z);
        limb(end,crook,.068);
        for(let k=0;k<4;k++)make(branch,'spring leaf','sphere',k%2?'#79a34f':'#b4cd65',
            x+.12*Math.cos(k*1.57),y+.07*k,z+.11*Math.sin(k*1.57),.34,.16,.23).setLocalEulerAngles(0,35*k,17*k);
    }
    return branch;
}

export function springGrowth(root: Entity, world: Entity, make: Shapes) {
    const fork = branchAtSpring(root, world, make);
    let growth = 0;
    return ({s, dt, mark}: Draw) => {
        if (s.branch) growth = s.phase === 'done' || s.lines[0] !== '6.89' ? 1 : clamp(growth + dt/1.9);
        else growth = 0;
        fork.enabled = s.branch;
        const scale = Math.max(.001, ease(growth));
        fork.setLocalScale(scale, scale, scale);
        mark('branch', fork);
        return fork;
    };
}

export function payoff(shell:Shell,root:Entity,world:Entity,sky:Sky,make:Shapes){
    const spring=springGrowth(root,world,make);
    const bells=Array.from({length:5},(_,i)=>root.findByName('clock_tower_bell_'+(i+1)));
    const wheel=root.findByName('windmill_wheel');
    const hands=['north','east','south','west'].flatMap(face=>['hour','minute'].map(kind=>{
        const hand=root.findByName('clock_tower_hand_'+face+'_'+kind);
        return {hand,rest:hand?.getLocalRotation().clone(),turn:kind==='hour'?90:160};
    }));
    const shipment=delivery(shell,world,sky);
    let previous=-1,ringTime=1;
    function update(d:Draw){
        const {s,dt,mark}=d;
        spring(d);
        mark('clock',[-84.75,22.1,8.75]);
        if(wheel)mark('wheel',wheel.getPosition());
        if(previous!==s.strokes){
            if(previous>=0&&s.strokes>previous)ringTime=0;
            previous=s.strokes;
            for(const {hand,rest,turn} of hands)if(hand&&rest){
                hand.setLocalRotation(rest);
                hand.rotateLocal(0,turn*s.strokes/7,0);
            }
        }
        ringTime+=dt;
        const angle=ringTime>=1?0:19*Math.cos(2*Math.PI*ringTime)*(1-ease(ringTime));
        for(const bell of bells)bell?.setLocalEulerAngles(0,0,angle);
        shipment.update(d);
    }
    return {update,destroy(){
        shipment.destroy();
        for(const bell of bells)bell?.setLocalEulerAngles(0,0,0);
        for(const {hand,rest} of hands)if(hand&&rest)hand.setLocalRotation(rest);
    }};
}

// Project actions and speaker labels through the active lens.
export interface Pixel { x: number; y: number }
export type Find = (id: string) => Vec3 | undefined;
export function views(shell: Shell, host: MillHost, find: Find) {
    const main = shell.stage.camera, lens = main.camera!;
    const original = { nearClip:lens.nearClip, farClip:lens.farClip, fov:lens.fov, rect:lens.rect.clone(),
        projection:lens.projection, orthoHeight:lens.orthoHeight, horizontalFov:lens.horizontalFov };
    const upper = new Entity('Brake pickup view');
    upper.addComponent('camera', { priority: lens.priority+1, projection: PROJECTION_ORTHOGRAPHIC,
        rect: new Vec4(0,.46,1,.54), nearClip: .03, farClip: 100 });
    host.root.addChild(upper);
    upper.enabled = false;
    let shot = 'free';
    function aim(eye: Point, target: Point, fov: number) {
        main.setPosition(...eye);
        main.lookAt(...target);
        lens.fov = fov;
    }
    function split(s: MillState) {
        upper.enabled = true;
        lens.rect = new Vec4(0,.12,1,.34);
        lens.projection = PROJECTION_ORTHOGRAPHIC;
        lens.orthoHeight = .625;
        aim([-91.81,20.24,-47.80],[-91.81,19.065,-45.92],40);
        upper.camera!.orthoHeight = s.sum ? Math.max(.39, 1.16*.54*innerHeight/innerWidth) : 9.55;
        upper.camera!.farClip = s.sum ? 1.96 : 100;
        if (s.sum) {
            upper.setPosition(-91.665,19.47,-48.94);
            upper.lookAt(-91.665,19.02,-47.80);
        } else {
            upper.setPosition(-85.3271,27.4121,-28.7557);
            upper.lookAt(-85.4242,25.1874,-44.60);
        }
    }
    function reset() {
        upper.enabled = false;
        Object.assign(lens,original);
        host.player.enabled = true;
        host.tassel.enabled = true;
    }
    function draw(s: MillState, moving: boolean, free: boolean, work?:WorkPose, facing=0) {
        // Keep the handoff in view during the short sidesteps between grips.
        const transfer = work && work.progress>0 && (work.progress<1 ||
            work.action==='pullCarrier' || work.action==='unload') ? work.action : null;
        const story = shotFor(s,moving);
        const next = free ? story==='behind' ? 'behind' : 'free' : transfer==='swing' ? 'fit' : transfer ?? story;
        if (next !== shot) reset();
        shot = next;
        if (shot==='free') return;
        const close = ['rack','joint','guess','align','inspect','bars'].includes(shot);
        host.player.enabled = !close;
        host.tassel.enabled = !close && shot !== 'split';
        lens.nearClip = .025;
        lens.horizontalFov = false;
        const [x,y,z] = slot(s);
        // Keep both studs and the entire payout visible on a tablet in landscape.
        const narrow = Math.max(1,1.61*innerHeight/innerWidth);
        const zoom = (s.easier ? .92 : 1)*narrow;
        switch (shot) {
            case 'behind': {
                const feet = host.player.getPosition();
                const yaw = facing * Math.PI/180;
                const chest: Point = [feet.x,feet.y+.85,feet.z];
                const want: Point = [feet.x-2.32*Math.sin(yaw), feet.y+1.64, feet.z-2.32*Math.cos(yaw)];
                const obstruction = host.world?.sweepSphere(chest,want,.105);
                const scale = obstruction?.hit ? Math.max(.29,obstruction.fraction-.035) : 1;
                aim([chest[0]+(want[0]-chest[0])*scale,chest[1]+.79*scale,
                    chest[2]+(want[2]-chest[2])*scale],chest,54);
                break;
            }
            case 'split': split(s); break;
            case 'sails': aim([-86,26.6,-23.3],[-85.42,25.19,-44.6],50); break;
            case 'welcome': aim([-95.48,13.70,-46.55],[-97.12,12.98,-49.22],43); break;
            case 'guess': case 'align': aim([-97.30,14.63,-48.44],[-97.29,12.72,-49.54],36*narrow); break;
            case 'rope': aim([-96.77,14.68,-45.29],[-95.65,13.33,-48.21],54); break;
            case 'apron': aim([-98.18,17.72,-40.5],[-94.72,13.42,-46.95],51); break;
            case 'ladder': aim([-93.66,16.78,-48.96],[-92.62,16.86,-46.36],72); break;
            case 'slide': aim([-101,16.7,-54.75],[-94.6,15.9,-50.25],56); break;
            case 'rack': aim([-97.23,13.01,-48.05],[-97.23,12.884,-49.70],38*zoom); break;
            case 'basket': aim([-95.34,13.86,-47.22],[-96.18,12.62,-49.15],47); break;
            case 'load': aim([-94.305,13.46,-49.562],[-95.36,12.402,-49.12],63); break;
            case 'pullCarrier': case 'parkCarrier':
                aim([-95.97,19.23,-49.33],[-94.71,18.47,-49.03],60); break;
            case 'unload': aim([-95.455,19.36,-49.562],[-94.40,18.302,-49.12],63); break;
            case 'down': aim([-91.6,20.6,-46.24],[-93.35,18.72,-49.5],48); break;
            case 'hoist': aim([-105.21,17.62,-44.23],[-94.68,15.75,-49.12],52); break;
            case 'deck': aim([-92.04,22.7,-44.63],[-92.04,18.13,-47.99],56); break;
            case 'joint': aim([x+.59,y+.19,z+1.59],[x+.59,y-.03,z],40*zoom); break;
            case 'bars': aim([x+.59,19.54,z+2.08],[x+.54,18.55,z],43); break;
            case 'inspect': aim([x+.52,y+.42,z+1.86],[x+.52,y-.33,z],44*narrow); break;
            case 'fit': aim([-92.05,19.42,-45.73],[-91.90,18.72,-48.60],53); break;
            case 'clock': aim([-82.6,22.7,22.5],[-84.75,20.92,8.75],33); break;
            case 'tree': aim([-82.6,22.2,-74.8],[-86.25,23.3,-79.75],34); break;
            case 'wheel': case 'beads': {
                const p = find(shot) ?? new Vec3(-85,16,-48);
                if (shot === 'wheel') aim([p.x+13,p.y+3,p.z+8],[p.x,p.y,p.z],49);
                else aim([-88,29,-37],[-57,14,-19],58);
                break;
            }
        }
    }
    // Project into CSS pixels, accounting for each camera's own viewport.
    function project(p: Vec3, top = false): Pixel | null {
        const camera = top && upper.enabled ? upper : main;
        const c = camera.camera!, r = c.rect;
        const v = p.clone().sub(camera.getPosition());
        const d = v.dot(camera.forward);
        if (d < c.nearClip || d > c.farClip) return null;
        const h = c.projection === PROJECTION_PERSPECTIVE ? Math.tan(c.fov*Math.PI/360)*d : c.orthoHeight;
        const unit = innerHeight*r.w/(2*h);
        return {x: (r.x+r.z/2)*innerWidth+v.dot(camera.right)*unit,
            y: (1-r.y-r.w/2)*innerHeight-v.dot(camera.up)*unit};
    }
    function point(id: string) {
        const pos = find(id);
        return pos ? project(pos,id.startsWith('brace')) : null;
    }
    function speaker(id: 'mara'|'tassel') {
        const actor = id === 'mara' ? host.mara : host.tassel;
        if (!actor.enabled || shot === 'split') return null;
        const anchor = actor.getPosition().clone();
        anchor.y += id === 'mara' ? 1.74 : .32;
        const p = project(anchor);
        return p && p.x>0 && p.x<innerWidth && p.y>0 && p.y<innerHeight ? p : null;
    }
    function eye(): Point {
        const v=main.getPosition();
        return [v.x,v.y,v.z];
    }
    return { draw, eye, project: (p: Point) => project(new Vec3(...p)), point, speaker, current: () => shot, close() { reset(); upper.destroy(); } };
}

// Reach from the animated pose.
function pointBone(joint: GraphNode, end: GraphNode, goal: Vec3) {
    const from = end.getPosition().clone().sub(joint.getPosition()).normalize();
    const to = goal.clone().sub(joint.getPosition()).normalize();
    joint.setRotation(new Quat().setFromDirections(from,to).mul(joint.getRotation()));
}

// The clip establishes the shoulder. Solve only the two joints below it for
// contact at a reachable prop. Never lengthen a limb or edit the climb clip.
export function reach(player: Entity, hand: 'L'|'R', target: Vec3) {
    const shoulder = player.findByName(hand+'_Upperarm');
    const elbow = player.findByName(hand+'_Forearm');
    const palm = player.findByName(hand+'_PalmSocket');
    if (!shoulder || !elbow || !palm) return;
    const origin = shoulder.getPosition().clone();
    const dir = target.clone().sub(origin);
    const a = origin.distance(elbow.getPosition());
    const b = elbow.getPosition().distance(palm.getPosition());
    const c = dir.length();
    if (c > a+b || c < Math.abs(a-b)+.001) return;
    dir.normalize();
    const along = (a*a+c*c-b*b)/(2*c);
    const out = player.right.clone().mulScalar(hand==='L'?1:-1);
    out.y -= 1.4;
    out.sub(dir.clone().mulScalar(out.dot(dir))).normalize();
    const bend = origin.add(dir.mulScalar(along)).add(out.mulScalar(Math.sqrt(Math.max(0,a*a-along*along))));
    pointBone(shoulder,elbow,bend);
    pointBone(elbow,palm,target);
    return palm.getPosition().distance(target);
}

// A beat that restarts the squat clock drops the depth in one frame. Hold the
// depth he had already reached until that squat comes back, or until it is over.
type CrouchHold = { prev: number; held: number; holding: boolean; lowSince: number; last: number };
const crouchHolds = new WeakMap<object, CrouchHold>();

export function steadyCrouch(player: object, depth: number, now: number): number {
    let hold = crouchHolds.get(player);
    if (!hold) {
        hold = { prev: depth, held: depth, holding: false, lowSince: -1, last: now };
        crouchHolds.set(player, hold);
        return depth;
    }
    if (now - hold.last > 0.45) {
        hold.holding = false;
        hold.lowSince = -1;
        hold.prev = depth;
        hold.last = now;
        return depth;
    }
    hold.last = now;
    if (!hold.holding && hold.prev >= 0.2 && hold.prev - depth > 0.12 && depth < hold.prev * 0.5) {
        hold.holding = true;
        hold.held = hold.prev;
        hold.lowSince = depth < 0.05 ? now : -1;
    }
    hold.prev = depth;
    if (!hold.holding) return depth;
    if (Math.abs(depth - hold.held) <= 0.02) {
        hold.holding = false;
        hold.lowSince = -1;
        return depth;
    }
    if (depth < 0.05) {
        if (hold.lowSince < 0) hold.lowSince = now;
        else if (now - hold.lowSince > 0.7) {
            hold.holding = false;
            return depth;
        }
    } else hold.lowSince = -1;
    return hold.held;
}

// Lower the pelvis and bend each knee towards the child's toes. Keep both
// ankle positions and orientations from the planted-foot pass of the walker.
export function crouch(player: Entity, depth: number, shift = new Vec3(), now = performance.now() / 1000, hold = true) {
    // The gust holds a squat through a beat reset. A reach at the mill asks for
    // its own depth on a fresh pose, and must not keep the previous one.
    if (hold) depth = steadyCrouch(player, depth, now);
    const hip=player.findByName('Hip');
    if (!hip || (depth<=0 && !shift.lengthSq())) return;
    const feet=['L_Foot','R_Foot'].map(key=>player.findByName(key));
    if (feet.some(foot=>!foot?.parent?.parent)) return;
    const fixed=feet.map(foot=>({foot:foot!,pos:foot!.getPosition().clone(),rot:foot!.getRotation().clone()}));
    const origin=hip.getPosition().clone();
    hip.setPosition(origin.x+shift.x,origin.y-Math.min(depth,.32),origin.z+shift.z);
    for (const {foot,pos,rot} of fixed) {
        const shin=foot.parent!, thigh=shin.parent!;
        const a=thigh.getPosition().distance(shin.getPosition());
        const b=shin.getPosition().distance(foot.getPosition());
        const base=thigh.getPosition().clone();
        const axis=pos.clone().sub(base);
        const length=axis.length();
        if (length<=Math.abs(a-b) || length>=a+b) continue;
        axis.normalize();
        const along=(a*a+length*length-b*b)/(2*length);
        const pole=player.forward.clone().mulScalar(-1);
        pole.sub(axis.clone().mulScalar(pole.dot(axis))).normalize();
        const knee=base.add(axis.mulScalar(along)).add(pole.mulScalar(Math.sqrt(Math.max(0,a*a-along*along))));
        pointBone(thigh,shin,knee);
        pointBone(shin,foot,pos);
        foot.setRotation(rot);
    }
}

// The live child's two arm segments reach about 29 cm. The reach drawings
// include the body's weight shift. Find the smallest lean with both soles
// planted before solving the elbow. Neither limb lengths nor clips change.
export function plantAndReach(player: Entity, hand:'L'|'R', goal:Vec3, depth:number, weight=1) {
    const waist=player.findByName('Waist'), shoulder=player.findByName(hand+'_Upperarm');
    const elbow=player.findByName(hand+'_Forearm'), palm=player.findByName(hand+'_PalmSocket');
    if (!waist || !shoulder || !elbow || !palm) return;
    const legs=['L_Foot','R_Foot'].map(name=>{
        const foot=player.findByName(name), shin=foot?.parent, thigh=shin?.parent;
        if (!foot || !shin || !thigh) return;
        const a=thigh.getPosition(), b=shin.getPosition(), c=foot.getPosition();
        return {span:a.distance(b)+b.distance(c)-.001, offset:a.clone().sub(c)};
    });
    const arm=shoulder.getPosition().distance(elbow.getPosition())+elbow.getPosition().distance(palm.getPosition())-.004;
    const original=shoulder.getPosition().clone();
    const pivot=waist.getPosition().clone(), trunk=original.clone().sub(pivot);
    const forward=goal.clone().sub(original);
    forward.y=0;
    forward.normalize();
    const axis=new Vec3().cross(Vec3.UP,forward);
    const shift=new Vec3(), rotation=new Quat(), to=new Vec3();
    let best=Infinity, angle=0, drop=0;
    const weightShift=new Vec3();
    for (let degrees=0;degrees<=46;degrees+=2) {
        rotation.setFromAxisAngle(axis,degrees);
        const posed=rotation.transformVector(trunk,to).add(pivot);
        const lower=original.y-posed.y;
        const dx=goal.x-posed.x, dz=goal.z-posed.z;
        const span=Math.max(.001,Math.hypot(dx,dz));
        let down=Math.max(0,depth-lower);
        for (let pass=0;pass<4;pass++) {
            const y=goal.y-posed.y+down;
            const along=Math.min(.195,Math.max(0,span-Math.sqrt(Math.max(0,arm*arm-y*y))));
            shift.set(dx*along/span,0,dz*along/span);
            for(const leg of legs) if(leg) {
                const o=leg.offset;
                const maxY=Math.sqrt(Math.max(0,leg.span**2-(o.x+shift.x)**2-(o.z+shift.z)**2));
                down=Math.max(down,o.y-maxY);
            }
        }
        if (down+lower>.32001 || down>.32) continue;
        const error=Math.max(0,Math.hypot(dx-shift.x,goal.y-posed.y+down,dz-shift.z)-arm);
        const score=error*100+shift.lengthSq()*7+down*.05+degrees**2*.00005;
        if (score<best) {
            angle=degrees; drop=down; weightShift.copy(shift); best=score;
        }
    }
    crouch(player,drop*weight,weightShift.mulScalar(weight),0,false);
    waist.setRotation(rotation.setFromAxisAngle(axis,angle*weight).mul(waist.getRotation()));
    const point=weight===1 ? goal : new Vec3().lerp(palm.getPosition(),goal,weight);
    const delta=reach(player,hand,point);
    if (delta!==undefined) return palm.getPosition().distance(goal);
}

export function directCast(host: MillHost, find: Find) {
    const mara = host.mara;
    const hands = mara.find(n=>n.name==='hand');
    const sleeves = mara.find(n=>n.name==='sleeve');
    mara.setPosition(-96.24,12.1,-49.56);
    mara.setEulerAngles(0,-52,0);
    let gesture = 0;
    const bones = new Set<GraphNode>();
    for (const name of ['Hip','Waist','L_Upperarm','R_Upperarm','L_Forearm','R_Forearm','L_Foot','R_Foot']) {
        const bone=host.player.findByName(name);
        if (!bone) continue;
        bones.add(bone);
        if (name.endsWith('Foot') && bone.parent?.parent) { bones.add(bone.parent); bones.add(bone.parent.parent); }
    }
    const poses=[...bones].map(bone=>({bone,pos:new Vec3(),rot:new Quat()}));
    let adjusted=false;
    host.clearPose=()=>{
        if (!adjusted) return;
        for (const {bone,pos,rot} of poses) {
            bone.setLocalPosition(pos);
            bone.setLocalRotation(rot);
        }
        adjusted=false;
    };
    return (s: MillState, dt: number, walking: boolean, work?:WorkPose, time=0) => {
        host.clearPose?.();
        const cue = s.lines[0] ?? '';
        const spread = cue==='6.06';
        const point = ['6.01','6.03','6.09','6.14','6.17','6.rope','6.90'].includes(cue);
        gesture += (Number(spread || point)-gesture)*(1-Math.exp(-dt*6));
        for (let i=0;i<hands.length;i++) {
            const t = i===0 || spread ? gesture : 0;
            const side = i===0 ? -1 : 1;
            const angle = (24+(spread?54:68)*t)*Math.PI/180;
            const x = side*(.244+(spread?.24:0)*t);
            const y = .89-.25*Math.cos(angle);
            const z = .04+.32*Math.sin(angle);
            hands[i].setLocalPosition(x,y,z);
            sleeves[i]?.setLocalPosition((side*.244+x)/2,(.916+y)/2,z/2);
            sleeves[i]?.setLocalEulerAngles(-angle*180/Math.PI,0,side*(8+(spread?50:0)*t));
        }
        const underway=work && work.progress>0 && work.progress<1;
        if ((walking && !underway) || !host.player.enabled) return;
        const carrier=underway && (work.action==='pullCarrier' || work.action==='parkCarrier');
        const loading=underway && (work.action==='load' || work.action==='unload');
        const swinging=s.phase==='swing' || (underway && work.action==='swing');
        // A rejected piece goes back into the east shoes. Reverse the pickup
        // so the palm stays on the wood until the full 8 cm stroke is over.
        const seating=loading && (work.action==='load' || s.phase==='return');
        const meeting=loading && (seating ? work.progress>=.39 : work.progress<=.61);
        const mark = carrier ? 'carrierGrip' : loading ? meeting?'cargoGrip':'sling' : swinging ? 'tip' :
            s.phase==='tie' ? 'tie' : s.phase==='basket' ? 'send' :
            s.phase==='hoist' ? 'lever' : s.phase==='raise'||s.phase==='lift' ? 'raise' :
            s.phase==='first' ? 'bolt1' : s.phase==='second' ? 'tip' :
            s.phase==='crank'||s.phase==='rotate' ? 'crank' : s.phase==='brake' ? 'knob' :
            ['scan','result','recount','release'].includes(s.phase) ? 'grip' : '';
        const goal = mark && (find(mark) ?? (loading ? find(meeting?'sling':'cargoGrip') : undefined));
        if (!goal) return;
        for (const {bone,pos,rot} of poses) {
            pos.copy(bone.getLocalPosition());
            rot.copy(bone.getLocalRotation());
        }
        adjusted=true;
        let depth=0, weight=1;
        if (carrier) {
            // Follow the actual handle, so pulling the loaded carrier and
            // parking the empty one use the same pose at each stop.
            const shift=clamp((goal.y-18.44)/.63);
            depth=.32*(1-shift);
            weight=ease(work.progress/.20)*ease((1-work.progress)/.20);
        } else if (loading) {
            const f=work.progress;
            depth=work.action==='load'?.20:.32;
            // The sling and timber grip coincide from .39 through .61.
            weight=seating ? ease(f/.39)*ease((1-f)/.28) : ease(f/.28)*ease((1-f)/.39);
        } else if (swinging) {
            const lift=clamp((goal.y-18.53)/.29);
            // Grip the upper face just inboard of a low hanging shoe.
            const first=find('bolt1');
            if (first) {
                const timber=goal.clone().sub(first).normalize();
                const inset=Math.max(0,.29-(goal.y-18));
                // Roll the grip onto the underside as the bar comes level,
                // passing across the near face of the shoe.
                const roll=Math.PI*ease(lift);
                goal.add(new Vec3(-timber.y,timber.x,0).mulScalar(.0385*Math.cos(roll)));
                goal.z+=.021+.005*Math.sin(roll);
                goal.sub(timber.mulScalar(inset));
            }
            depth=.32*(1-ease(lift));
            weight=s.phase==='swing'?ease(time/.34):1;
        }
        if (mark==='bolt1') goal.z+=.04;
        const gap=plantAndReach(host.player, carrier || ['grip','send','bolt1','tie'].includes(mark)?'L':'R', goal,depth,weight);
        return weight===1 && (!loading || meeting) ? gap : undefined;
    };
}
