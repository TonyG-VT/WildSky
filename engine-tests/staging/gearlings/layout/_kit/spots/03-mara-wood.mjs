// Layout only. +X east, +Y up, +Z south. All distances in metres.
// Freeze action at the stops named in CHECK-FINAL 288–292. No height selector.
import { MAX_CROUCH_DROP } from '../contacts.mjs';

const LOW = 12.10, HIGH = 18;
const OAK = '#70412c', PINE = '#a96c3e', ASH = '#edb97c', ROPE = '#f8e4ac';
const IRON = '#364450', GOLD = '#cf9134', CANVAS = '#ecdfb9', PAINT = '#267576';
const rad = degrees => degrees * Math.PI / 180;
const box = (id, pos, size, colour = OAK, rot = [0,0,0]) => ({ id, kind:'box', pos, size, colour, rot });
const pin = (id, pos, d, length, colour = GOLD) =>
    ({...box(id, pos, [d,length,d], colour, [90,0,0]), kind:'cylinder', metalness:.35});
const see = (id, screenSize) => ({ id, reach:false, screenSize });
function reach(id, pos, yaw, side = 'R', drop = 0, face = 'south', reachKind = 'grip', screenSize) {
    return { id, stand:{pos, yaw, side, drop:Math.min(drop,MAX_CROUCH_DROP)}, face, reachKind, screenSize };
}
function shot(id, title, beat, caption, camera, props, targets, active, boy, gearlings = []) {
    return {id, title, beat, caption, camera, props, targets, active, boy, gearlings};
}
const view = (eye, aim, vfov) => ({ eye, aim, vfov });


