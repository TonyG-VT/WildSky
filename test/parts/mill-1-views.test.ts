import { AppBase, AppOptions, CameraComponentSystem, Entity, NullGraphicsDevice, Vec3 } from 'playcanvas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { alongside, movement } from '../../src/parts/mill-1/travel.ts';
import { crouch, plantAndReach, views, type MillHost } from '../../src/game/morning/windmill-parts.ts';
import type { Shell } from '../../src/game/shell.ts';
import { newMill } from '../../src/parts/mill-1/lesson.ts';
import { slot, STOP, Z } from '../../src/parts/mill-1/stage-geometry.ts';

let app: AppBase;
beforeEach(() => {
    const device = new NullGraphicsDevice();
    app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [CameraComponentSystem];
    app.init(options);
});
afterEach(() => { app.destroy(); vi.unstubAllGlobals(); });

function mount(width: number, height: number) {
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('innerHeight', height);
    const root = app.root, camera = new Entity('player lens');
    root.addChild(camera);
    camera.addComponent('camera', {});
    const player = new Entity('player'), tassel = new Entity('tassel');
    root.addChild(player); root.addChild(tassel);
    const host = { root, player, tassel } as MillHost;
    const marks = new Map<string, Vec3>();
    const view = views({ stage:{ camera } } as Shell, host, id => marks.get(id));
    const check = (p: { x:number; y:number } | null, top=0, bottom=1) => {
        expect(p).not.toBeNull();
        expect(p!.x).toBeGreaterThan(14);
        expect(p!.x).toBeLessThan(width - 14);
        expect(p!.y).toBeGreaterThan(top*height+12);
        expect(p!.y).toBeLessThan(bottom*height-12);
    };
    return { view, marks, check, player, camera };
}

describe.each([[1920,1080],[960,540],[1440,1080]])('mill camera at %i x %i', (w,h) => {
    it('keeps all rack choices, the hook, both bolts and the full reach in the work view', () => {
        const { view, check, player } = mount(w,h);
        const s = newMill(41);
        s.lines=[]; s.phase='rack';
        view.draw(s,false,false);
        expect(player.enabled).toBe(false);
        for (let i=0; i<6; i++) {
            const y=12.575+i*.107;
            check(view.project([STOP,y,Z]));
            check(view.project([STOP+1.25,y,Z]));
        }
        check(view.project([STOP,13.236,Z]));
        s.phase='hook';
        for (let i=0; i<6; i++) {
            s.job=i;
            s.bar=i>0 && i<4;
            view.draw(s,false,false);
            const [x,y,z]=slot(s);
            for (const length of [0,.8,1.05,1.37]) check(view.project([x+length,y,z]));
        }
        view.close();
        expect(player.enabled).toBe(true);
    });

    it('shows the child from behind at each invitation to move', () => {
        const { player, view, check } = mount(w,h);
        const s = newMill(41);
        player.setPosition(-97.52,12.1,-49.105);
        for(const line of ['6.09','6.25','6.26','6.33','6.34','6.46','6.70','6.71']) {
            s.lines=[line];
            for(const facing of [-90,0,94,180]) {
                view.draw(s,false,false,undefined,facing);
                expect(view.current()).toBe('behind');
                expect(player.enabled).toBe(true);
                const [x,,z]=view.eye();
                const yaw=facing*Math.PI/180;
                expect(-Math.sin(yaw)*(x+97.52)-Math.cos(yaw)*(z+49.105)).toBeCloseTo(2.32,4);
                check(view.project([-97.52,12.95,-49.105]));
            }
        }
        view.close();
    });

    it('shows the upper climb from inside the bay with the child facing the rungs', () => {
        const { camera, view, check, player } = mount(w,h);
        const s = newMill(41);
        s.lines=[]; s.phase='climb'; s.level=1;
        const host={restoreWalk:vi.fn()} as unknown as MillHost;
        const path=movement(host,[-91.85,15.025,-45.88,180],()=>{});
        path.follow(s);
        view.draw(s,true,false);
        expect(player.enabled).toBe(true);
        expect(camera.getPosition().z).toBeLessThan(-46.38);
        let samples=0;
        for(let frame=0; frame<240 && path.busy(); frame++){
            path.step(1/30, {} as Parameters<typeof path.step>[1], false);
            const [x,y,z,yaw]=path.here();
            if (y < 15.5 || y > 17.35) continue;
            expect(yaw).toBe(0);
            expect(z).toBeCloseTo(-46.38,2);
            check(view.project([x,y+.6,z]));
            samples++;
        }
        expect(samples).toBeGreaterThan(25);
        expect(path.here()).toEqual([-92.6,18,-47.13,180]);
        view.close();
    });

    it('puts spares above the split and all ten lamp buttons below it, then restores the whole frame', () => {
        const { camera, view, marks, check } = mount(w,h);
        const original = camera.camera!.rect.clone();
        const s = newMill(41);
        s.lines=[]; s.phase='brake'; s.sum=4;
        view.draw(s,false,false);
        for (let i=0; i<10; i++) {
            marks.set('lamp'+i,new Vec3(-91.72-(i-4.5)*.24,19.37,-45.77));
            check(view.point('lamp'+i),.54,.88);
        }
        for (const x of [-.95,-.73,-.51,-.29,-.07,.249,.469,.689]) {
            marks.set('brace0',new Vec3(-91.60+x,19.02,-47.8));
            check(view.point('brace0'),0,.54);
        }
        view.draw(s,false,true);
        expect(camera.camera!.rect).toEqual(original);
        view.close();
    });
});

