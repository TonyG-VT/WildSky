import { SHADERLANGUAGE_WGSL, StandardMaterial } from 'playcanvas';
import { describe, expect, it } from 'vitest';
import { DaylitMaterials, leafSunShader } from '../../src/world/sky/material-light.ts';
import { DAWN_AIR, DAY_AIR, mixAir } from '../../src/world/sky/look.ts';

function material(name: string): StandardMaterial {
    const m = new StandardMaterial();
    m.name = name;
    return m;
}

const sun = leafSunShader('dLightDirNormW = uniform.light{i}_direction;');

describe('light on the town materials', () => {
    it('keeps the morning unchanged and blends both responses between evening looks', () => {
        const gold = { ...DAY_AIR, leafSun: 0.8 };
        const dusk = { ...DAY_AIR, windowGlow: 1.4 };
        expect(mixAir(DAWN_AIR, DAY_AIR, 0.5)).not.toHaveProperty('leafSun');
        expect(mixAir(DAWN_AIR, DAY_AIR, 0.5)).not.toHaveProperty('windowGlow');
        expect(mixAir(gold, dusk, 0.5)).toMatchObject({ leafSun: 0.4, windowGlow: 0.7 });
    });

    it('adds directional sunlight only on a swaying crown and restores its authored response at dusk', () => {
        const light = new DaylitMaterials(sun);
        const leaf = material('greybox.tree.sway-orchard');
        leaf.glossInvert = true;
        leaf.gloss = 0.9;
        const trunk = material('greybox.trunk.sway-orchard');
        trunk.gloss = 0.35;
        light.apply({ leafSun: 0.85 });
        light.add(leaf);
        light.add(trunk);
        light.add(leaf);
        expect(leaf.getParameter('aw_leafSun')).toMatchObject({ data: 0.55 * 0.85 });
        expect(trunk.getParameter('aw_leafSun')).toBeUndefined();
        expect(leaf.gloss).toBe(0.9);
        expect(trunk.gloss).toBe(0.35);
        expect(leaf.emissive.r).toBe(0);
        light.apply({ windowGlow: 1.35 });
        expect(leaf.getParameter('aw_leafSun')).toMatchObject({ data: 0 });
        expect(leaf.gloss).toBe(0.9);
    });

    it('lights real fixtures and stand-in panes, preserves map colours and restores both fixture types', () => {
        const light = new DaylitMaterials(sun);
        const lamp = material('AW_WindowGlow_lantern');
        lamp.emissive.set(1, 0.8, 0.4);
        lamp.emissiveIntensity = 1.1;
        const pane = material('greybox.window');
        pane.diffuse.set(1, 0.9, 0.7);
        const ink = material('AW_WindowGlow_map_ink');
        ink.emissiveIntensity = 0.6;
        for (const m of [lamp, pane, ink]) light.add(m);
        light.apply({ windowGlow: 1.35 });
        expect(lamp.emissiveIntensity).toBeCloseTo(1.1 * 2.35);
        expect(lamp.emissive.g).toBe(0.8);
        expect(pane.emissive.equals(pane.diffuse)).toBe(true);
        expect(pane.emissiveIntensity).toBe(1.35);
        expect(ink.emissiveIntensity).toBe(0.6);
        light.apply({});
        expect(lamp.emissiveIntensity).toBe(1.1);
        expect(pane.emissiveIntensity).toBe(1);
        expect(pane.emissive.r).toBe(0);
    });
});

it('warms the released window surfaces and leaves the opaque house material and plant breeze alone', () => {
    const light = new DaylitMaterials(sun);
    const room = material('AWH_game_room-flatShaded'), lantern = material('AWH_game_lamp');
    room.emissiveVertexColor = true;
    room.emissive.set(1, 1, 1);
    const wall = material('AWH_game_opaque'), mill = material('wm_glass'), shop = material('AWB_shopglass');
    shop.opacity = 0.38;
    const crown = material('AWP_Leaf.plants-leaf');
    const chunks = crown.getShaderChunks(SHADERLANGUAGE_WGSL);
    chunks.set('transformVS', '// existing plant breeze');
    for (const m of [room, lantern, wall, mill, shop, crown]) light.add(m);
    light.apply({ leafSun: 0.8 });
    expect(crown.getParameter('aw_leafSun')).toMatchObject({ data: 0.55 * 0.8 });
    expect(chunks.get('transformVS')).toBe('// existing plant breeze');
    light.apply({ windowGlow: 0.00001 });
    expect(room.emissive.b).toBeCloseTo(1, 4);
    expect(room.emissiveIntensity).toBeCloseTo(1, 4);
    light.apply({ windowGlow: 1.35 });
    expect(room.emissiveVertexColor).toBe(true);
    expect(room.emissiveIntensity).toBe(6);
    expect(room.emissive.b).toBeCloseTo(0.67);
    expect(lantern.emissiveIntensity).toBeCloseTo(2.35);
    expect(wall.emissiveIntensity).toBe(1);
    expect(mill.emissive.r).toBeGreaterThan(mill.emissive.b);
    expect(shop.opacity).toBe(0.38);
    expect(shop.emissive.r).toBe(0);
    light.apply({});
    expect(mill.emissive.r).toBe(0);
    expect(room.emissiveIntensity).toBe(1);
    expect(room.emissive.b).toBe(1);
    expect(shop.emissive.r).toBe(0);
});
