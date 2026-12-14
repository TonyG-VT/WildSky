// Build the movable measuring kit and its supports. World metres, Y up.
// Clock, scoring, motion prompts and gestures are independent of the kit.
import { Entity, Mesh, Quat, TorusGeometry, Vec3 } from 'playcanvas';
import { brass, cream, group, iron, sea, wood, type Shapes } from './props.ts';
import { Gearling, loadContainer, type Rig } from '../../actors/gearlings/gearling.js';
import bounds from '../../actors/gearlings/shell-bounds.json';
import type { WorkPose } from '../../parts/mill-1/travel.ts';
import type { Shell } from '../shell.ts';
import { POST_CM, type MillState } from '../../parts/mill-1/lesson.ts';
import {
    ASH, brakeTime, CAGE, ease, mix, OAK, RED, RISE, slot, STOP, transferPose, travel, YARN, Z, type Point
} from '../../parts/mill-1/stage-geometry.ts';

export const point = (p: Point) => new Vec3(...p);
export type Mark = (id: string, pos: Vec3 | Point | Entity) => void;
export type Draw = {
    s: MillState; dt: number; t: number; elapsed: number; fraction: number;
    mark: Mark; player?: Entity; work?: WorkPose;
};

export function between(rod: Entity, a: Vec3, b: Vec3, width: number, depth = width) {
    const axis = new Vec3().sub2(b, a);
    const length = axis.length();
    rod.enabled = length > 1e-5;
    if (!rod.enabled) return;
    rod.setLocalPosition((a.x+b.x)/2, (a.y+b.y)/2, (a.z+b.z)/2);
    rod.setLocalScale(width, length, depth);
    rod.setLocalRotation(new Quat().setFromDirections(Vec3.UP, axis.normalize()));
}

export function pin(root: Entity, make: Shapes, name: string, x: number, y: number, z: number, size: number, colour = brass, length = .045) {
    const e = make(root, name, 'cylinder', colour, x, y, z, size, length, size);
    e.setLocalEulerAngles(90, 0, 0);
    return e;
}

export function stock(root: Entity, make: Shapes, cm: number, name: string, colour = ASH) {
    const e = group(root, name);
    const span = cm / 100;
    make(e, 'timber', 'box', colour, 0, span / 2, 0, .077, span, .0418);
    for (const dir of [-1, 1]) {
        const y = dir === -1 ? 0 : span;
        make(e, 'end shoe', 'box', iron, 0, y - dir * .022, 0, .078, .044, .044);
        pin(e, make, 'end socket', 0, y - dir * .017, .025, .028, brass, .009);
        pin(e, make, 'bore', 0, y - dir * .017, .031, .013, iron, .004);
    }
    return e;
}

export function ring(root: Entity, make: Shapes, x: number, y: number, z: number, radius: number, colour = cream, width = .012) {
    const e = group(root, 'ring', x, y, z);
    // One torus instead of a circle of separate fittings per socket.
    const rim = make(e, 'rim', 'cylinder', colour, 0, 0, 0, 1, 1, 1);
    const instance = rim.render!.meshInstances[0];
    instance.mesh = Mesh.fromGeometry(instance.mesh!.device, new TorusGeometry({
        ringRadius: radius, tubeRadius: width / 2, sides: 8, segments: 32,
    }));
    rim.setLocalEulerAngles(90, 0, 0);
    return e;
}

// Visual substitutes at the 03/04 marks. The movable parts stay separate from
// the visit record so swapping in the windmill release does not change a save.

function apron(world: Entity, make: Shapes) {
    const platform = group(world, 'apron');
    for (let i=0; i<20; i++) {
        make(platform,'oak plank','box',i%3===1?'#ad7542':'#af7849',-96.31,12.015,-50.165+i*.27,3.98,.17,.268);
    }
    for (const x of [-98.16,-96.6,-95]) for (const z of [-50.14,-47.6,-45.06]) {
        make(platform,'apron.pier','box',OAK,x,11.13,z,.18,1.8,.18);
        pin(platform,make,'rivet',x,12.101,z,.026,brass,.009).setLocalEulerAngles(0,0,0);
    }
    make(platform,'exit.step','box',wood,-95.2,11.995,-44.73,1.28,.12,.31);
    make(platform,'loading.platform','box',OAK,-96.95,12.225,-46.8,1.1,.25,2.75);
    make(platform,'plank','box','#c68c56',-96.95,12.33,-46.8,1.11,.04,2.75);
}

// The hoist routes the rope over the west edge of the lip. The crawler's hook
// bears on the south side, clear of the line after dropping its loose end.
const westLip = new Vec3(-95.661,14.501,-48.310);
const lowWheel = new Vec3(-94.955,14.501,-48.310);
const supportHeight = .30;

