import test from 'node:test';
import assert from 'node:assert/strict';
import {Mat4,Vec3} from 'playcanvas';
import registry from '../../checks/registry.json' with {type:'json'};
import bodies from '../../checks/live/bodies.mjs';
import contact,{capture} from '../../checks/live/contact.mjs';
import * as motion from '../../checks/motion/reader.mjs';

const check=(number,run)=>(number===4?bodies:contact)(run,registry.checks.find(c=>c.live===number));
const sample=(make,length=253)=>({frames:Array.from({length},(_,i)=>({
    frame:i,ms:i*1000/60,bodies:[{id:'gearling',kind:'gearling',gapMm:0,position:[0,0,0],
        pose:[0,i,0,0,0,0,1],...make(i)}]
}))});
const boot=(gapMm=0,x=0)=>({id:'Skywright',kind:'boy',position:[x,0,0],gapMm,
    boots:[0,1].map(side=>({vertices:100,ankle:[side,0,0],gapMm}))});
const why=(n,r)=>check(n,r).result.why;

test('F1 · live route with joints but missing grip, wheels, seam or sole data fails explicitly',async()=>{
    let i=0;
    const ctx={game:{morning:{testGearlings(){}},run:{jump(){}}},
        app:{root:{findByName:()=>null,find:()=>[]}},step:read=>read({frame:i,ms:i++*1000/60}),
        bodyReader:()=>[{id:'other',kind:'person',position:[0,0,0],pose:[i]}]};
    const run=await capture(ctx);
    for(const part of ['grip','wheel','seam','boot'])
        assert.match(why(5,run),new RegExp('no reading: [^/]*'+part,'i'));
    const missing=sample(i=>boot(i===2?null:0),4);
    assert.match(why(5,missing),/no reading: .*support/i);
    assert.match(why(4,missing),/no reading: .*support/i);
});

test('F1 · actual deck edges 1.5 mm apart fail, 1 mm apart pass',async()=>{
    const join=mm=>{
        const boards=[0,1].map(i=>({name:'Deck board',enabled:true,
            render:{meshInstances:[{aabb:{center:new Vec3(i*(1+mm/1000),0,0),halfExtents:new Vec3(.5,.1,.5)}}]}}));
        return motion.deckSeams({find:fn=>boards.filter(fn)});
    };
    const run=gap=>({frames:[{frame:1,ms:0,seams:join(gap)}]});
    assert.match(why(5,run(1.5)),/Seam/);
    assert.equal(check(5,run(1)).status,'pass');
});

test('F1 · compare successive grounded positions even without a pop bit',()=>{
    const run=shift=>sample(i=>boot(0,.02*i+(i>=3?shift:0)),6);
    assert.match(why(5,run(.5)),/discontinuity/i);
    assert.equal(check(5,run(0)).status,'pass');
});

test('F3 · studied clearance, roost idle and floating point noise pass, real holes and hover fail',()=>{
    for (const gap of [3.956,4.165578746384072,3.99989,0.00198,-.00304]) {
        for(const n of [4,5]) assert.equal(check(n,sample(()=>boot(gap),4)).status,'pass');
    }
    assert.match(why(5,sample(()=>boot(-1),4)),/sinkMm/);
    assert.match(why(4,sample(()=>boot(6),4)),/hoverMm/);
    // The higher planted foot can hover even though the other is touching.
    assert.match(why(5,sample(()=>{const b=boot(0); b.boots[1].gapMm=6;return b},4)),/hoverMm/);
});

test('F3 · lowest vertex and least clearance differ on a slope',()=>{
    const bone=()=>({getPosition:()=>new Vec3(),getWorldTransform:()=>new Mat4(),isDescendantOf:()=>false});
    const left=bone(),right=bone();
    const instance={skinInstance:{bones:[left,right],skin:{inverseBindPose:[new Mat4(),new Mat4()]}},
        mesh:{getPositions(p){p.push(0,.004,0,.1,.010,0);return 2},
            getVertexStream(name,arr){arr.push(...(name==='BLENDINDICES'?[0,0]:[1,1]));return 2},
            vertexBuffer:{format:{elements:[]}}}};
    const root={findByName:name=>name==='L_Foot'?left:right,getPosition:()=>new Vec3(),
        findComponents:()=>[{meshInstances:[instance]}]};
    const [read]=motion.soles(root);
    const f=read(null,x=>x*.13);
    assert.equal(f.low,.004);
    assert.ok(Math.abs(f.gapMm+3)<1e-9);
    assert.equal(read(null,()=>null).gapMm,null);
});

test('F5 · a mid-clip freeze cannot hide behind moving joints before and after',()=>{
    const run=sample(i=>({pose:[i>=30&&i<=66?30:i]}));
    assert.match(why(4,run),/freezeMs/);
});

const q=a=>[0,Math.sin(a/2),0,Math.cos(a/2)];
const float=(i,k=i,period=2500,drift=0)=>{
    const y=Math.sin(i*2*Math.PI*1000/(60*period)+.47)*.006+drift*i;
    return {id:'tassel',kind:'tassel',bob:y,eyes:[q(.1*Math.sin(k/5))],tail:[k*.002,y,0]};
};
test('F5 · any-phase sine with a non-kit period fails, changing flight passes',()=>{
    for(const period of [2500,1833,1875]) assert.match(why(4,sample(i=>float(i,i,period))),/lifelessFloatMm/);
    assert.equal(check(4,sample(i=>float(i,i,2500,.00005))).status,'pass');
});
test('F5 · a rigid tail carried by the body is still relative to the body',()=>{
    const run=sample(i=>float(i,i>=40&&i<100?40:i,2100,.00002));
    assert.match(why(4,run),/stillEyesAndTailMs/);
});
test('F5 · spinning rotors cannot excuse still hover or a flat turn',()=>{
    const flyer=i=>({id:'flyer',position:[0,.5,0],gapMm:500,rotors:[q(i),q(i)],up:[0,1,0]});
    assert.match(why(4,sample(flyer)),/stillHover/);
    const curve=bank=>sample(i=>{
        const x=Math.cos(i*.02),z=Math.sin(i*.02);
        return {...flyer(i),position:[x,.5,z],up:[-.1*z-bank*x,1,.1*x-bank*z]};
    });
    assert.match(why(4,curve(0)),/bank/i);
    assert.equal(check(4,curve(.15)).status,'pass');
});

test('F6 · select the nearest local support, including negative ground and a moved roost pad',()=>{
    const node=(name,y)=>({name,enabled:true,render:{meshInstances:[{
        node:{getWorldTransform:()=>new Mat4().setTranslate(0,y,0)},
        mesh:{getPositions(p){p.push(-1,0,-1,-1,0,1,1,0,-1);return 3},
            getIndices(i){i.push(0,1,2)},vertexBuffer:{format:{elements:[]}}}
    }]}});
    const surfaces=[node('island.ground.collision',-.03),node('Deck board',.47),node('pad.03',1.31)];
    const support=motion.supportHeight({find:fn=>surfaces.filter(fn)});
    assert.ok(Math.abs(support(-.2,-.2,-.03)+.03)<1e-6);
    assert.ok(Math.abs(support(-.2,-.2,1.3)-1.31)<1e-6);
    assert.equal(support(2,2,0),null);
});
