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