// Movable stand-in for the removable carrier in 03, drawing 051a7aa.
// The fixed rails stay on the floor. The shoes follow the same stroke as
// the handle, with the timber centred between the four small brass lips.
function carrier(box: Entity, make: Shapes) {
    const insert=group(box,'cargo.insert');
    const truck=group(insert,'cargo.shoes');
    for (const [i,z] of [-.23,.23].entries()) {
        make(insert,'cargo.track.'+i,'box',iron,0,.127,z,.736,.254,.053);
        for (const sign of [-1,1]) {
            make(insert,'cargo.stop.'+i+'.'+sign,'box',brass,.37*sign,.27,z,.018,.039,.06);
            make(truck,'cargo.lip.'+i+'.'+sign,'box',brass,.028*sign,.323,z,.010,.046,.060);
        }
        make(truck,'cargo.shoe.'+i,'box',sea,0,.277,z,.086,.046,.060);
    }
    make(truck,'cargo.tie','box',iron,0,.261,0,.026,.022,.401);
    const grip=group(insert,'cargo.handle');
    pin(grip,make,'handle.knob',0,0,0,.047,brass,.094);
    make(grip,'cargo.arm','box',sea,0,0,.132,.03,.032,.191);
    make(insert,'cargo.track.y','box',iron,.384,.755,.653,.028,.71,.026);
    const rollers=[[-.315,.064],[.315,.064],[.315,.694],[.384,.064]].map(([x,y],i)=>
        pin(insert,make,'cargo.roller.'+i,x,y,.652,.036,brass,.024));
    return {grip, update(enabled:boolean,shift:number) {
        insert.enabled=enabled;
        truck.setLocalPosition(-.315+shift,0,0);
        grip.setLocalPosition(.384,.44+shift,.43);
        rollers.forEach((roller,i)=>roller.setLocalEulerAngles(90,0,(i===1?1:-1)*shift*180/(.018*Math.PI)));
    }};
}

function cage(root: Entity, make: Shapes) {
    const x=CAGE, z=-49.12;
    for (const side of [-1,1]) {
        make(root,'guide','box',OAK,x,16.125,z+side*.91,.11,8.05,.11);
        make(root,'upper.jamb','box',iron,-93.92,18.54,z+side*.72,.22,1.08,.12);
    }
    make(root,'upper.threshold','box',wood,-94.05,17.945,z,.74,.11,1.32);
    const gate = group(root,'upper.gate');
    for (const y of [-.42,0,.42]) make(gate,'gate.rail','box',iron,0,y,0,.067,.075,1.32);
    make(root,'hoist.crosshead','box',OAK,x,20.115,z,.15,.10,2.04);
    make(root,'high.post','box',wood,-95.53,13.28,-48.21,.16,2.36,.16);
    make(root,'high.post.lip','box',brass,-95.53,14.46,-48.21,.24,.06,.24);
    pin(root,make,'tie.cleat',-95.67,12.94,-48.145,.084,iron,.17);
    make(root,'tie.strap','box',brass,-95.595,12.94,-48.21,.27,.07,.08);
    const knot=pin(root,make,'tie.knot',-95.67,12.94,-48.094,.075,YARN,.055);
    const box=group(root,'cargo.cage');
    make(box,'cargo.cage.floor','box',ASH,0,-.04,0,.88,.08,1.43);
    for (const dx of [-.42,.42]) for (const dz of [-.695,.695])
        make(box,'cargo.cage.post','box',iron,dx,.76,dz,.04,1.52,.04);
    for (const dz of [-.695,.695]) {
        make(box,'cargo.cage.end','box',wood,0,.85,dz,.84,.05,.04);
        make(box,'cargo.cage.top','box',wood,0,1.52,dz,.88,.05,.04);
        make(box,'cargo.cage.guide','box',brass,0,.85,dz*1.125,.055,.095,.14625);
    }
    make(box,'cargo.cage.yoke','box',OAK,0,1.52,0,.075,.055,1.43);
    pin(box,make,'cargo.cage.eye',-.035,1.565,0,.095,brass,.08);
    const insert = carrier(box,make);
    const load = group(box,'cargo.mount');
    const tread=group(root,'basket.tread',-95.99,12.19,-49.94);
    make(tread,'rollers','box',iron,0,0,0,1.1,.18,.58);
    const links=Array.from({length:20},(_,i)=>make(tread,'tread.link.'+i,'box',i%2?wood:brass,0,.09,0,.045,.02,.6));
    make(root,'travel.control.post','box',iron,-96.41,12.49,-48.94,.12,.78,.12);
    make(root,'travel.control.head','box',sea,-96.41,12.94,-48.94,.34,.19,.12);
    const lever=pin(root,make,'travel.control.lever',-96.498,12.98,-48.814,.05,brass,.138);
    const send=pin(root,make,'send.button',-96.322,12.92,-48.858,.087,RED,.044);
    const path=[point([-95.661,12.94,-48.094]),westLip,lowWheel,
        point([-94.955,20.177,-48.310]),point([-94.955,20.177,-49.12]),point([-94.955,13.90,-49.12])];
    const rope=path.slice(1).map((end,i)=>{
        const line=make(root,'hoist.rope.'+i,'cylinder',YARN,0,0,0,1,1,1);
        between(line,path[i],end,.022);
        if (i>0&&i<4) pin(root,make,'sheave.'+(i-1),end.x,end.y,end.z,i===1?.08:.10,iron,.07);
        return line;
    });
    let wind=0, unloaded=0, loaded=false;
    return {load, update({s,mark,fraction,dt,work}:Draw) {
        // After fitting, the tractor returns the empty basket to the apron.
        // A rejected piece already has a reverse trip in the saved lesson.
        if (loaded && !s.cargo) unloaded=1;
        loaded=s.cargo && s.phase!=='lower';
        unloaded=s.running || s.cargo ? 0 : Math.max(0,unloaded-dt/3.48);
        const {rise,gate:open}=unloaded>0
            ? travel({...s,phase:'hoist'},unloaded) : travel(s, fraction);
        wind=s.running ? wind+dt : 0;
        const height = s.running ? RISE * (.5-.5*Math.cos(wind*.9)) : rise;
        box.setLocalPosition(x,12.31+height,z);
        const {shift,raised}=transferPose(s,work);
        const stroke=height===RISE && open===1 ? .63*shift : 0;
        insert.update(s.cargo || unloaded>0,stroke);
        mark('carrierGrip',insert.grip);
        const halfLength=(s.rack[s.choice]??100)/200;
        load.setLocalPosition(-.315+stroke,supportHeight+.0385+raised,-halfLength);
        load.setLocalEulerAngles(90,0,-90);
        gate.setLocalPosition(-93.975,18.54+1.45*open,z);
        path[5].y=13.90+height;
        between(rope[4],path[4],path[5],.022);
        links.forEach((link,i)=>link.setLocalPosition((i*.055+height)%1.10-.55,.09,0));
        const dropped=s.phase==='rope'?ease((fraction-.82)/.18):Number(s.tied||s.phase==='tie');
        between(rope[0],path[1],new Vec3().lerp(path[1],path[0],dropped),.022);
        rope[1].enabled = s.tied || s.phase === 'tie' || (s.phase==='rope' && fraction>=.82);
        knot.enabled = s.tied;
        lever.setLocalEulerAngles(90,0,-28*Math.sin(Math.PI*rise/RISE));
        mark('tie',knot); mark('send',send.getPosition().clone().add(new Vec3(0,0,.022))); mark('lever',lever);
        mark('cargo',load.getWorldTransform().transformPoint(new Vec3(0,halfLength,0)));
        mark('sling',load.getWorldTransform().transformPoint(new Vec3(-.0385,halfLength,0)));
    }};
}

