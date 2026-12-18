import { expect, it } from 'vitest';
import { signPosition, signProp } from '../../src/direction/stretch-signs.ts';

const project = (x: number,y: number,w=1) => signPosition(x,y,w,1920,1080,160,80);

it('tracks the actual grip, switching sides to leave it uncovered', () => {
    expect(project(0,0)).toEqual({left:1060,top:540,angle:null});
    expect(project(.85,.5)).toEqual({left:1676,top:270,angle:null});
    expect(project(.5,-.5,2)).toEqual({left:1300,top:675,angle:null});
});

it('stays on the nearest edge when turning past the grip, including behind the camera', () => {
    for (const depth of [1,.01,0,-.01,-1]) {
        expect(project(-2,0,depth).left).toBeCloseTo(92);
        expect(project(2,0,depth).left).toBeCloseTo(1828);
        expect(project(0,2,depth).top).toBeCloseTo(52);
        expect(project(0,-2,depth).top).toBeCloseTo(1028);
        expect(project(2,1,depth).top).toBeCloseTo(295.875);
    }
    expect(project(0,0,-1)).toEqual({left:960,top:1028,angle:Math.PI/2});
});

it('uses the local instrument for every contact including shared Pull and Pull again', () => {
    for (const id of ['pull','pullAgain']) {
        expect(signProp('horn',id)).toBe('horn.pull');
        expect(signProp('early-horn',id)).toBe('horn.pull');
        expect(signProp('bell',id)).toBe('rope');
    }
    for (const id of ['takeRope','takeRopeEarly']) expect(signProp('bell',id)).toBe('rope');
    for (const id of ['done','doneTooFew','doneTooMany']) expect(signProp('bell',id)).toBe('Count strokes');
});
