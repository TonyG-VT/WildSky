import { SHADERLANGUAGE_WGSL, StandardMaterial, Color, Entity, type EventHandle, type Material, MeshInstance, type RenderComponent } from 'playcanvas';
import { glassBounds } from './fixture-geometry.ts';
import { houseEmitter, PracticalLights } from './practicals.ts';
import type { DayMaterialLight } from './look.ts';

// The builder also uses "WindowGlow" on maps, paper and rocks. Only fixtures belong here.
const fixtures = new Set([
    'AW_Flame_Lantern_wayin', 'AW_Halo_Lantern_wayin', 'AW_WindowGlow_Lantern_wayin',
    'AW_WindowGlow_Lantern_square', 'AW_WindowGlow_Lamp_bakery', 'AW_WindowGlow_clock_tower',
    'AW_WindowGlow_clock_tower_room', 'AW_WindowGlow_far', 'AW_WindowGlow_house',
    'AW_WindowGlow_lantern', 'AW_WindowGlow_room', 'lamp_glass', 'win_lit', 'AWH_game_lamp'
]);

// Warm light behind glazing. The bakery bread window keeps its transparency, including the bread display.
const warmWindow = new Color(1, 0.78, 0.51);
const roomLight = new Color(1, 0.84, 0.67);
const paintedRoom = (name: string): boolean => /^AW22_physical_room(?:_\d+_originalUV)?$/.test(name);
const houseRoom = (name: string): boolean => name === 'AWH_game_room' || name === 'AWH_game_room-flatShaded' || paintedRoom(name);
const glassGlow = new Map([['wm_glass', 0.9], ['AWB_shopglass', 0.52], ['AWB_glass', 12]]);

/** Adjust only the sun seen by the leaves; the engine still applies incidence and casts its own shadows. */
export function leafSunShader(light: string): string {
    const source = 'dLightDirNormW = uniform.light{i}_direction;';
    if (!light.includes(source)) throw new Error('leaf sun: the directional light shader has changed');
    // The engine includes this chunk once per light, but the leaf uniform is shared by all of them.
    const declare = `#ifndef AW_LEAF_SUN
#define AW_LEAF_SUN
uniform aw_leafSun: f32;
#endif
`;
    return declare + light.replace(source, `${source}\n        lightColor = lightColor * (1.0 + uniform.aw_leafSun);`);
}

/** Tracks the few shared leaf and fixture materials when the art arrives. A held time costs no writes. */
export class DaylitMaterials {
    private readonly leaves = new Set<StandardMaterial>();
    private readonly lamps = new Map<StandardMaterial, number>();
    private readonly windowPanes = new Map<StandardMaterial, Color>();
    private readonly registered = new Map<Entity, { materials: Set<StandardMaterial>; removed: EventHandle }>();
    private readonly roomTint = new Color();
    private readonly owners = new Map<StandardMaterial, number>();
    private readonly practicals = new PracticalLights();
    private leafSun = 0;
    private windowGlow = 0;

    constructor(private readonly leafShader: string, private readonly tether?: Material) {}

    addModel(model: Entity): void {
        for (const render of model.findComponents('render') as RenderComponent[]) {
            if (!render.enabled) continue;
            this.practicals.add(render);
            for (const instance of render.meshInstances) this.register(render.entity, instance);
        }
    }

    private register(entity: Entity, instance: MeshInstance): void {
        const m = instance.material;
        if (!(m instanceof StandardMaterial)) return;
        // Spring tree v4 carries its knot, tether and seven stationary beads in a single primitive.
        if (m.name === 'AWST_GoldenThread' && this.tether) {
            if (!instance.mesh) return;
            instance.material = this.tether;
            // A single soft fringe on the same mesh. The child follows the tie and goes away with it.
            const fringe = new Entity('aw-tether-glow');
            fringe.addComponent('render', { layers: entity.render!.layers, castShadows: false, receiveShadows: false });
            const glow = new MeshInstance(instance.mesh, this.tether, fringe);
            glow.setParameter('aw_fringe', 1);
            fringe.render!.meshInstances = [glow];
            entity.addChild(fringe);
            return;
        }
        let owner = this.registered.get(entity);
        if (owner?.materials.has(m)) return;
        if (m.name === 'AWB_glass' && !this.lamps.has(m)) {
            // One glass primitive contains two windows, one porch lantern, and a pastry cloche.
            // Mask the cloche in mesh space so moving or turning the bakery keeps the glass aligned.
            const mesh = instance.mesh;
            if (!mesh) return;
            const scale = instance.node.getWorldTransform().getScale();
            const cloche = glassBounds(mesh).find(box => {
                const width = 2 * box.halfExtents.x * scale.x, depth = 2 * box.halfExtents.z * scale.z;
                return width > 0.30 && width < 0.40 && depth > 0.30 && depth < 0.40;
            });
            if (!cloche) return;
            const chunks = m.getShaderChunks(SHADERLANGUAGE_WGSL);
            chunks.set('litUserDeclarationVS', 'varying awLitGlass: f32;\nuniform aw_cloche: vec4f;\n');
            chunks.set('litUserMainEndVS', 'output.awLitGlass = step(uniform.aw_cloche.w, distance(vertex_position.xyz, uniform.aw_cloche.xyz));');
            chunks.set('emissivePS', `varying awLitGlass: f32;
uniform material_emissive: vec3f;
uniform material_emissiveIntensity: f32;
fn getEmission() { dEmission = uniform.material_emissive * uniform.material_emissiveIntensity * awLitGlass; }`);
            const c = cloche.center;
            m.setParameter('aw_cloche', [c.x, c.y, c.z, cloche.halfExtents.length() * 1.01]);
            m.shaderChunksVersion = '2.24';
        }
        this.add(m);
        if (!this.leaves.has(m) && !this.lamps.has(m)) return;
        if (!owner) {
            const materials = new Set<StandardMaterial>();
            const removed = entity.once('destroy', () => {
                for (const material of materials) {
                    const remaining = this.owners.get(material)! - 1;
                    if (remaining > 0) { this.owners.set(material, remaining); continue; }
                    this.owners.delete(material);
                    if (this.leaves.delete(material)) material.setParameter('aw_leafSun', 0);
                    const strength = this.lamps.get(material);
                    if (strength !== undefined) this.lightLamp(material, strength, 0);
                    this.lamps.delete(material);
                    this.windowPanes.delete(material);
                }
                this.registered.delete(entity);
            });
            owner = { materials, removed };
            this.registered.set(entity, owner);
        }
        owner.materials.add(m);
        this.owners.set(m, (this.owners.get(m) ?? 0) + 1);
    }