function fixtures(root: Entity, make: Shapes) {
    apron(root,make);
    const pair=group(root,'pair.table');
    make(pair,'slate','box','#38515a',-97.37,12.699,-49.538,1.46,.062,.49);
    for (const x of [-97.94,-96.81]) make(pair,'trestle','box',wood,x,12.4,-49.54,.148,.60,.41);
    make(pair,'pair.stop','box',brass,-97.967,12.77,-49.538,.054,.086,.4);
    const stone=make(pair,'pair.stone','sphere','#90969a',-96.923,12.808,-49.455,.159,.17,.139);
    const rack=group(root,'wood.rack.frame');
    make(rack,'back','box','#513328',-97.31,12.695,-49.814,1.48,1.1,.082);
    for (const x of [-98,-96.63]) make(rack,'post','box',wood,x,12.69,-49.777,.06,1.18,.089);
    make(rack,'wood.rack.stop','box',brass,-97.967,12.88,-49.695,.054,.82,.087);
    for (let i=0; i<6; i++) make(rack,'rack.ledge.'+(i+1),'box','#b37942',-97.33,12.5275+.107*i,-49.712,1.22,.018,.125);
    return {pair,rack,stone};
}

function upper(root: Entity, make: Shapes) {
    const fixture=group(root,'sail');
    const sail=group(fixture,'sail.canvas');
    const practice = group(fixture,'practice joint');
    for (const side of [-.14,1.32]) {
        make(practice,'practice support','box',OAK,side,-.30,-.20,.112,1.46,.10);
        make(practice,'practice foot','box',iron,side,-.99,-.20,.21,.08,.48);
    }
    make(practice,'practice crossbeam','box',wood,.59,.38,-.20,1.68,.136,.13);
    make(sail,'sail.canvas','box','#ecce97',.51,.37,-.57,1.74,1.54,.075).setLocalEulerAngles(0,0,22);
    make(sail,'sail.mast','box',wood,-.38,-.055,-.62,.14,1.95,.15);
    make(sail,'sail.rib.top','box',OAK,.5,.64,-.416,2.04,.14,.47);
    make(sail,'sail.spar','box',wood,.57,.05,-.52,1.95,.086,.08).setLocalEulerAngles(0,0,22);
    const hooks=[0,1].map((i)=>make(sail,'sail.hanger.'+(i+1),'box',iron,i,.283,-.118,.053,.64,.155));
    const frame=group(fixture,'climbing frame');
    const posts=[-.015,1.12].map(x=>make(frame,'frame.post','box',wood,x,.63,-.18,.09,1.31,.14));
    const net=group(fixture,'net');
    for (let i=0;i<=16;i++) make(net,'net.warp','box',YARN,i*.077,0,0,.011,.011,.27);
    for (let i=0;i<5;i++) make(net,'net.weft','box',YARN,.616,.004,-.116+i*.058,1.232,.011,.01);
    const seats=[0,1,2].map(i=>{
        const joint=group(fixture,'joint.'+i);
        const ends=[0,1].map(j=>{
            const end=group(joint,'bolt.'+(j+1));
            pin(end,make,'seat',0,0,-.055,.090,brass,.068);
            pin(end,make,'pin',0,0,0,.041,iron,.094);
            pin(end,make,'cap',0,0,.049,.027,cream,.009);
            return end;
        });
        const cheeks=[0,1].map(j=>make(joint,'climb.cheek','box',OAK,j,0,-.119,.16,.124,.105));
        const rung=stock(joint,make,90-5*i,'climb.fixed');
        rung.setLocalEulerAngles(0,0,-90);
        return {joint,ends,cheeks,rung};
    });
    return ({s}: Draw, [x,y,z]: number[])=>{
        const active = s.bar || s.phase === 'frame';
        const spare = s.job > 5;
        sail.enabled=!active&&!spare;
        practice.enabled=!active&&spare;
        practice.setPosition(x,y,z);
        frame.enabled=active;
        sail.setPosition(x,y,z);
        for (const [i, hook] of hooks.entries()) {
            const parent = spare ? practice : sail;
            if (hook.parent!==parent) hook.reparent(parent);
            hook.setLocalPosition(i*s.target/100,.283,-.118);
        }
        frame.setPosition(-93.25,18,-48.4);
        const outside=spare?s.target/100+.14:1.12;
        posts[1].setLocalPosition(outside,.63,-.18);
        net.setPosition(x-.04,18.043,z+.055);
        seats.forEach(({joint,ends,cheeks,rung},i)=>{
            joint.enabled = (active&&!spare)||i===0;
            if (!joint.enabled) return;
            const span=active && !spare ? .9-i*.05 : s.target/100;
            joint.setPosition(x,active&&!spare?18.38+.32*i:y,z);
            ends[1].setLocalPosition(span,0,0);
            cheeks[1].setLocalScale(outside-span+.13,.124,.105);
            cheeks[1].setLocalPosition((outside+span)/2,0,-.119);
            for (const cheek of cheeks) cheek.enabled=active;
            rung.enabled=active&&!spare&&i<s.bars;
        });
    };
}