// The hill slopes west. Give the rack and all low stands one level timber apron.
// Stop the foundation at x=-94.32 so it cannot run through existing scaffold feet.
const apron = [
    box('apron', [-96.31,LOW-.085,-47.60], [3.98,.17,5.40], PINE),
    ...[-98.16,-96.6,-95.0].flatMap((x,i) => [-50.14,-47.6,-45.06].map((z,j) =>
        box('apron.pier.'+i+'.'+j, [x,LOW-.97,z],[.18,1.6,.18]))),
    box('loading.platform', [-96.95,LOW+.25,-46.8], [1.10,.50,2.75], OAK),
];
const cx=-94.88, cz=-49.12, beam=20.15;
const lipX=-95.53, lipY=LOW+2.36, lipZ=cz+.91;
const frame = [
    ...[-.91,.91].map((dz,i) => box('guide.'+i,[cx,(LOW+beam)/2,cz+dz],[.11,beam-LOW,.11])),
    box('hoist.crosshead',[cx,beam-.035,cz],[.15,.10,2.04]),
    box('high.post',[lipX,LOW+1.18,lipZ],[.16,2.36,.16]),
    box('high.post.lip',[lipX,lipY,lipZ],[.24,.06,.24],GOLD),
    // The rope bears on a rounded lip. Return down the other side to the child's cleat.
    pin('tie.cleat',[lipX-.14,LOW+.84,lipZ+.065],.084,.17,IRON),
    box('tie.strap',[lipX-.065,LOW+.84,lipZ],[.27,.07,.08], GOLD),
    pin('tie.knot',[lipX-.14,LOW+.84,lipZ+.116],.075,.055,ROPE),
];
function line(id, from, to) {
    const pos = from.map((v,i)=>(v+to[i])/2);
    const [dx,dy,dz] = to.map((v,i)=>v-from[i]);
    if (dx) return box(id,pos,[Math.abs(dx)+.022,.022,.022],ROPE);
    if (!dy) return box(id,pos,[.022,.022,Math.abs(dz)+.022],ROPE);
    return box(id,pos,[.022,Math.hypot(dy,dz)+.022,.022],ROPE,[dz ? Math.atan2(dz,dy)*180/Math.PI : 0,0,0]);
}
// Removable wood insert. A closed belt at the south end turns 630 mm of
// vertical hand travel into exactly 630 mm of horizontal saddle travel.
// Its two clamps stay on straight runs even at the mechanical stops.
const stroke=.630, gripBottom=.44, gripZ=.43;
function carrier(floor, travel, loaded=true, lift=0) {
    if (!(travel>=0 && travel<=stroke)) throw Error('Outside carrier stops');
    const x=cx-stroke/2+travel, h=floor+gripBottom+travel, bz=cz+.65;
    const props=[];
    for (const [i,dz] of [-.23,.23].entries()) {
        const z=cz+dz;
        props.push(
            box('cargo.cradle.'+i,[cx,floor+.135,z],[.75,.27,.06],PAINT),
            box('cargo.shoe.'+i,[x,floor+.285,z],[.07,.03,.06],IRON));
        for (const sign of [-1,1]) {
            props.push(
                box('cargo.stop.'+i+'.'+sign,[cx+sign*.36,floor+.285,z],[.02,.03,.06],GOLD),
                box('cargo.lip.'+i+'.'+sign,[x+sign*.029,floor+.324,z],[.012,.048,.06],GOLD));
        }
    }
    // Tie both shoes below the wood. Continue to the belt on the far side
    // of even a 1.25 m bar. Keep the entire centre free above the tie.
    props.push(
        box('cargo.tie',[x,floor+.284,cz],[.034,.022,.40],IRON),
        box('cargo.tongue',[x,floor+.284,cz+.45],[.018,.022,.38],IRON),
        box('cargo.clamp',[x,floor+.264,cz+.646],[.018,.062,.020],GOLD));
    // Pitch radius .018. The lower west wheel and upper turn take half
    // turns. The two east corners each take a quarter turn. Belt runs are
    // tangent to the wheels. The layout uses solid rollers for the wraps.
    const rollers=[[-.35,.227],[.344,.263],[.38,1.145],[.38,.227]];
    props.push(
        box('cargo.back',[cx+.015,floor+.211,cz+.669],[.79,.422,.012],PAINT),
        box('cargo.track',[cx+.37,floor+.805,cz+.669],[.08,.766,.012],PAINT));
    for (const [i,[dx,dy]] of rollers.entries()) {
        props.push(pin('cargo.roller.'+i,[cx+dx,floor+dy,bz],.036,.026,GOLD));
    }
    for (const [i,[dx,dy,w,height]] of [
        [-.003,.245,.694,.006], [.362,.704,.006,.882],
        [.398,.686,.006,.918], [.015,.209,.73,.006],
    ].entries()) {
        props.push(box('cargo.belt.'+i,[cx+dx,floor+dy,bz],[w,height,.009],ROPE));
    }
    props.push(
        box('cargo.slider',[cx+.362,h,bz],[.032,.065,.026],IRON),
        pin('cargo.arm',[cx+.362,h,cz+.5785],.024,.117,IRON),
        pin('cargo.handle',[cx+.362,h,cz+gripZ],.044,.18,GOLD));
    if (loaded) props.push(box('cargo.wood',[x,floor+.30+.0385+lift,cz],[.0418,.077,1],ASH));
    return props;
}
function hoist(floor) {
    const eye = floor+1.59;
    // Run against the west edge, across the north part of the lip. The
    // crawler hooks the south side. The lower end stays inside the same knot.
    const west=lipX-.12-.011, north=lipZ-.10;
    const route = [
        [west,LOW+.84,lipZ+.116], [west,lipY+.041,north],
        [cx-.075,lipY+.041,north], [cx-.075,beam+.027,north],
        [cx-.075,beam+.027,cz], [cx-.075,eye,cz],
    ];
    return [
        ...frame,
        ...route.slice(1).map((p,i)=>line('hoist.rope.'+i,route[i],p)),
        // The lower wheel must clear the moving south guide shoe.
        ...route.slice(2,5).map((p,i)=>pin('sheave.'+i,p,i===0 ? .08 : .10,.07,IRON)),
        // 80 cm clear width, 135 cm clear length between inner faces, open from west and east.
        box('cargo.cage.floor',[cx,floor-.04,cz],[.88,.08,1.43],PINE),
        ...[-.42,.42].flatMap((dx,i)=>[-.695,.695].map((dz,j)=>
            box('cargo.cage.post.'+i+'.'+j,[cx+dx,floor+.76,cz+dz],[.04,1.52,.04],IRON))),
        ...[-.695,.695].flatMap((dz,i)=>[
            box('cargo.cage.end.'+i,[cx,floor+.85,cz+dz],[.84,.05,.04],IRON),
            box('cargo.cage.top.'+i,[cx,floor+1.52,cz+dz],[.88,.05,.04],IRON),
            box('cargo.cage.guide.'+i,[cx,floor+.85,cz+dz*1.125],[.055,.095,.14625],GOLD),
        ]),
        box('cargo.cage.yoke',[cx,floor+1.52,cz],[.075,.055,1.43],IRON),
        pin('cargo.cage.eye',[cx-.035,eye-.025,cz],.095,.08,GOLD),
    ];
}
const treadX=-95.99, treadZ=-49.94, controlX=-96.41, controlZ=-48.94;
const send = [
    box('basket.tread',[treadX,LOW+.09,treadZ],[1.10,.18,.58],IRON),
    box('basket.tread.rail',[treadX,LOW+.18,treadZ],[1.12,.02,.60],GOLD),
    box('travel.control.post',[controlX,LOW+.39,controlZ],[.12,.78,.12]),
    box('travel.control.head',[controlX,LOW+.84,controlZ],[.34,.19,.12],IRON),
    pin('travel.control.lever',[controlX-.088,LOW+.88,controlZ+.126],.050,.138,GOLD),
    pin('send.button',[controlX+.088,LOW+.82,controlZ+.082],.087,.044,'#db6539'),
];
const tractor = {id:'tractor.tread',slug:'tractor',pos:[treadX+.083,LOW+.19,treadZ],yaw:90,size:[.41,.31,.666]};
const crawler = {id:'crawler.high',slug:'crawler',pos:[lipX,lipY-.18,lipZ+.16],yaw:180,pitch:-62,size:[.391,.304,.511]};
const hook = [
    box('crawler.shank',[lipX,lipY-.047,lipZ+.137],[.046,.25,.032],GOLD),
    box('crawler.hook',[lipX,lipY+.049,lipZ+.062],[.046,.038,.148],GOLD),
];
const rackX=-97.94, rackZ=-49.70;
const lessons = [
    ['example', 100, [90,115,95,110,100,105]],
    ['climb-low', 90, [100,85,105,90,110,95]],
    ['climb-middle', 85, [75,90,65,85,80,70]],
    ['climb-high', 80, [95,80,90,75,85,70]],
    ['post', 95, [105,90,100,115,95,110]],
    ['cloth', 105, [85,110,90,100,105,95]],
];
function rack([,span,stock]) {
    // Horizontal courses on the south face, each start flush with the east face of the stop.
    return [
        box('wood.rack.frame',[rackX+.59,LOW+.61,rackZ-.09],[1.43,1.22,.09],OAK),
        box('wood.rack.stop',[rackX-.027,LOW+.78,rackZ],[.054,.84,.072],GOLD),
        box('boy.string',[rackX+span/200,LOW+1.136,rackZ],[span/100,.016,.016],ROPE),
        box('boy.string.mark',[rackX+span/100,LOW+1.136,rackZ],[.028,.064,.035],PAINT),
        ...stock.flatMap((length,i)=>[
            box('rack.bar.'+(i+1),[rackX+length/200,LOW+.475+i*.107,rackZ],[length/100,.077,.0418],ASH),
            box('rack.ledge.'+(i+1),[rackX+.59,LOW+.4275+i*.107,rackZ-.012],[1.18,.018,.07],PINE),
        ]),
    ];
}
const rackView = view([-97.17,13.10,-47.42],[-97.18,12.65,rackZ],45);
function comparison(lesson, index) {
    const pieces = rack(lesson);
    const picks = pieces.filter(p=>p.id.startsWith('rack.bar.') || ['wood.rack.stop','boy.string.mark'].includes(p.id));
    return shot(''+(10+index)+'-rack-'+lesson[0], 'Compare at the common stop',
        'Work the marked string from the stop. Each of the six bars has its own grip. Save only on Send.',
        'Which piece matches your string?', rackView, [...apron,...pieces],
        picks.map(({id,pos:[x,y]})=>reach(id,[x-.0935,LOW,rackZ+.339],180,'R',
            Math.max(0,LOW+.8524-y-.07),'south','grip',id.startsWith('rack.bar.') ? [.46,.061,.031] : undefined)),
        null,{pos:[-96.39,LOW,rackZ+.32],yaw:-115});
}
function comparePair(raised) {
    const d=raised ? .212 : 0, angle=raised ? 11 : 0, z=rackZ+.245, y=LOW+.6685;
    const props = [
        ...apron, box('pair.table',[rackX+.57,LOW+.315,z-.083],[1.43,.63,.34]),
        box('pair.stop',[rackX-.027,y,z-.083],[.054,.077,.34],GOLD),
        box('pair.straight',[rackX+.5,y,z-.165],[1,.077,.0418],ASH),
        box('pair.short',[rackX+d+.45*Math.cos(rad(angle)),y+.45*Math.sin(rad(angle)),z],[.9,.077,.0418],ASH,[0,0,angle]),
    ];
    const targets=[
        reach('pair.short',[rackX+d+.42,LOW,z+.35],180,'R',.11,'south','grip',[.18,.052,.035]),
        reach('pair.straight',[rackX+.42,LOW,z-.50],0,'L',.14,'north','grip',[.18,.052,.035]),
        see('pair.stop'),
    ];
    if (raised) {
        const h=.82*Math.sin(rad(angle));
        props.push({...box('pair.stone',[rackX+d+.82*Math.cos(rad(angle)),LOW+.63+h/2,z],[.137,h,.118],'#899da5'),kind:'sphere'});
        targets.push(reach('pair.stone',[rackX+d+.90,LOW,z+.37],180,'R',.1));
    }
    return shot(raised?'04-raised-pair':'05-align-starts','First comparison',
        raised?'A stone holds one end up. Pick before changing anything.':'Remove the stone and slide both left ends to the same stop.',
        raised?'Which one looks longer?':'Which one reaches farther now?',
        view([-97.30,14.63,-48.44],[-97.18,LOW+.50,z-.07],40),props,targets,
        null,{pos:[-96.54,LOW,z+.18],yaw:-90});
}

