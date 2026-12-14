import { AppBase, AppOptions, Entity, NullGraphicsDevice, RenderComponentSystem, Vec3 } from 'playcanvas';
import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { group, shapes } from '../../src/game/morning/props.ts';
import { newMill, type MillState } from '../../src/parts/mill-1/lesson.ts';
import { CAGE, RISE, ROPE_FOOT, ROPE_TOP, ROTOR_PASS, sensorAngle, slot, travel } from '../../src/parts/mill-1/stage-geometry.ts';
import { mountKit, stockStage, type Draw } from '../../src/game/morning/windmill-cord.ts';
import { springGrowth } from '../../src/game/morning/windmill-parts.ts';

// Use actual engine transforms in Node. The graphics component itself is
// covered separately by the two browser walks.
const make = shapes();
let app: AppBase;
beforeEach(() => {
    const device = new NullGraphicsDevice();
    app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [RenderComponentSystem];
    app.init(options);
});
afterEach(() => app.destroy());

function draw(s: MillState, fraction = 0): Draw {
    return { s, dt:.95, t:1, elapsed:1, fraction, mark() {} };
}

describe('Mara’s work positions', () => {
    it.each([
        {stage40:false, authored:true},
        {stage40:true, authored:true},
        {stage40:true, authored:false},
    ])('grows the spring branch, with stage 40 = $stage40 and a supplied pivot = $authored', ({stage40, authored}) => {
        const root = app.root;
        // Stage 40 replaces the distant far.4 model, not the spring's seat.
        // The measured world position comes from the tree lane's manifest.
        const far = group(root,stage40 ? 'great-tree.far.4' : 'far.4',305,-33,-73);
        const farBough = group(far,'skyloom.islet.01.a.bough');
        const tree = group(root,'AWST_YoungSpring',-86.25,20.28,-79.75);
        const branch = authored ? group(tree,'AWST_Branch_001',.15,2.5,.08) : null;
        const depth = group(tree,'AWST_RootDepth_002');
        const growth = springGrowth(root, group(root,'visit'), make);
        const d = draw(newMill(73));
        const fork = growth(d);
        expect(fork.enabled).toBe(false);
        d.s.branch = true;
        d.s.phase = 'payoff';
        d.s.lines = ['6.89'];
        expect(growth(d)).toBe(fork);
        if (branch) expect(fork).toBe(branch);
        else expect(fork.children.length).toBeGreaterThan(3);
        expect(fork.enabled).toBe(true);
        expect(fork.getLocalScale().x).toBeCloseTo(.5);
        expect(growth(d).getLocalScale().x).toBe(1);
        expect(depth.enabled).toBe(false);
        d.s.phase = 'done';
        d.dt = 0;
        expect(growth(d).getLocalScale().x).toBe(1);
        expect(fork.getPosition().distance(tree.getPosition())).toBeLessThan(3);
        expect(farBough.getPosition()).toEqual(new Vec3(305,-33,-73));
        expect(farBough.getLocalScale()).toEqual(new Vec3(1,1,1));
    });

    it('passes all seven braces once over the two staggered pickup positions', () => {
        expect(new Set(ROTOR_PASS).size).toBe(7);
        for (const [n,index] of ROTOR_PASS.entries()) {
            const at = sensorAngle(n, 1);
            expect(at).toBe(sensorAngle(n+1, 0));
            expect(at - (index % 4)*90).toBe(index < 4 ? 90 : 135);
        }
        expect(sensorAngle(7, 0)).toBe(360);
    });

    it('keeps the gate shut in transit, reverses on the same path and separates both folded trips', () => {
        const s = newMill(73);
        s.cargo=true;
        for (let i=0;i<=100;i++) {
            const t=i/100;
            s.phase='hoist';
            const up=travel(s,t);
            s.phase='lower';
            const down=travel(s,1-t);
            expect(down.rise).toBeCloseTo(up.rise,8);
            if (up.rise<RISE) expect([up.gate,up.shift]).toEqual([0,0]);
            if (up.shift>0) expect(up.gate).toBe(1);
            s.phase='workers';
            const worker=travel(s,t);
            if (t<=.1 || t>=.9) expect(worker.rise).toBe(0);
            if (t>=.4 && t<=.6) expect(worker.shift).toBe(1);
        }
        expect(Math.abs(ROPE_TOP[2]+49.12)).toBeGreaterThan(.715);
        expect(Math.abs(ROPE_FOOT[2]+49.12)).toBeGreaterThan(.715);
    });

    it.each([false,true])('retains the exact excess down to the rack for post = %s', post => {
        const world = app.root;
        const kit = mountKit(world,make);
        const update = stockStage(world,make,kit);
        const s = newMill(73);
        s.stub=false; s.lines=[]; s.hook=5; s.reach=95;
        s.target=95; s.phase='pinch'; s.peg=100;
        s.kind=post?'post':'slack';
        s.bend=post;
        s.sag=post?0:10;
        const d=draw(s);
        const tick=()=>{
            kit.hoist.update(d); update(d);
            const cord = world.findByName('windmill_string')!;
            const segment = (n:number)=>cord.findByName('yarn.'+n)!.getLocalScale().y;
            expect(segment(0)+segment(1)+.042).toBeCloseTo(1,6);
            return cord.findByName('peg')!.getLocalPosition().x;
        };
        expect(tick()).toBeCloseTo(.90);
        s.phase='groove'; s.stringOffset=0;
        expect(tick()).toBeLessThan(1);
        s.laid=true; s.phase='send';
        expect(tick()).toBeCloseTo(1);
    });

    it('carries the same 125 cm piece through both gates and stops, then hinges at the first pin', () => {
        const world = app.root;
        const kit = mountKit(world,make);
        const update = stockStage(world,make,kit);
        const s = newMill(73);
        s.job=8; s.kind='post'; s.stub=false; s.lines=[];
        s.target=115; s.rack=[100,105,110,115,120,125]; s.choice=5; s.cargo=true;
        const anchors=new Map<string,Vec3>();
        const d=draw(s);
        d.mark=(key,v)=>anchors.set(key,Array.isArray(v)?new Vec3(...v):v instanceof Entity?v.getPosition().clone():v);
        const tick=()=>{ kit.hoist.update(d); update(d); };
        s.phase='hoist';
        tick();
        const piece = world.findByName('rack.bar.6');
        for (let i=0;i<=100;i++) {
            d.fraction=i/100;
            tick();
            const a=anchors.get('wood')!, b=anchors.get('tip')!;
            expect(a.distance(b)).toBeCloseTo(1.25,5);
            expect(Math.abs(a.x-CAGE)+.0209).toBeLessThan(.4);
            expect(Math.abs(a.z+49.12)).toBeCloseTo(.625,5);
            expect(Math.abs(b.z+49.12)).toBeCloseTo(.625,5);
            expect(world.findByName('rack.bar.6')).toBe(piece);
        }
        s.phase='lift';
        for(let i=0;i<=100;i++) {
            d.fraction=i/100;
            tick();
            expect(anchors.get('tip')!.y).toBeGreaterThan(18.046);
        }
        s.phase='second';
        for(let i=0;i<=100;i++) {
            d.elapsed=i*.01; tick();
            expect(anchors.get('wood')!.distance(new Vec3(...slot(s)))).toBeLessThan(.00001);
        }
        expect(anchors.get('tip')!.x-anchors.get('bolt2')!.x).toBeCloseTo(.10,5);
    });
});
