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

    it('runs the 22 mm line over the west lip and leaves the moving guide 7.5 mm clear', () => {
        const world = app.root;
        const kit = mountKit(world,make);
        const s = newMill(73);
        s.phase='tie';
        const d=draw(s);
        kit.hoist.update(d);
        const points=[
            [-95.661,12.94,-48.094],[-95.661,14.501,-48.310],
            [-94.955,14.501,-48.310],[-94.955,20.177,-48.310],
            [-94.955,20.177,-49.12],[-94.955,13.90,-49.12],
        ].map(([x,y,z])=>new Vec3(x,y,z));
        for(let i=0;i<5;i++) {
            const rod=world.findByName('hoist.rope.'+i)!;
            expect(rod.enabled).toBe(true);
            expect(rod.getLocalScale().x).toBeCloseTo(.022);
            const ends=[-.5,.5].map(y=>rod.getWorldTransform().transformPoint(new Vec3(0,y,0)));
            for(const end of ends) expect(Math.min(end.distance(points[i]),end.distance(points[i+1]))).toBeLessThan(.00001);
        }
        const wheel=world.findByName('sheave.0')!;
        expect(wheel.getLocalScale().x).toBe(.08);
        for(const n of [1,2]) expect(world.findByName('sheave.'+n)!.getLocalScale().x).toBe(.10);
        const guide=world.find(n=>n.name==='cargo.cage.guide').find(n=>n.getLocalPosition().z>0)!;
        const gap=guide.getPosition().x-guide.getLocalScale().x/2-wheel.getPosition().x-wheel.getLocalScale().x/2;
        expect(gap).toBeCloseTo(.0075,5);
        s.phase='workers'; s.tied=true;
        d.fraction=.48;
        kit.hoist.update(d);
        const drop=world.findByName('hoist.rope.4')!;
        const eye=world.findByName('cargo.cage.eye')!;
        const bottom=drop.getWorldTransform().transformPoint(new Vec3(0,.5,0));
        expect(bottom.distance(eye.getPosition())).toBeLessThan(eye.getLocalScale().x/2);
    });

    it.each([65,125])('moves %s cm stock with the carrier shoes and handle, then parks west', cm => {
        const world = app.root;
        const kit = mountKit(world,make);
        const stock = stockStage(world,make,kit);
        const s = newMill(73);
        s.phase='workers'; s.lines=[]; s.tied=true;
        const d=draw(s);
        const anchors=new Map<string,Vec3>();
        d.mark=(key,v)=>anchors.set(key,Array.isArray(v)?new Vec3(...v):v instanceof Entity?v.getPosition().clone():v);
        const insert=world.findByName('cargo.insert')!;
        const supports=[0,1].map(i=>world.findByName('cargo.shoe.'+i)!);
        const floor=world.findByName('cargo.cage.floor')!;
        const tick=()=>{ kit.hoist.update(d); stock(d); };
        tick();
        expect(insert.enabled).toBe(false);
        expect(anchors.get('send')!.z).toBeCloseTo(-48.836,5);
        s.phase='basket'; s.rack=[cm]; s.choice=0; s.cargo=true;
        for (const progress of [.39,.40,.50,.60,1]) {
            d.work={action:'load',progress};
            tick();
            const grip=anchors.get('cargoGrip')!;
            expect(grip.y).toBeCloseTo(12.687+(progress<=.4?.08:progress>=.6?0:.04),5);
            expect(grip.x).toBeCloseTo(-95.195,5);
            expect(grip.z).toBeCloseTo(-49.12,5);
        }
        d.work=undefined;
        s.phase='hoist';
        for (const f of [0,.25,.50,.78,.88,.90,.95,1]) {
            d.fraction=f;
            tick();
            const grip=anchors.get('cargoGrip')!, mid=anchors.get('cargo')!;
            const level=floor.getPosition().y+floor.getLocalScale().y/2;
            expect(grip.y-level).toBeCloseTo(.377,5);
            expect(grip.x).toBeCloseTo(mid.x,5);
            expect(grip.z).toBeCloseTo(-49.12,5);
            expect(grip.y-mid.y).toBeCloseTo(.0385,5);
            for (const n of supports) {
                const scale=n.getLocalScale(), centre=n.getPosition();
                expect(n.enabled).toBe(true);
                expect(centre.y+scale.y/2-level).toBeCloseTo(.30,5);
                expect(Math.abs(centre.z-grip.z)-scale.z/2).toBeCloseTo(.20,5);
                expect(Math.abs(centre.z-grip.z)+scale.z/2).toBeLessThan(cm/200);
                expect(Math.abs(centre.x-grip.x)+.0209).toBeLessThan(scale.x/2);
            }
            expect(grip.x).toBeCloseTo(-95.195,5);
        }
        for (const phase of ['raise','return'] as const) {
            s.phase=phase;
            for (const action of ['pullCarrier','unload','parkCarrier'] as const) {
                for (const progress of [0,.2,.39,.4,.5,.6,.61,.8,1]) {
                    d.work={action,progress};
                    tick();
                    const handle=anchors.get('carrierGrip')!, mid=anchors.get('cargo')!;
                    const stroke=handle.y-18.44;
                    expect(handle.x).toBeCloseTo(-94.496,4);
                    expect(handle.z).toBeCloseTo(-48.69,4);
                    expect(stroke).toBeGreaterThan(-.00001);
                    expect(stroke).toBeLessThan(.63001);
                    expect(mid.x).toBeCloseTo(-95.195+stroke,4);
                    for(const n of supports) expect(n.getPosition().x).toBeCloseTo(mid.x,4);
                    if(action==='unload') {
                        expect(stroke).toBeCloseTo(.630,4);
                        if (progress<.39 || progress>.61) continue;
                        const u=phase==='return' ? 1-progress : progress;
                        const raised=u<=.4 ? 0 : u>=.6 ? .08 : .04;
                        const current=anchors.get('cargoGrip')!;
                        expect(current.x).toBeCloseTo(-94.565,4);
                        expect(current.y).toBeCloseTo(18.377+raised,4);
                        expect(current.z).toBeCloseTo(-49.12,4);
                    } else if ((phase==='raise')===(action==='pullCarrier')) {
                        const current=anchors.get('cargoGrip')!;
                        expect(current.x).toBeCloseTo(mid.x,4);
                        expect(current.y).toBeCloseTo(18.377,4);
                    }
                }
            }
        }
        s.phase='lower';
        d.work=undefined;
        for(const fraction of [0,.05,.25,.90,1]) {
            d.fraction=fraction;
            tick();
            expect(anchors.get('cargoGrip')!.x).toBeCloseTo(-95.195,4);
        }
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