it('uses the close pickup and outward turn in the two checked swing layouts', () => {
    const s = newMill(41);
    for (const [cm,begin,end] of [[90,-90.9038,-90.435],[100,-90.9014,-90.335]]) {
        s.choice=s.rack.indexOf(cm);
        expect(s.choice).toBeGreaterThanOrEqual(0);
        const down=alongside(s,0), up=alongside(s,1);
        expect(down[0]).toBeCloseTo(begin,3);
        expect(down[3]).toBe(-70);
        expect(up[0]).toBeCloseTo(end,3);
        expect(up[3]).toBe(-100);
    }
});

it('caps the drop at 32 cm and folds the knees with both feet still on their marks', () => {
    const body=new Entity('child');
    app.root.addChild(body);
    body.setPosition(-94.187,18,-49.0265);
    body.setEulerAngles(0,-90,0);
    const joint=(parent:Entity, name:string, x:number, y:number) => {
        const node=new Entity(name);
        parent.addChild(node);
        node.setLocalPosition(x,y,0);
        return node;
    };
    const hip=joint(body,'Hip',0,.58);
    const legs=['L','R'].map((side,i)=>{
        const thigh=joint(hip,side+'_Thigh',i?.08:-.08,0);
        const shin=joint(thigh,side+'_Shin',0,-.27);
        const foot=joint(shin,side+'_Foot',0,-.27);
        return {foot,shin,thigh,pos:foot.getPosition().clone(),rot:foot.getRotation().clone()};
    });
    crouch(body,.4);
    expect(hip.getPosition().y).toBeCloseTo(18.26,4);
    for (const {foot,shin,thigh,pos,rot} of legs) {
        expect(foot.getPosition().distance(pos)).toBeLessThan(.0001);
        expect(Math.abs(foot.getRotation().dot(rot))).toBeCloseTo(1,4);
        expect(shin.getPosition().x).toBeLessThan(thigh.getPosition().x-.15);
    }
});

