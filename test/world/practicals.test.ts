import { AppBase, AppOptions, Entity, LightComponentSystem, Mesh, MeshInstance, NullGraphicsDevice, RenderComponentSystem, StandardMaterial } from 'playcanvas';
import { expect, it } from 'vitest';
import { DAWN_AIR, DAY_AIR, mixAir } from '../../src/world/sky/look.ts';
import { DaylitMaterials } from '../../src/world/sky/material-light.ts';
import { PracticalLights } from '../../src/world/sky/practicals.ts';

it('keeps a late-loaded light on its transformed fixture and removes it in daylight', () => {
    const device = new NullGraphicsDevice();
    const app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [LightComponentSystem, RenderComponentSystem];
    app.init(options);
    const lights = new PracticalLights();
    try {
        const wall = new Entity('house.01.window.left');
        app.root.addChild(wall);
        wall.setLocalPosition(10, 3, 2);
        wall.setLocalEulerAngles(0, 90, 0);
        wall.addComponent('render', { type: 'box' });
        lights.set(0.26);
        lights.add(wall.render!);
        lights.add(wall.render!);
        expect(wall.children).toHaveLength(1);
        const source = wall.children[0] as Entity;
        expect(source.light?.castShadows).toBe(false);
        expect(source.light?.range).toBe(3.8);
        expect(source.getLocalPosition().z).toBeCloseTo(0.22);
        wall.setLocalScale(2, 2, 2);
        expect(source.getPosition().x).toBeCloseTo(10.44);
        const bright = source.light!.intensity;
        const dusk = { ...DAY_AIR, practicalGlow: 0.26 };
        const half = mixAir(dusk, DAWN_AIR, 0.5);
        expect(half.practicalGlow).toBe(0.13);
        lights.set(half.practicalGlow!);
        expect(source.light!.intensity).toBeLessThan(bright);
        lights.set(mixAir(dusk, DAWN_AIR, 1).practicalGlow ?? 0);
        expect(wall.children).toHaveLength(0);
        lights.set(0.26);
        expect(wall.children).toHaveLength(1);
        wall.destroy();
        const replacement = new Entity('house.01.window.left');
        app.root.addChild(replacement);
        replacement.addComponent('render', { type: 'box' });
        lights.add(replacement.render!);
        expect(replacement.children).toHaveLength(1);
        lights.destroy();
        expect(replacement.children).toHaveLength(0);
    } finally {
        lights.destroy();
        app.destroy();
    }
});

it('mounts each rebuilt outdoor lantern on its own glass, skipping interior room lamps and hidden comparisons', () => {
    const device = new NullGraphicsDevice();
    const app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [LightComponentSystem, RenderComponentSystem];
    app.init(options);
    const lights = new PracticalLights();
    try {
        const house = new Entity('house.01_lamp');
        app.root.addChild(house);
        house.setLocalPosition(8, 1, 0);
        const packed = new Entity('node0');
        house.addChild(packed);
        packed.setLocalScale(0.001, 0.001, 0.001);
        const mesh = new Mesh(device);
        // Two 22 cm exterior lanterns separated by four metres, and one 12 cm room bulb.
        // Splitting a shared edge into duplicate vertices emulates glTF normal/UV seams.
        mesh.setPositions([0,0,0, 50,220,0, 50,0,0, 50,220,0, 0,0,0, 0,220,0,
            4000,0,0, 4050,220,0, 4050,0,0, 2000,0,0, 2050,120,0, 2050,0,0]);
        mesh.setIndices([0,1,2, 3,4,5, 6,7,8, 9,10,11]);
        mesh.update();
        const glass = new StandardMaterial();
        glass.name = 'AWH_game_lamp';
        packed.addComponent('render', { meshInstances: [new MeshInstance(mesh, glass, packed)] });
        packed.render!.enabled = false;
        lights.set(0.26);
        lights.add(packed.render!);
        expect(packed.children).toHaveLength(0);
        packed.render!.enabled = true;
        lights.add(packed.render!);
        lights.add(packed.render!);
        expect(packed.children).toHaveLength(2);
        const [first, second] = packed.children;
        expect(first!.getPosition().x).toBeCloseTo(8.025);
        expect(second!.getPosition().x).toBeCloseTo(12.025);
        expect(first!.getPosition().y).toBeCloseTo(1.110);
        lights.set(0);
        expect(packed.children).toHaveLength(0);
    } finally {
        lights.destroy();
        app.destroy();
    }
});

it('restores a cached room material after its last display closes at dusk', () => {
    const device = new NullGraphicsDevice();
    const app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [RenderComponentSystem];
    app.init(options);
    const light = new DaylitMaterials('');
    try {
        const room = new StandardMaterial();
        room.name = 'AWH_game_room-flatShaded';
        room.emissive.set(1, 1, 1);
        function display(): Entity {
            const entity = new Entity('room');
            app.root.addChild(entity);
            entity.addComponent('render', { type: 'box', material: room });
            light.addModel(entity);
            return entity;
        }
        const a = display(), b = display();
        light.apply({ windowGlow: 1.35 });
        a.destroy();
        expect(room.emissiveIntensity).toBe(6);
        b.destroy();
        expect(room.emissiveIntensity).toBe(1);
        expect(room.emissive.b).toBe(1);
        display();
        expect(room.emissiveIntensity).toBe(6);
        light.apply({});
        expect(room.emissiveIntensity).toBe(1);
        expect(room.emissive.b).toBe(1);
    } finally {
        light.destroy();
        app.destroy();
    }
});