const overview = shot('01-lower-rack-crawler-tractor','Rig the hoist',
    'Crawler carries the rope over the post. Secure the return at the low cleat. The tractor powers travel. The separate platform stays bare.',
    'Fasten the rope.',view([-96.3,18.60,-41.75],[-96.36,12.44,-47.57],45),
    [...apron,...hoist(LOW+.21),...hook,...rack(lessons[0]),...send],
    [see('high.post.lip'),see('wood.rack.frame'),see('cargo.cage.floor'),see('loading.platform'),
     see('tractor.tread',[.5,.25,.32]), reach('tie.knot',[lipX-.49,LOW,lipZ+.21],90,'R',0,'west')],
    'tie.knot',null,[tractor,crawler]);
const lever = shot('06-control-and-send','Basket controls',
    'Move from the rack to the lever. Send records the selected piece. The tractor powers travel.',
    'Send the piece you chose.',view([-95.34,13.86,-47.22],[-96.18,12.62,-49.15],47),[...apron,...send],
    [reach('travel.control.lever',[controlX-.46,LOW,controlZ+.125],90,'R',0,'west'),
     reach('send.button',[controlX+.18,LOW,controlZ+.45],180,'L',0,'south','tap'),see('tractor.tread')],
    'travel.control.lever',null,[tractor]);
