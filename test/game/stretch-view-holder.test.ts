import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { askSight, soleHolder, takeSight } from '../../src/game/stretch-camera.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const places = /\b\w*(?:cam|lens)\w*\s*\.\s*(?:setPosition|setLocalPosition|lookAt|setRotation|setLocalRotation|setEulerAngles|setLocalEulerAngles|translate|translateLocal|rotate|rotateLocal)\s*\(/gi;

class Lens {
    at = [0,0,0];
    aim = [0,0,-1];
    setPosition(x: number, y: number, z: number) { this.at = [x,y,z]; }
    lookAt(x: number, y: number, z: number) { this.setRotation(x,y,z); }
    setRotation(x: number, y: number, z: number) { this.aim = [x,y,z]; }
}

it('refuses and counts anything but the owner between its placement and the drawn picture', () => {
    const lens = new Lens();
    const hold = soleHolder(lens);
    hold.place(() => { lens.setPosition(1,2,3); lens.lookAt(4,5,6); });
    expect(lens).toMatchObject({ at:[1,2,3], aim:[4,5,6] });
    // The caption card used to do exactly this after the stage, on every frame of a line.
    lens.setPosition(9,9,9);
    lens.lookAt(8,8,8);
    lens.setRotation(7,7,7);
    expect(lens).toMatchObject({ at:[1,2,3], aim:[4,5,6] });
    expect(hold.state()).toEqual({ refused:3, last:'setRotation' });
    hold.place(() => lens.setPosition(2,2,2));
    expect(lens.at).toEqual([2,2,2]);
    expect(hold.state().refused).toBe(3);
});

it('lets another mode use the lens between pictures and after the stage lets go', () => {
    const lens = new Lens();
    const hold = soleHolder(lens);
    hold.place(() => lens.setPosition(1,1,1));
    hold.drawn();
    lens.setPosition(5,5,5);
    expect(lens.at).toEqual([5,5,5]);
    hold.place(() => lens.setPosition(1,1,1));
    hold.release();
    lens.lookAt(3,3,3);
    expect(lens.aim).toEqual([3,3,3]);
    expect(Object.keys(lens)).toEqual(['at','aim']);
    expect(hold.state().refused).toBe(0);
});

it('keeps one ask from the caption card until the stage reads it', () => {
    const lens = {};
    expect(takeSight(lens)).toBeUndefined();
    askSight(lens,{ name:'clock', at:[1,2,3], radius:1.2 });
    askSight(lens,{ name:'windmill', at:[4,5,6], radius:5 });
    expect(takeSight(lens)).toEqual({ name:'windmill', at:[4,5,6], radius:5 });
    expect(takeSight(lens)).toBeUndefined();
    askSight(lens,{ name:'clock', at:[1,2,3], radius:1.2 });
    askSight(lens,null);
    expect(takeSight(lens)).toBeUndefined();
});

// The flips at Orin came from the caption card moving the lens after the
// stage had placed it. Everything that runs with the stretch stage is
// listed here by folder, so a new file is covered without being named.
it('has no code outside the stage that places the lens during the stretch', () => {
    const files = [
        ...readdirSync(join(root,'src/game')).filter(f => /^stretch-.*\.ts$/.test(f)).map(f => 'src/game/'+f),
        ...readdirSync(join(root,'src/direction')).filter(f =>
            /^(stretch-.*|browser|play|runner|way-on|bindings|timing|standins)\.ts$/.test(f)).map(f => 'src/direction/'+f),
        ...readdirSync(join(root,'src/actors/tassel')).filter(f => f.endsWith('.ts')).map(f => 'src/actors/tassel/'+f),
        'src/parts/ferry/walk.ts', 'src/parts/ferry/actors.ts', 'src/parts/ferry/clouds.ts'
    ];
    expect(files).toContain('src/direction/stretch-ui.ts');
    expect(files).toContain('src/game/stretch-tassel.ts');
    for (const file of files) {
        const text = readFileSync(join(root,file),'utf8');
        const found = text.match(places) ?? [];
        if (file !== 'src/game/stretch-stage.ts') {
            expect(found, file).toEqual([]);
            continue;
        }
        // The stage has one placement, inside its hold on the lens.
        expect(found.map(call => call.replace(/\s/g,''))).toEqual(['camera.setPosition(','camera.lookAt(']);
        const held = text.slice(text.indexOf('hold.place(() => {'));
        expect(held.slice(0,held.indexOf('});'))).toContain('camera.setPosition(toWorld(view.eye));');
        expect(held.slice(0,held.indexOf('});'))).toContain('camera.lookAt(toWorld(view.aim));');
    }
});

it('notices the old caption-card code if it comes back', () => {
    const old = 'camEntity.setPosition(framed.eye[0], framed.eye[1], framed.eye[2]);\n' +
        'camEntity.lookAt(framed.aim[0], framed.aim[1], framed.aim[2]);';
    expect(old.match(places)).toHaveLength(2);
    expect('shell.stage.camera .lookAt (0,0,0)'.match(places)).toHaveLength(1);
    expect('const look = { eye, aim }; lensState.shot; camera.getPosition()'.match(places)).toBeNull();
});

// "And that's Mara's windmill, up top": the stage used to turn the
// sheet's shot toward the mill in the world, which left Gale and the
// boy out of the picture. A shot the sheet composes is what shows.
it('never re-aims a sheet shot at a place a line names', () => {
    const text = readFileSync(join(root,'src/game/stretch-stage.ts'),'utf8');
    const from = text.indexOf('let destination: View');
    const to = text.indexOf('const desired = arc(',from);
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    const choosing = text.slice(from,to);
    expect(choosing).not.toMatch(/namedPlace|worldMark|cloudOnCourse|windAhead/);
    expect(choosing.match(/destination = /g) ?? []).toHaveLength(1);
});
