// The shell's own stand-in place: a plain 3D view (sky colour, light, a grey ground and a block), so the
// shell can be played and checked before any of the game's places exist. Copy A puts its roost in place
// of it (src/game/index.ts). Nothing here is the game's look.
import { Color, Entity, StandardMaterial, type AppBase } from 'playcanvas';

export interface ShellView {
    readonly root: Entity;
    readonly materials: readonly StandardMaterial[];
    destroy(): void;
}

function material(r: number, g: number, b: number): StandardMaterial {
    const m = new StandardMaterial();
    m.diffuse = new Color(r, g, b);
    m.gloss = 0.2;
    m.update();
    return m;
}

export function makeShellView(app: AppBase): ShellView {
    const root = new Entity('aw-shell-view');
    const ground = material(0.42, 0.45, 0.4);
    const block = material(0.72, 0.56, 0.32);
    const floor = new Entity('aw-shell-ground');
    floor.addComponent('render', { type: 'plane', material: ground });
    floor.setLocalScale(24, 1, 24);
    const box = new Entity('aw-shell-block');
    box.addComponent('render', { type: 'box', material: block });
    box.setLocalPosition(0, 0.5, 0);
    const sun = new Entity('aw-shell-sun');
    sun.addComponent('light', { type: 'directional', color: new Color(1, 0.96, 0.9), intensity: 1.6 });
    sun.setLocalEulerAngles(50, 30, 0);
    root.addChild(floor);
    root.addChild(box);
    root.addChild(sun);
    app.root.addChild(root);
    return {
        root,
        materials: [ground, block],
        destroy() {
            root.destroy();
            ground.destroy();
            block.destroy();
        }
    };
}