export function mountKit(root: Entity, make: Shapes) {
    const lower=fixtures(root,make);
    const hoist=cage(root,make);
    const station=group(root,'upper.bay');
    const pose=upper(station,make);
    return {
        ...lower,hoist,station,pose,
        timber:(parent:Entity, cm:number, name:string)=>stock(parent,make,cm,name),
        destroy() {},
    };
}

// Cord, peg, stock, slots and fitted work.
function measuringString(world: Entity, make: Shapes) {
    const root = group(world, 'windmill_string');
    const hook = group(root, 'hook');
    ring(hook, make, 0, 0, 0, .034, '#f1bd42', .015);
    make(hook,'ferrule','box', brass,.042,0,0,.04,.023,.026);
    const peg = group(root,'peg');
    make(peg,'pinch','box',RED,0,.017,0,.026,.091,.036);
    pin(peg,make,'hinge',0,.023,.021,.015,brass,.012);
    const reel = group(root,'reel');
    pin(reel, make, 'drum',0,.039,0,.097,YARN,.069);
    for (const dz of [-.039,.039]) pin(reel,make,'rim',0,.039,dz,.116,OAK,.015);
    pin(reel,make,'axle',0,.039,.048,.041,brass,.018);
    pin(reel,make,'hole',0,.039,.060,.019,iron,.012);
    const line = Array.from({length:3},(_,i)=>make(root,'yarn.'+i,'cylinder',YARN,0,0,0,1,1,1));
    // The two pins are the foci of an ellipse. Any point on it makes the
    // paid-out length equal to the gap plus the excess, even off centre at
    // the post. The 42 mm ferrule and the loose end don't count twice.
    function pose(measured: number, excess: number, postAt: number | null, tail: number) {
        const length = Math.max(.06, measured);
        const offset = new Vec3(.042,0,0);
        const end = new Vec3(length,0,0);
        const c = (length-offset.x)/2;
        const a = c+excess/2;
        const centre = offset.x+c;
        const x = postAt ?? centre;
        const high = Math.sqrt(Math.max(0, (a*a-c*c)*(1-((x-centre)/a)**2)));
        const mid = new Vec3(x,postAt===null ? -high : high,0);
        peg.setLocalPosition(end);
        reel.setLocalPosition(length+tail,0,0);
        between(line[0],offset,mid,.014);
        between(line[1],mid,end,.014);
        between(line[2],end,reel.getLocalPosition(),.012);
        return high;
    }
    return {root,hook,peg,reel,pose};
}