const gate={min:[-94.25,18.012,cz-.66],max:[-93.67,19.3,cz+.66]};
const threshold=[
    box('upper.threshold',[-94.05,17.945,cz],[.74,.11,1.32],PINE),
    ...[-.72,.72].map((dz,i)=>box('upper.jamb.'+i,[-93.92,18.54,cz+dz],[.22,1.08,.12])),
];
function transfer(upper, lifted=false) {
    const floor=upper?HIGH:LOW+.21;
    const x=upper ? cx+.693 : cx-.703;
    const base=upper?HIGH:LOW;
    const id=lifted ? (upper?'52-clear-east':'51-clear-west') : (upper?'08-upper-stop':'07-lower-stop');
    const a=shot(id,'Cargo transfer',
        upper?'Take the wood from the east saddles. Lift clear before drawing it through the gate.':
            'Set the wood between the west lips. Send it up with the carrier parked. Use the ladders for the boy.',
        upper?'Take the wood.':'Put the wood in the basket.',
        view([cx+(upper ? -.575 : .575),base+(lifted ? 1.61 : 1.36),cz-(lifted ? .292 : .442)],[cx+(upper ? .48 : -.48),base+.302,cz],59),
        [...(upper?threshold:apron), ...hoist(floor), ...carrier(floor,upper?stroke:0,true,lifted ? .08 : 0)],
        [reach('cargo.wood',[x,base,cz+(upper ? .0935 : -.0935)],upper?-90:90,'R',upper ? MAX_CROUCH_DROP : .20,'top','grip',[.042,.077,.55])],'cargo.wood');
    return upper ? {...a,gate} : a;
}

