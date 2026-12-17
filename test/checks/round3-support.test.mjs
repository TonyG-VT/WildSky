import test from 'node:test';
import assert from 'node:assert/strict';
import {Mat4} from 'playcanvas';
import * as reader from './support/motion/reader.mjs';

const mesh=(name,y,material='stone')=>({name,enabled:true,render:{meshInstances:[{
    material:{name:material},node:{getWorldTransform:()=>new Mat4().setTranslate(0,y,0)},
    mesh:{getPositions(p){p.push(-1,0,-1,-1,0,1,1,0,-1);return 3},
        getIndices(i){i.push(0,1,2)},vertexBuffer:{format:{elements:[]}}}
}]}});
const scene=nodes=>({find:fn=>nodes.filter(fn)});
test('R3 #1 · roof, new island collisions, walking roots and the lamp are supports, tuft is not',()=>{
    for (const name of ['bakery_roof','island.steps.ramp.collision','island.extra.collision',
        'AWST_Trunk','south-lane-path-lantern']) {
        const height=reader.supportHeight(scene([mesh('island.ground.collision',-.016),mesh(name,3.611),
            mesh('south-lane-path-lantern',3.612,'AWD_GrassTuft1')]));
        assert.ok(Math.abs(height(-.2,-.2,3.612)-3.611)<1e-6,name);
    }
});
test('R3 #1 · ask the running collision world about a plant invisible to the renderer, including after it moves',()=>{
    let y=3.611, mask;
    class Vector { setValue(x,h,z){this.h=h;} }
    class Hit {
        set_m_flags(){} set_m_collisionFilterGroup(){} set_m_rayFromWorld(){} set_m_rayToWorld(){}
        set_m_closestHitFraction(){} set_m_collisionObject(){} set_m_collisionFilterMask(value){mask=value;}
        hasHit(){return this.hit;} get_m_hitNormalWorld(){return {y:()=>1};}
        get_m_hitPointWorld(){return {y:()=>y};}
    }
    const world={rayTest(a,b,hit){hit.hit=a.h>=y && b.h<=y;}};
    const cast=reader.collisionHeight({btVector3:Vector,ClosestRayResultCallback:Hit},world);
    assert.equal(cast(1,1,3.611),y);
    assert.equal(mask & 32,0);
    y=3.56;
    assert.equal(cast(1,1,3.611),y);
});
test('R3 #17 · footFloor searches 0.45 m above the sole, never selects a ceiling',()=>{
    const h=reader.supportHeight(scene([mesh('island.ramp.collision',-.25),mesh('bakery_roof',.46)]));
    assert.equal(h(-.2,-.2,0),-.25);
});

test('R3 #1 · the actual bakery roof under both waiting spots excludes the hull margin',async()=>{
    const {readFileSync}=await import('node:fs');
    const {loadAmmo}=await import('../../engine-tests/movement/src/load-ammo-node.mjs');
    const {GreyWorld,buildColliders,trellisOf}=await import('../../engine-tests/greybox/src/world.mjs');
    const {structureCollision}=await import('../../engine-tests/greybox/src/world-collision.mjs');
    const read=file=>readFileSync(new URL('../../'+file,import.meta.url));
    const {collision}=JSON.parse(read('engine-tests/greybox/data/built-pieces.json'));
    const parts=structureCollision(collision,read('art/3d/greybox/haven-collision.bin')).filter(p=>p.place==='bakery');
    const A=await loadAmmo(),world=new GreyWorld(A);
    buildColliders(world,parts,{trellis:trellisOf()});
    const active=Object.values(A.getCache(A.btDiscreteDynamicsWorld)).at(-1);
    assert.equal(world.world,active);
    const height=reader.collisionHeight(A,active);
    // src/parts/roost/trail.ts:5–6
    for (const [x,y,z] of [[-21.535,3.611,-1.75],[-21.335,3.611,-3.4]]) {
        const top=height(x,z,y);
        assert.ok(Math.abs(top-y)<1e-6,'roof surface '+top);
    }
});