it.each([
    [90, .388, .587, .0935, .20],
    [-90, -.378, .377, -.0935, .32],
    [-70, -.189, .299, -.299, .32],
    [-100, -.315, .9915, -.289, 0],
])('brings the short arm to the grip at %i degrees without moving the soles', (yaw,x,y,z,depth) => {
    // Local positions in metres from the beginning of Skywright's idle take.
    const child=new Entity('child');
    app.root.addChild(child);
    child.setEulerAngles(0,yaw,0);
    const joint=(parent:Entity, name:string, x:number, y:number, z:number)=>{
        const node=new Entity(name);
        parent.addChild(node);
        node.setLocalPosition(x,y,z);
        return node;
    };
    const hip=joint(child,'Hip',.036,.594,-.007);
    const waist=joint(hip,'Waist',-.001,.051,-.002);
    const arm=joint(waist,'R_Upperarm',-.087,.192,-.031);
    const fore=joint(arm,'R_Forearm',-.073,-.121,-.013);
    const palm=joint(fore,'R_PalmSocket',-.056,-.137,.048);
    const feet=['L','R'].map((side,i)=>{
        const leg=joint(hip,side+'_Thigh',i?-.09:.09,0,0);
        const knee=joint(leg,side+'_Shin',0,-.25,.055);
        const foot=joint(knee,side+'_Foot',0,-.26,-.055);
        return {foot,old:foot.getPosition().clone()};
    });
    const original=arm.getPosition().clone();
    const goal=new Vec3(x,y,z);
    const length=arm.getPosition().distance(fore.getPosition())+fore.getPosition().distance(palm.getPosition());
    expect(original.distance(goal)).toBeGreaterThan(length);
    expect(plantAndReach(child,'R',goal,depth)).toBeLessThan(.001);
    expect(palm.getPosition().distance(goal)).toBeLessThan(.001);
    expect(original.y-arm.getPosition().y).toBeLessThanOrEqual(.32001);
    for (const {foot,old} of feet) expect(foot.getPosition().distance(old)).toBeLessThan(.0001);
    expect(arm.getPosition().distance(fore.getPosition())+fore.getPosition().distance(palm.getPosition())).toBeCloseTo(length,5);
});