// Keep the body out of the cage. The left shoulder follows the handle up
// as the boy stands. After unloading, reverse the same stroke before travel.
const pullView=view([cx-1.09,HIGH+1.23,cz-.21],[cx+.17,HIGH+.47,cz+.09],72);
export function pull(id, fraction, loaded) {
    const handle=reach('cargo.handle',[cx+.693,HIGH,cz+gripZ-.0935],-90,'L',
        MAX_CROUCH_DROP*(1-fraction),'east','grip');
    const a=shot(id,loaded?'Bring the wood across':'Park the carrier',
        loaded?'Lift the handle from the threshold. The paired saddles move east together.':
            'With the wood clear, lower the same handle to park both saddles against the west stops.',
        loaded?'Lift the handle.':'Lower the handle.',pullView,
        [...threshold,...hoist(HIGH),...carrier(HIGH,stroke*fraction,loaded)],
        loaded?[handle,see('cargo.wood')]:[handle],handle.id);
    return {...a,gate};
}

// Pinned sail. The tie hangs the first pin from above, behind the cart's working box.
// No post on or through the lift deck. The net sits below the lowest end of the swing.
const bx=-91.65, by=HIGH+1.03, bz=-48.60;
const buttonX=-93.11;
function joint(x,y,z,span,prefix='bolt') {
    return [x,x+span].flatMap((u,i)=>[
        pin(prefix+'.seat.'+(i+1),[u,y,z-.055],.043,.066,GOLD),
        pin(prefix+'.'+(i+1),[u,y,z],.033,.08,IRON),
    ]);
}
function net(x,z,width) {
    const strands=[];
    for (let i=0;i<=16;i++) strands.push(box('net.warp.'+i,[x+width*i/16,HIGH+.043,z],[.009,.009,.235],ROPE));
    for (let i=0;i<=4;i++) strands.push(box('net.weft.'+i,[x+width*.5,HIGH+.046,z+(i-2)*.058],[width,.008,.009],ROPE));
    return [
        ...strands,
        ...[-.125,.125].map((dz,i)=>box('net.rail.'+i,[x+width*.5,HIGH+.035,z+dz],[width,.07,.016],PAINT)),
    ];
}
function sail(span) {
    const x=bx+span/2;
    return [
        box('sail.canvas',[x,HIGH+1.48,bz-.57],[1.73,.93,.025],CANVAS,[0,0,22]),
        ...[-1,1].map((s,i)=>box('sail.spar.'+i,[x-s*.174,HIGH+1.48+s*.431,bz-.57],[1.84,.065,.08],PINE,[0,0,22])),
        box('sail.mast',[bx-.38,HIGH+.95,bz-.68],[.14,1.90,.15]),
        box('sail.rib.top',[x,HIGH+1.67,bz-.416],[span+1.04,.10,.61]),
        ...[bx,bx+span].map((u,i)=>box('sail.hanger.'+(i+1),[u,by+.283,bz-.118],[.053,.67,.087],PINE)),
        ...joint(bx,by,bz,span),
        ...net(bx+.35,bz,.96),
    ];
}
const raise = [
    box('raise.post',[buttonX,HIGH+.423,bz],[.13,.846,.13]),
    box('raise.collar',[buttonX,HIGH+.845,bz],[.16,.04,.16],IRON),
    {...box('raise.button',[buttonX,HIGH+.89,bz],[.117,.05,.117],GOLD),kind:'cylinder'},
];
// The hold clip leaves the claw idle above the body. Freeze 'grip' at the
// aperture measured by the lift builder for 41.8 mm wood (see verify-wood.mjs).
const clipTime=1.18, cartX=bx-.219965, deckX=cartX-.01860718;
const lifted = [
    {id:'lift.shorter',slug:'lift',pos:[deckX-.06,HIGH,bz],yaw:-90,deckY:.5973,size:[.66,.5973,1.02]},
    {id:'grabber.on-deck',slug:'grabber',pos:[cartX,HIGH+.5973,bz],yaw:90,clip:'grip',clipTime,size:[.367,.578,.636]},
];
const wide=view([-92.05,19.42,-45.73],[-91.90,18.72,bz],53);
const gapView=view([-90.82,19.1,-45.88],[-91.72,18.76,bz],45);
const close=view([-91.16,19.45,-46.43],[-91.16,18.68,bz],46);
const between = (degrees,d) => [bx+d*Math.cos(rad(degrees)),by+d*Math.sin(rad(degrees)),bz];
function brace(length,deg) {
    return [box('wood.brace.'+Math.round(length*100),between(deg,length*.5),[length,.077,.0418],ASH,[0,0,deg])];
}
function post() {
    return box('route.post',[bx+.42,HIGH+.965,bz-.22],[.098,1.93,.103],PINE);
}
function swing(id,span,length,deg,beat,action,cam=wide) {
    const pieces=brace(length,deg);
    const [x,y,z]=between(deg,length);
    const targets=[
        see('bolt.1',[.033,.033,.018]),
        see('lift.shorter',[.73,.45,.42]),see('grabber.on-deck',[.31,.25,.25]),
    ];
    // At a flush fit, wood and pin are intentionally coincident. Check only the exposed end.
    if(deg || length!==span) targets.push(see('bolt.2',[.033,.033,.018]));
    const props=[...sail(span),...raise,...pieces];
    if(span===.95) props.push(post());
    if(span===1.05) props.push(box('cloth.gathered',[bx+span,by+.425,bz+.071],[.31,.083,.055],CANVAS));
    let active, boy;
    if (action==='press') {
        targets.push(reach('raise.button',[buttonX-.355,HIGH,bz-.0935],90,'R',0,'top','tap'));
        active='raise.button';
    } else if (action==='hold') {
        // Use the board's own local +X end, including its rotation. At the finish
        // the grip wraps the bottom edge so that the upper edge and the air beyond read.
        active=pieces[0].id;
        const drop=Math.max(0,HIGH+.8524-y-(deg<=-25 && deg>-55 ? -.049 : .115));
        // Step around the end for pickup. Leave the boots south of the net
        // and turn the knee away from the working arm before rising.
        const pickup=deg===-55;
        const [dx,dz,yaw]=!pickup ? [.315,.310,-100] : length===1 ? [.175,.320,-70] : [.230,.310,-70];
        const stand=[x+dx,HIGH,z+dz];
        targets.push({...reach(active,stand,yaw,'R',drop,'east','grip',[.028,.038,.032]),
            local:true, liftFraction:deg===0 ? 0 : .5, screenAtContact:true});
    } else {
        targets.push(see(pieces[0].id,[.43,.056,.04]));
        boy = action==='walk' ? {pos:[-92.67,HIGH,bz+.735],yaw:95} : {pos:[-90.31,HIGH,bz+.19],yaw:-125};
    }
    return shot(id,'Lift and grabber',beat,
        ({press:'The grabber holds one end.',walk:'Walk to the other end.',hold:'Swing the wood.',look:'Does it reach?'})[action],
        cam,props,targets,active,boy,lifted);
}
const press=swing('02-lift-hold-before-swing',1,1,-55,'Picture 10. The single Raise press has brought the claw to the first bolt. Hold here before picking up the free end.','press');
const miss=swing('03-grabber-swing-short-gap',.95,.90,0,'Picture 06. Hold the actual 90 cm piece horizontally against the 95 cm span. The claw remains on the first pin.','hold',gapView);
const arc=[
    swing('16-walk-to-end',1,1,-55,'Walk south of the four braced feet. The lift and grabber stay put.','walk'),
    swing('17-crouch',1,1,-55,'Lower the shoulder and take the hanging end.','hold'),
    swing('18-rise',1,1,-30,'Rise with the wood and follow the free end.','hold'),
    swing('19-swing',1,1,-12,'Straighten the knees as the end approaches the bolt.','hold'),
    swing('20-fit',1,1,0,'The free end meets the second bolt.','hold'),
    swing('21-short-pickup',.95,.9,-55,'Keep the actual short piece. Crouch and grip the end.','hold',gapView),
    swing('22-short-rise',.95,.9,-28,'Keep the actual short piece. Follow the grip.','hold',gapView),
    swing('23-long',1.05,1.1,0,'A long piece runs past the second bolt. Keep that choice while rechecking.','look',gapView),
];
function pinGrip(p,kind='grip') {
    const [x,y,z]=p.pos;
    const drop=Math.max(0,HIGH+.8524-y-.11);
    const first=p.id.endsWith('.1') || p.id==='hook.eye';
    const sign=first ? -1 : 1;
    return reach(p.id,[x+sign*.26,HIGH,z+.313],-sign*104,first?'L':'R',drop,'south',kind);
}
const strand=(x,y,z,span)=>box('string.taut',[x+span/2,y,z+.047],[span,.018,.014],PAINT);
const boltTargets=(props,prefix='bolt')=>[1,2].map(i=>pinGrip(props.find(p=>p.id===prefix+'.'+i)));
function measureSail(id,span,state,beat) {
    const parts=sail(span);
    const targets=boltTargets(parts);
    let active = 'bolt.1',boy;
    if (state==='post') {
        parts.push(post());

    }
    if (state==='cloth') {
        parts.push(box('cloth',[bx+span,by+.17,bz+.071],[.31,.58,.023],CANVAS));
        parts.push(box('cloth.tab',[bx+span,by-.13,bz+.071],[.083,.038,.041],PAINT));
        targets.splice(1,1,pinGrip(parts.at(-1)));
        active='cloth.tab';
    } else if (state==='peg'||state==='post'||state==='open') {
        if (state==='open') parts.push(box('cloth.gathered',[bx+span,by+.425,bz+.071],[.31,.083,.055],CANVAS));
        parts.push(strand(bx,by,bz,span),pin('string.peg',[bx+span,by,bz+.068],.054,.038,PAINT));
        targets.splice(1,1,pinGrip(parts.at(-1)),see('string.taut',[span*.45,.018,.014]));
        active='string.peg';
    } else if(state==='fasten') {
        parts.push(...brace(span,0));
        targets.splice(0,1,see('bolt.1',[.033,.033,.018]));
        active='bolt.2';
    } else if(state==='recheck') {
        parts.push(...brace(span,0),strand(bx,by+.068,bz,span));
        targets.push(see('string.taut',[.45,.018,.015]));
        active=null;
        boy={pos:[bx+span+.31,HIGH,bz+.33],yaw:-110};
    } else if(state==='hook') {
        parts.push(pin('hook.eye',[bx,by,bz+.052],.053,.029,PAINT),strand(bx,by,bz,.27));
        targets.splice(0,1,pinGrip(parts.at(-2)));
        active='hook.eye';
    } else if(state==='start') {
        active=null;
        boy={pos:[bx-.38,HIGH,bz+.31],yaw:125};
    }
    return shot(id,'Measure the sail',beat,
        ({start:'Free the bolt.',hook:'Hook your string.',cloth:'Lift the cloth.',post:'Pull the string straight.',fasten:'Fasten the wood.',recheck:'Check the string beside it.'})[state] || 'Mark the string at the bolt.',
        close,parts,targets,active,boy);
}
const sailShots=[
    measureSail('24-free-bolt',1,'start','The boy frees the first bolt. The lift and cart remain clear of both pins.'),
    measureSail('25-hook-string',1,'hook','Hook the start of the string on bolt one.'),
    measureSail('26-pull-and-peg',1,'peg','Stretch the string straight, peg it at the far bolt, then return to the common stop.'),
    measureSail('27-fasten',1,'fasten','Fasten at the second pin only when both ends line up.'),
    measureSail('28-past-post',.95,'post','Route the string on the near side of the tall timber without winding it around the post.'),
    measureSail('29-cloth',1.05,'cloth','Lift the hem tab by hand before the second bolt is visible.'),
    measureSail('30-uncovered',1.05,'open','With the cloth gathered, mark at the newly visible pin.'),
    measureSail('31-recheck',1,'recheck','Leave a lucky choice fixed in place. Measure beside it.'),
];
function climbing(index,mode,id,caption) {
    const spare=mode==='practice';
    const levels=spare?[.57,1.02]:[.38,.70,1.02];
    const spans=spare?[.90,1.05]:[.90,.85,.80];
    const x=-93.25,z=-48.40;
    const props=[...net(x-.04,z+.07,1.22)];
    const targets=[];
    for(const dx of [0,1.12]) props.push(box('frame.post.'+dx,[x+dx,HIGH+.65,z-.18],[.09,1.3,.10]));

    for (const [i,dy] of levels.entries()) {
        const prefix=spare?'practice.'+(i+1):'climb.'+(i+1);
        const span=spans[i],y=HIGH+dy;
        const set=joint(x,y,z,span,prefix);
        const stem=mode==='old' && i===index ? .42 : .056;
        props.push(
            box(prefix+'.left',[x+stem/2-.03,y,z-.123],[stem+.065,.09,.11],PINE),
            box(prefix+'.right',[x+(span+1.12)/2,y,z-.123],[1.19-span,.09,.11],PINE),
            ...set);
        if (spare||i===index) {
            targets.push(...boltTargets(set,prefix));
            if (mode==='old'||mode==='slack') {
                const old=mode==='old';
                const extra=old ? pin('old.peg',[x+.38,y,z+.05],.048,.062,PAINT)
                    : pin('slack.knot',[x+span/2,y-.14,z+.047],.047,.039,PAINT);
                props.push(extra);
                targets.push(pinGrip(extra));

                if(!old) for (const s of [-1,1]) props.push(box('slack.'+s,[x+span*(.5+s*.25),y-.07,z+.047],
                    [Math.hypot(span/2,.14),.016,.014],ROPE,[0,0,s*Math.atan2(.14,span/2)*180/Math.PI]));
            } else if (mode==='taut') {
                props.push(strand(x,y,z,span));
                targets.push(see('string.taut',[span*.47,.018,.014]));
            }
        } else if (i<index) {
            props.push(box(prefix+'.fixed',[x+span/2,y,z],[span,.077,.0418],ASH));
            targets.push(see(prefix+'.fixed'));
        }
    }
    if (mode==='drop') {
        props.push(box('caught.short',[x+.425,HIGH+.09,z+.07],[.85,.077,.0418],ASH));
        targets.push(see('caught.short'));
    } else if (mode==='jam') {
        props.push(box('jam.long',[x+.50,HIGH+levels[0]-.083,z+.03],[1,.077,.0418],ASH,[0,0,-8]));
        targets.push(see('jam.long',[.42,.07,.04]));
    }
    return shot(id,spare?'Spare joints':'Climbing frame',
        spare?'Use separate practice fittings. Never count this wood on the rotor.':
        'Keep earlier repairs in place. Return by the ladder for each comparison. Save before showing a miss.',caption,
        view([x+.59,HIGH+1.54,z+2.08],[x+.54,HIGH+.55,z],43),
        props,targets,null,{pos:[x+1.44,HIGH,z+.38],yaw:-100});
}
const climbs=[
    climbing(0,'taut','32-first-rung','Compare the first gap.'),
    climbing(1,'old','33-old-peg','Take the old peg out.'),
    climbing(1,'taut','34-second-rung','Stretch the string again.'),
    climbing(2,'slack','35-slack','Take the slack out.'),
    climbing(2,'taut','36-third-rung','Check the mark.'),
    climbing(0,'drop','37-catch','Check the short piece.'),
    climbing(0,'jam','38-jam','Check the long piece.'),
    climbing(3,'installed','39-repaired','Climb the repaired frame.'),
    climbing(0,'practice','40-practice','Try a spare joint.'),
];