    add(material: Material | null): void {
        if (!(material instanceof StandardMaterial)) return;
        const name = material.name;
        const spring = name === 'AWST_BarkAndLeaf';
        const leaf = spring || /^(AWP_Leaf|AWP_WallLeaf)(?:\.\d{3})?(?:\.plants-[a-z]+)?$/.test(name) || /^greybox\.tree(?:\.sway-(?:tree|orchard))?$/.test(name);
        if (leaf) {
            if (this.leaves.has(material)) return;
            this.leaves.add(material);
            const chunks = material.getShaderChunks(SHADERLANGUAGE_WGSL);
            let sun = this.leafShader;
            if (spring) {
                // The spring atlas stores bark on the left and leaf blades on the right.
                // The tiny white pigment swatch at U=.99 is also used on non-leaf geometry.
                chunks.set('litUserDeclarationVS', 'varying awSpringLeaf: f32;');
                chunks.set('litUserMainEndVS', `#ifdef UV0
    output.awSpringLeaf = select(0.0, 1.0, vertex_texCoord0.x > 0.50 && vertex_texCoord0.x < 0.989);
#else
    output.awSpringLeaf = 0.0;
#endif
`);
                sun = sun.replace('uniform aw_leafSun: f32;', 'uniform aw_leafSun: f32;\nvarying awSpringLeaf: f32;')
                    .replace('1.0 + uniform.aw_leafSun', '1.0 + uniform.aw_leafSun * awSpringLeaf');
            }
            chunks.set('lightFunctionLightPS', sun);
            material.shaderChunksVersion = '2.24';
            material.setParameter('aw_leafSun', 0.55 * this.leafSun);
            material.update();
        } else if (name === 'greybox.window' || fixtures.has(name) || houseEmitter(name) || glassGlow.has(name) || houseRoom(name)) {
            if (this.lamps.has(material)) return;
            // The stand-in panes have only an authored warm diffuse colour. The built town has real emitters.
            if (name === 'greybox.window' || glassGlow.has(name) || houseRoom(name)) this.windowPanes.set(material, material.emissive.clone());
            const strength = material.emissiveIntensity;
            this.lamps.set(material, strength);
            if (this.windowGlow > 0) this.lightLamp(material, strength);
        }
    }

    apply({ leafSun = 0, windowGlow = 0, practicalGlow = 0 }: DayMaterialLight): void {
        this.practicals.set(practicalGlow);
        if (this.leafSun !== leafSun) {
            this.leafSun = leafSun;
            for (const material of this.leaves) material.setParameter('aw_leafSun', 0.55 * leafSun);
        }
        if (this.windowGlow !== windowGlow) {
            this.windowGlow = windowGlow;
            for (const [material, strength] of this.lamps) this.lightLamp(material, strength);
        }
    }

    destroy(): void {
        this.apply({});
        this.practicals.destroy();
        for (const owner of this.registered.values()) owner.removed.off();
        this.registered.clear();
        this.owners.clear();
        this.lamps.clear();
        this.leaves.clear();
        this.windowPanes.clear();
    }

    private lightLamp(material: StandardMaterial, strength: number, glow = this.windowGlow): void {
        const unlitPane = this.windowPanes.get(material);
        if (unlitPane && houseRoom(material.name)) {
            // v24 stores room detail in the diffuse atlas. Keep it visible through the warm tint.
            if (paintedRoom(material.name)) {
                material.emissiveMap = glow > 0 ? material.diffuseMap : null;
                material.emissiveMapUv = material.diffuseMapUv;
                material.emissiveMapTiling = material.diffuseMapTiling;
                material.emissiveMapOffset = material.diffuseMapOffset;
            }
            const evening = Math.min(1, glow / 1.35);
            material.emissive = this.roomTint.lerp(unlitPane, roomLight, evening);
            material.emissiveIntensity = strength * (1 + 5 * evening);
        } else if (unlitPane && glow > 0) {
            const gain = glassGlow.get(material.name);
            material.emissive = gain === undefined ? material.diffuse : warmWindow;
            material.emissiveIntensity = glow * (gain ?? 1);
        } else {
            if (unlitPane) material.emissive = unlitPane;
            material.emissiveIntensity = strength * (1 + glow);
        }
        material.update();
    }
}