export function stockStage(world: Entity, make: Shapes, kit: ReturnType<typeof mountKit>) {
    const short = kit.timber(kit.pair,90,'pair.short'), straight = kit.timber(kit.pair,100,'pair.straight');
    const datum = make(kit.rack,'chalk.line','box',cream,STOP,12.864,Z+.05,.012,.85,.009);
    const string = measuringString(world,make);
    const stub = group(kit.station,'broken stub');
    make(stub,'timber','box',wood,.058,0,.041,.154,.079,.054);
    for (let i=0;i<3;i++) make(stub,'splinter','cone',wood,.145,-.026+i*.026,.041,.024,.047+i*.016,.034)
        .setLocalEulerAngles(0,0,-90);
    pin(stub,make,'nut',0,0,.074,.047,iron,.018);
    const post=make(kit.station,'route.post','box',wood,0,0,0,.098,1.93,.103);
    const cap=pin(kit.station,make,'post.cap',0,0,0,.067,brass,.178);
    const cloth=group(kit.station,'cloth.axle');
    const flap=group(cloth,'cloth');
    make(flap,'hemp','box','#e6bb78',.05,-.29,0,.30,.58,.023);
    for(const x of [-.085,.185])make(flap,'hem','box','#ba7332',x,-.29,.014,.018,.58,.009);
    const tab=make(flap,'cloth.tab','box',sea,.05,-.58,.009,.083,.038,.041);
    const oldPeg=pin(kit.station,make,'old.peg',0,0,0,.054,RED,.036);
    const line=make(kit.station,'taut guide','box','#fff4b4',0,0,0,1,.016,.010);
    const glints=[0,1].map(()=>ring(kit.station,make,0,0,0,.075,'#ffe377',.014));
    // The sliding bed carries the plank by both ends during loading. It
    // withdraws completely before the cabin starts moving.
    const cradle=group(world,'cargo.sled');
    const forks=[-1,1].map(()=>make(cradle,'support','box',iron,0,0,0,.15,.027,.12));
    const beam=make(cradle,'underside','box',wood,0,0,0,.065,1,.05);
    const lowerTurn=new Quat().setFromEulerAngles(0,0,-90);
    const folded = group(world,'stowed measuring reel');
    pin(folded,make,'spool',0,0,0,.098,YARN,.065);
    for(const z of [-.037,.037])pin(folded,make,'rim',0,0,z,.119,OAK,.01);
    make(folded,'clip','box',RED,.042,0,.047,.022,.065,.015);
    const raise=group(kit.station,'raise.post',-93.11,18,-48.60);
    make(raise,'post','cylinder',iron,0,.423,0,.13,.846,.13);
    make(raise,'collar','cylinder',brass,0,.845,0,.16,.046,.16);
    const press=make(raise,'raise.button','cylinder',RED,0,.89,0,.117,.047,.117);
    const crank=group(kit.station,'windmill_crank',-92.86,18.86,-49.36);
    make(crank,'support','box',OAK,0,-.43,-.066,.14,.86,.13);
    pin(crank,make,'drum',0,0,0,.29,iron,.14);
    const wheel=group(crank,'crank');
    make(wheel,'arm','box',brass,.075,0,.08,.205,.043,.035);
    const handle=pin(wheel,make,'grip',.145,0,.148,.052,wood,.13);
    let inventory='', pieces: Entity[]=[];
    let installed: Entity | undefined, fitted = 0, slackBefore = 0, slackTime = 0;
    let clothUp = 0;
    function update(d: Draw) {
        const {s,mark,elapsed,dt,fraction}=d;
        const p=s.phase;
        const showPair=(['guess','stone','align'].includes(p)&&!/^6\.0[1-8]$/.test(s.lines[0]??'')) || (p==='crawler' && /^6\.(1[6-9]|2[0-2])$/.test(s.lines[0]??''));
        kit.pair.enabled=showPair;
        kit.rack.enabled=!showPair;
        kit.stone.enabled=s.stone;
        for(const [i,e] of [short,straight].entries()){
            e.setLocalPosition(STOP+s.starts[i]/100,12.7685,i===0?-49.455:-49.62);
            e.setLocalEulerAngles(0,0,-90+(i===0&&s.stone?11:0));
            mark('align'+i,e);
            mark('guess'+i,e.getWorldTransform().transformPoint(new Vec3(0,i===0?.45:.5,0)));
        }
        mark('stone',kit.stone);
        mark('stop',[STOP,showPair?12.7685:13.236,showPair?-49.538:Z]);
        mark('groove',[STOP,13.236,Z]);
        mark('take',[-96.72,13.236,Z]);
        datum.enabled=s.hint==='6.T10';
        const handsFree = !!d.player && s.taken && ['workers','ladder','climb','slide','hoist','basket'].includes(p);
        folded.enabled=handsFree;
        if(handsFree&&d.player){
            folded.setPosition(d.player.getWorldTransform().transformPoint(new Vec3(.166,.649,-.06)));
            folded.setRotation(d.player.getRotation());
        }
        const gap=slot(s);
        const [x,y,z]=gap, end=x+s.target/100;
        const near=point(gap),far=point([end,y,z]);
        mark('bolt1',near); mark('bolt2',far);
        mark('frame',[-92.84,18.70,-48.40]);
        kit.station.enabled=!brakeTime(s);
        if (kit.station.enabled) kit.pose(d,gap);
        raise.enabled=!s.bar;
        press.setLocalPosition(0,.89-(p==='lift'?.012*Math.sin(Math.PI*fraction):0),0);
        mark('raise',press);
        wheel.setLocalEulerAngles(0,0,p==='rotate'?-360*ease(fraction):0);
        mark('crank',handle);
        stub.enabled=s.stub;
        stub.setLocalPosition(x,y,z);
        mark('stub',[x+.08,y,z+.066]);
        cap.enabled=post.enabled=s.kind==='post' && s.bend &&
            ['stub','hook','stretch','pinch','down'].includes(p);
        cloth.enabled=s.kind==='cloth';
        cloth.setLocalPosition(end,y+.45,z+.071);
        clothUp=s.cloth?0:Math.min(1,clothUp+dt*2.4);
        flap.setLocalEulerAngles(-146*ease(clothUp),0,0);
        mark('cloth',tab);
        oldPeg.enabled=s.oldPeg;
        oldPeg.setLocalPosition(x+Math.min(.38,s.target/200),y,z+.064);
        mark('oldPeg',oldPeg);
        line.enabled=s.hint==='6.T30'||s.hint==='6.T36';
        line.setLocalPosition((x+end)/2,y,z+.078);
        line.setLocalScale(end-x,.016,.010);
        glints.forEach((glint,i)=>{
            glint.enabled=s.hint==='6.T03'||Boolean(i&&(s.hint==='6.T19'||s.hint==='6.T27'));
            glint.setLocalPosition(i?end:x,y,z+.068);
        });
        if(inventory!==s.rack.join('/')){
            inventory=s.rack.join('/');
            for(const piece of pieces)piece.destroy();
            pieces=s.rack.map((cm,i)=>kit.timber(world,cm,'rack.bar.'+(i+1)));
        }
        const resting=(p==='crank'||p==='rotate')&&!s.bar;
        if(!resting||fitted!==s.target){
            installed?.destroy();
            installed=undefined;
        }
        if(resting&&!installed){
            installed=kit.timber(kit.station,s.target,'fitted');
            fitted=s.target;
            installed.setLocalPosition(x,y,z);
            installed.setLocalEulerAngles(0,0,-90);
        }
        cradle.enabled=false;
        for(const [i,e] of pieces.entries()){
            const len=s.rack[i]/100, selected=s.choice===i;
            const atJoint=selected&&(s.cargo||s.lucky)&&['raise','lift','first','swing','second','insert',
                'inspect','unfasten','return','stub','hook','stretch','pinch'].includes(p);
            const riding=selected&&s.cargo&&!atJoint;
            const parent=riding?kit.hoist.load:world;
            if(e.parent!==parent)e.reparent(parent);
            e.enabled=!showPair;
            const baseY=12.575+i*.107;
            const xx=STOP+(selected?s.offset/100:0);
            mark('rack'+i,[xx+len/2,baseY,Z]);
            if(!selected||(!atJoint&&!riding)){
                e.setLocalPosition(xx,baseY,Z+(selected?.032:0));
                e.setLocalEulerAngles(0,0,-90);
            }else if(riding){
                e.setLocalPosition(0,0,0);
                e.setLocalEulerAngles(0,0,0);
            }else{
                const held=p==='raise'||p==='lift';
                const up=held?(p==='lift'?ease(fraction):0):1;
                const progress=ease(elapsed/.66);
                const drop=s.bar&&s.miss==='short'?.5*9.81*elapsed**2:0;
                const suspended=-Math.min(55,Math.asin(Math.min(1,.945/len))*180/Math.PI);
                let angle=s.bar?0:held?mix(-5,suspended,up):['first','swing'].includes(p)?suspended:p==='second'?suspended*(1-progress):0;
                if(s.miss==='long')angle=(s.bar?-8:5)*progress;
                if(s.miss==='short'&&!s.bar&&elapsed>.68)angle=suspended*ease((elapsed-.68)/.75);
                if(s.miss&&p!=='inspect')angle=s.miss==='short'?(s.bar?0:suspended):(s.bar?-8:5);
                const lower=s.bar&&s.miss==='short'&&p!=='inspect'?y-18.09:drop;
                const hover = p==='insert' ? .116 : s.bar && s.miss ? .07 : 0;
                e.setLocalPosition(x,Math.max(18.09,y-lower-.4173*(1-up)),z+hover);
                e.setLocalEulerAngles(0,0,angle-90);
                if (s.lucky&&!s.cargo&&s.bar&&s.job<=5) e.enabled=false;
            }
            if(selected){
                const loading = p==='basket';
                const taking = (p==='raise'||p==='insert') && !s.slip;
                const returning = p==='return';
                const {away} = transferPose(s,d.work);
                if (loading || taking || returning) {
                    const carried = ease((away-.25)/.75);
                    const mid = new Vec3(0,len/2,0);
                    const destination = loading ? new Vec3(xx+len/2,baseY,Z+.032)
                        : e.getWorldTransform().transformPoint(mid);
                    // Roll straight through each gate. Do not pivot the long
                    // timber until both shoes are clear of the end rails.
                    const mount=kit.hoist.load;
                    const centre=mount.getWorldTransform().transformPoint(mid);
                    centre.x+=(loading?-.47:1.09)*ease(away/.25);
                    centre.lerp(centre.clone(),destination,carried);
                    centre.y+=.31*Math.sin(Math.PI*carried);
                    const turn = new Quat().slerp(mount.getRotation(),loading?lowerTurn:e.getRotation(),carried);
                    e.setRotation(turn);
                    e.setPosition(centre.clone().sub(turn.transformVector(mid)));
                    cradle.enabled=carried>0;
                    cradle.setPosition(centre);
                    cradle.setRotation(turn);
                    for (const [k,fork] of forks.entries())fork.setLocalPosition(.053,(k?1:-1)*len*.36,0);
                    beam.setLocalPosition(.078,0,0);
                    beam.setLocalScale(.042,len*.86,.078);
                }
                mark('wood',e);
                mark('tip',e.getWorldTransform().transformPoint(new Vec3(0,len,0)));
                // -X is the top face in the sling. Keep the palm over the
                // same point on the timber through both handoffs.
                mark('cargoGrip',e.getWorldTransform().transformPoint(new Vec3(-.0385,len/2,0)));
            }
        }
        const board=['block','groove','lay','send','rack'].includes(p);
        const slotView=['stub','hook','stretch','pinch','down'].includes(p);
        string.root.enabled=!showPair&&(slotView||p==='take'||(board&&s.peg>0));
        if (string.root.enabled) {
            const actual=slotView&&s.hook>=0;
            const onRack=p==='take'||board;
            const ox=onRack?(p==='take'?-96.98:STOP+(s.stringOffset<0?.14:s.stringOffset/100)):x+(actual?s.hook/100:-.14);
            const oy=onRack?13.236:y+(s.lucky?.077:0)+(actual?0:-.17);
            const oz=onRack?Z+.036:z+.058;
            string.root.setLocalPosition(ox,oy,oz);
            const pinned=(p==='down'||(p==='pinch'&&s.peg>0))&&!s.oldPeg;
            const excess=(s.bend && s.peg+s.hook>POST_CM+10?10:0)+s.sag;
            const length=board ? s.peg/100 : !actual ? .1 : pinned ? Math.max(.04,(s.peg-excess)/100) : Math.max(.05,(s.reach-s.hook)/100);
            const remaining=!board && pinned ? Math.max(0,(s.reach-s.hook)/100-length) : 0;
            if (slackBefore>s.sag) slackTime=.72;
            slackBefore=s.sag;
            slackTime=Math.max(0,slackTime-dt);
            const extra=s.surplus/100;
            const slide=ease(1-slackTime/.72);
            const postAt=x+POST_CM/100-ox;
            const bend=cap.enabled && actual && length>postAt ? postAt : null;
            const slack=actual ? s.sag/100+extra*(1-slide)+(bend===null?0:.1) : 0;
            // The rack starts with a loop resting over the edge, then the
            // child lays out the complete marked length. No second sag is
            // added for a bend already included in the saved mark.
            const spare=board ? Math.min(.057,length*.35)*(s.laid?1-ease(elapsed/.44):1) : 0;
            const height=string.pose(length-spare,slack+spare,bend,.16+(actual?slide*extra+remaining:0));
            if(cap.enabled) {
                const top=bend===null?y+.18:oy+height-.034;
                post.setLocalScale(.098,top-18,.103);
                post.setLocalPosition(x+.42,(top+18)/2,z-.045);
                cap.setLocalPosition(x+.42,top,z+.004);
                mark('post',cap);
            }
            string.peg.enabled=board||pinned||p==='pinch'||p==='take';
            mark('hook',string.hook); mark('peg',string.peg); mark('reel',string.reel);
            mark('take',string.reel);
        }
    }
    return update;
}