const rig = shot('42-full-hoist','Guided travel',
    'The crawler has rigged the rope. The chosen wood rises outside the scaffold. The boy takes the ladder.',
    'Follow the basket up.',view([-105.21,17.62,-44.23],[-94.68,15.75,cz],52),
    [...apron,...hoist(15.10),...carrier(15.10,0),...send],
    [see('cargo.cage.floor'),see('cargo.cage.eye'),see('hoist.crosshead'),see('high.post.lip'),see('tie.knot')],
    null,{pos:[-95.40,LOW,-46.98],yaw:142},[tractor]);

const lipDetail = shot('41-rope-over-lip','Crawler and tie',
    'The crawler has taken the basket rope up. The boy catches the hanging end at the cleat.',
    'Secure the rope.',view([lipX-1.24,14.68,lipZ+2.92],[lipX-.125,13.33,lipZ],54),
    [...apron,...hoist(LOW+.21),...hook],
    [see('crawler.high',[.27,.24,.26]), see('sheave.0'),overview.targets.at(-1)],
    'tie.knot',null,[crawler]);

export default {
    folder:'03-mara-wood', fixed:true, title:'03 · Mara’s wood',
    worldPieces:['island','mill'], mood:'day',
    asks:[overview,press,miss,comparePair(true),comparePair(false),lever,
        transfer(false),transfer(true),
        swing('09-withdraw',.95,.90,0,'Hold the miss after withdrawing the hand so the air gap is clear.','look',gapView),
        ...lessons.map(comparison),...arc,...sailShots,...climbs,lipDetail,rig,
        swing('43-post-fit',.95,.95,0,'The new piece meets the far pin with the route post behind it.','hold',gapView),
        swing('44-cloth-fit',1.05,1.05,0,'The full span is covered after lifting the cloth.','hold'),
        pull('45-arrival',0,true),pull('46-crossing',.5,true),pull('47-east-stop',1,true),
        pull('48-empty-east',1,false),pull('49-return',.5,false),pull('50-parked',0,false),
        transfer(false,true),transfer(true,true)],
    topDown:{zones:[
        {x0:-98.3,z0:-50.30,x1:-94.32,z1:-44.9,label:'Timber apron'},
        {x0:cx-.44,z0:cz-.715,x1:cx+.44,z1:cz+.715,label:'Cargo'},
        {x0:-93.85,z0:-50.53,x1:-89.98,z1:-45.47,label:'Landing'},
    ]},
};