// Read the same skeleton the morning scene uses. Keep the original scale,
// ancestor rotations and left/right asymmetry of the idle take. No GPU or
// built dist/ is needed to measure the glove against the actual work points.
async function idleChild() {
    const { NodeIO } = await import('@gltf-transform/core');
    const { existsSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const { homedir } = await import('node:os');
    const lock = await import('../../engine-tests/walkin-device/library.lock.json');
    const entry = lock.default.entries['aw-skywright'].files[0];
    const registry = process.env.AW_STUDIO_LIBRARY ?? resolve(homedir(),'Code/nerdy-games/library');
    const file = [
        resolve('engine-tests/greybox',entry.path),
        resolve('node_modules/.cache/morning',entry.path),
        resolve(registry,'..',entry.from.slice('studio:'.length)),
    ].find(existsSync);
    if (!file) throw Error('Restore the locked Skywright game file');
    const root = (await new NodeIO().read(file)).getRoot();
    const player = new Entity('Skywright'), body = new Entity('body');
    app.root.addChild(player);
    player.addChild(body);
    body.setLocalEulerAngles(0,-90,0);
    const nodes = root.listNodes();
    const bones = new Map(nodes.map(n=>[n,new Entity(n.getName())]));
    for (const [node,bone] of bones) {
        const parent = node.getParentNode();
        (parent ? bones.get(parent)! : body).addChild(bone);
        bone.setLocalPosition(...node.getTranslation());
        bone.setLocalRotation(...node.getRotation());
        bone.setLocalScale(...node.getScale());
    }
    const idle = root.listAnimations().find(a=>a.getName()==='idle')!.listChannels();
    function sample(frame: number) {
        for (const c of idle) {
            const bone = bones.get(c.getTargetNode()!)!;
            const keys = c.getSampler()!.getOutput()!;
            const v = keys.getElement(Math.min(frame,keys.getCount()-1),[] as number[]);
            if (c.getTargetPath()==='rotation') bone.setLocalRotation(v[0],v[1],v[2],v[3]);
            if (c.getTargetPath()==='translation') {
                if (bone.name==='Hip') {
                    const origin = keys.getElement(0,[]);
                    v[0]-=origin[0]; v[2]-=origin[2];
                }
                bone.setLocalPosition(v[0],v[1],v[2]);
            }
            if (c.getTargetPath()==='scale') bone.setLocalScale(v[0],v[1],v[2]);
        }
    }
    return { player, sample };
}

it('keeps each glove on the carrier or wood through the FIX3 stops and both return strokes', async () => {
    const { directCast } = await import('../../src/game/morning/windmill-parts.ts');
    const { player,sample } = await idleChild();
    const host = { player,mara:new Entity('Mara') } as MillHost;
    app.root.addChild(host.mara);
    const marks = new Map<string,Vec3>();
    const cast = directCast(host,name=>marks.get(name)?.clone());
    const s = newMill(41);
    s.lines=[];
    const position = (name:string)=>player.findByName(name)!.getPosition().clone();
    for (const phase of ['basket','raise','insert','return'] as const) {
        s.phase=phase;
        const loading = phase==='basket';
        const actions = loading ? ['load'] as const : ['pullCarrier','unload','parkCarrier'] as const;
        for (const action of actions) {
            const handle = action==='pullCarrier' || action==='parkCarrier';
            const hand = handle ? 'L' : 'R';
            const opening = handle ? .20 : .39;
            const closing = handle ? .80 : .61;
            player.setPosition(loading?-95.583:-94.187,loading?12.1:18,loading?-49.2135:handle?-48.7835:-49.0265);
            player.setEulerAngles(0,loading?90:-90,0);
            for (let i=-1;i<=21;i++) {
                const progress=i<0?.1:i>20?.9:opening+(closing-opening)*i/20;
                const t=handle ? Math.max(0,Math.min(1,i/20)) : Math.max(0,Math.min(1,(progress-.40)/.20));
                const stroke=t*t*(3-2*t);
                const shift=action==='parkCarrier'?1-stroke:stroke;
                const lift=phase==='raise' || phase==='insert'?stroke:1-stroke;
                const goal=handle ? new Vec3(-94.496,18.440+.630*shift,-48.69)
                    : new Vec3(loading?-95.195:-94.565,(loading?12.687:18.377)+.08*lift,-49.12);
                marks.clear();
                marks.set(handle?'carrierGrip':phase==='insert'?'sling':'cargoGrip',goal);
                host.clearPose?.();
                sample((i+1)*3);
                const label=phase+' '+action+' '+progress;
                const left=position('L_Foot'), right=position('R_Foot');
                const arm=()=>position(hand+'_Upperarm'), elbow=()=>position(hand+'_Forearm');
                const palm=()=>position(hand+'_PalmSocket');
                const length=()=>arm().distance(elbow())+elbow().distance(palm());
                const oldLength=length(), height=arm().y, resting=palm();
                const gap=cast(s,1/30,true,{action,progress});
                if (i>=0 && i<=20) {
                    expect(gap,label).toBeLessThan(.001);
                    expect(palm().distance(goal),label).toBeLessThan(.001);
                } else {
                    expect(gap,label).toBeUndefined();
                    expect(palm().distance(goal),label).toBeGreaterThan(.01);
                    expect(palm().distance(goal),label).toBeLessThan(resting.distance(goal));
                }
                expect(height-arm().y,label).toBeLessThanOrEqual(.3201);
                expect(position('L_Foot').distance(left),label).toBeLessThan(.0001);
                expect(position('R_Foot').distance(right),label).toBeLessThan(.0001);
                expect(length(),label).toBeCloseTo(oldLength,4);
                host.clearPose?.();
                expect(palm().distance(resting),label).toBeLessThan(.0001);
            }
        }
    }
});