// Separate trips for the folded helpers.
const art = import.meta.glob<string>(
    ['../../../library/aw-gearling-{grabber,tractor}/*.glb', '../../../library/aw-gearling-{grabber,tractor}/rig-map.json'],
    { query: '?url', import: 'default', eager: true },
);

async function machine(shell: Shell, root: Entity, slug: 'grabber' | 'tractor') {
    const dir = '../../../library/aw-gearling-' + slug + '/';
    const name = slug + (shell.params.tier === 'low' ? '.lite.glb' : '.glb');
    const [model, response] = await Promise.all([
        loadContainer(shell.stage.app, art[dir + name], name), fetch(art[dir + 'rig-map.json']),
    ]);
    if (!response.ok) throw new Error('Cannot load ' + slug);
    const rig: Rig = await response.json();
    if (rig.slug !== slug) throw new Error('Expected ' + slug);
    return new Gearling(shell.stage.app, model, rig, {
        parent: root, seed: Number(rig.id.split('.').at(-1)), name: 'Mill ' + slug, cullBoxes: bounds[slug],
    }) as Gearling & {hold(clip: string, time: number): Gearling};
}

// The mill gets the actual working-pose grabber and the tread tractor.
// The crawler and double-X lifting platform use the 03 blocking dimensions.
export async function workers(shell: Shell, root: Entity, make: Shapes) {
    const [grabber, tractor] = await Promise.all([machine(shell, root, 'grabber'), machine(shell, root, 'tractor')]);
    const crawler = group(root, 'crawler.high');
    make(crawler, 'crawler.chassis', 'box', sea, 0,.136,0,.29,.15,.41);
    make(crawler, 'crawler.cap', 'box', '#41a5aa', 0,.235,0,.24,.077,.21);
    make(crawler, 'crawler.winch', 'cylinder', brass, 0,.252,-.16,.075,.201,.075).setLocalEulerAngles(0,0,90);
    // Pivot independently of the tilting chassis to keep the hook upright
    // while it climbs. At full reach the hook rests on the lip's south edge.
    const attachment=group(root,'crawler.attachment');
    make(attachment, 'crawler.shank', 'box', brass, 0,.133,-.023,.046,.25,.032);
    const hook=make(attachment, 'crawler.hook', 'box', brass, 0,.229,-.098,.046,.038,.148);
    const tyres: Entity[] = [];
    for (const x of [-.154,.154]) for (const z of [-.16,0,.16]) {
        const tyre = group(crawler, 'crawler.axle', x, .08, z);
        tyres.push(tyre);
        make(tyre, 'tyre','cylinder',iron,0,0,0,.16,.075,.16).setLocalEulerAngles(0,0,90);
        make(tyre, 'hub','cylinder',brass,0,0,0,.084,.078,.084).setLocalEulerAngles(0,0,90);
        make(tyre, 'spoke','box',iron,0,0,0,.081,.057,.011);
    }
    const rope = make(root, 'crawler.line', 'cylinder', YARN, 0,0,0,.022,1,.022);
    const lift = group(root, 'lift.shorter');
    make(lift,'lift.base','box',iron,0,.063,0,.364,.074,.51);
    const deck = group(lift,'lift.deck',.06,.56,0);
    make(deck,'lift.centre','box','#b07936',0,0,0,.366,.056,.50);
    const slides = [-1,1].map(side=>{
        const wing=group(deck,'lift.hinge',side*.183,0,0);
        make(wing,'lift.wing','box','#ba8140',side*.1185,0,0,.237,.056,.50);
        const legs=group(lift,'lift.outrigger');
        make(legs,'slide','box',iron,-side*.114,.063,0,.214,.055,.458);
        for(const z of [-.278,.278]) {
            make(legs,'lift.foot','box',iron,0,.043,z,.096,.086,.108);
            make(legs,'lift.brace','box',brass,-side*.056,.078,z*.83,.14,.047,.14);
        }
        return {side,wing,legs};
    });
    const ramp=make(root,'cargo.step','box',iron,-95.54,12.183,-49.12,.49,.04,.76);
    ramp.setLocalEulerAngles(0,0,25.5);
    const scissor: Entity[] = [];
    for (const side of [-1,1]) {
        for (const level of [0,1]) for (const dir of [-1,1]) {
            scissor.push(make(lift, 'lift.strut', 'box', dir===1 ? sea : brass,0,0,0,.04,1,.03));
        }
    }
    const parkedLift = point([-90.59,18,-49.81]);
    const parkedGrabber = point([-91.56,18,-49.81]);
    let drive = '', released = 0;
    function update({s, mark, dt, t, fraction, elapsed}: Draw) {
        const {rise, worker, moving} = travel(s, fraction);
        const winding = moving || s.running;
        const clip = winding ? 'drive' : 'idle';
        if (clip !== drive) {
            tractor.play(clip, { at:t, speed:winding ? 2.8 : 1, fade:.16 });
            drive = clip;
        }
        released = s.running ? released + dt : 0;
        const off = ease(released / 1.4);
        const driveAway = ease((released-1.4) / 3);
        tractor.entity.setPosition(-95.907 + .46*off + .25*driveAway, 12.29 - .19*off, -49.94 + .57*off + 4.29*driveAway);
        tractor.entity.setLocalEulerAngles(0,90*(1-off),0);
        tractor.update(t);

        tiedTime = s.tied ? tiedTime + dt : 0;
        const progress = s.phase==='rope' ? fraction : s.phase==='tie' ? 1 : s.tied ? 1-tiedTime/1.7 : 0;
        const up=ease(progress/.65), latched=ease((progress-.65)/.05);
        crawler.setLocalPosition(-95.53,12.10+2.18*up,-47.82-.23*latched);
        attachment.setLocalPosition(crawler.getLocalPosition());
        crawler.setLocalEulerAngles(-62*ease(up*6),180,0);
        for (const tyre of tyres) tyre.setLocalEulerAngles(up*1560,0,0);
        mark('crawler',crawler.getWorldTransform().transformPoint(new Vec3(0,.16,0)));
        if (s.phase === 'rope' && fraction<.82) {
            const end=new Vec3().lerp(hook.getPosition(),westLip,ease((fraction-.70)/.12));
            between(rope,lowWheel,end,.022);
        } else rope.enabled = false;

        const fit = !brakeTime(s) && !s.bar && ['raise','lift','first','swing','second','inspect','unfasten','return'].includes(s.phase);
        const height = .18 + .4173*(s.phase === 'lift' ? ease(fraction) : Number(fit && s.phase !== 'raise'));
        const travelToJoint = fit ? (s.phase === 'raise' ? ease(elapsed/.65) : 1) : 0;
        // Fold, cross-load, rise with the cabin, unload before the gate closes,
        // then come clear of the travel envelope. One worker rides per trip.
        ramp.enabled=worker;
        function ride(index: number, parked: Vec3, mounted: Vec3, entity: Entity) {
            const riding = worker && s.workers === index;
            const start = point([-95.72,12.1,-47.21 + index*.63]);
            const basket = point([CAGE,12.31+rise,-49.12]);
            const folded = riding ? ease(fraction/.029) * (1-ease((fraction-.64)/.07)) : 0;
            const position = s.workers > index ? new Vec3().lerp(parked,mounted,travelToJoint) : start;
            if (riding) {
                // Enter through the open west face, clear of the high post and
                // both cage end rails. Leave east only after the gate opens.
                const west=point([-95.96,12.10,-49.12]);
                const landing=point([-93.47,18,-49.12]);
                if(fraction<.063)position.lerp(start.clone(),west,ease((fraction-.022)/.041));
                else if(fraction<.10) {
                    position.lerp(west,basket,ease((fraction-.063)/.037));
                    position.y=12.10+.21*ease((position.x+95.76)/.44);
                } else if(fraction<.40)position.copy(basket);
                else if(fraction<.49)position.lerp(basket,landing,ease((fraction-.40)/.09));
                else position.lerp(landing,parked,ease((fraction-.49)/.15));
            }
            entity.setPosition(position);
            return folded;
        }
        const fold = ride(0, parkedLift, point([-91.94857218,18,-48.6]), lift);
        for(const {wing,legs,side} of slides) {
            wing.setLocalEulerAngles(0,0,side*90*fold);
            legs.setLocalPosition(side*(.46-.285*fold),0,0);
        }
        deck.setLocalPosition(.06,height-.028,0);
        let i = 0;
        const step = (height-.148)/2;
        for (const side of [-1,1]) for (const level of [0,1]) for (const dir of [-1,1]) {
            const y = .092+level*step, z = side*(.195+dir*.017);
            const half = Math.sqrt(.64**2 - step**2)/2*(1-.48*fold);
            between(scissor[i++],new Vec3(-dir*half,y,z),new Vec3(dir*half,y+step,z),.037,.029);
        }
        const grabFold = ride(1, parkedGrabber, point([-91.869965,18+height,-48.6]), grabber.entity);
        grabber.entity.setLocalEulerAngles(0,90,0);
        if (grabFold > 0) grabber.setFold(grabFold);
        else if (fit) grabber.hold('grip',s.slip ? .14 : 1.18);
        else grabber.hold('idle', t % grabber.rig.clips.idle.length);
        grabber.update(t);
    }
    let tiedTime = 0;
    return {update, destroy() { grabber.destroy(); tractor.destroy(); }};
}
