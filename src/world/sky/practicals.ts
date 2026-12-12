import { Color, Entity, LIGHTFALLOFF_INVERSESQUARED, type BoundingBox, type EventHandle, type MeshInstance, type RenderComponent } from 'playcanvas';
import { glassBounds } from './fixture-geometry.ts';
import { engineIntensity } from './look.ts';

type Point = readonly [number, number, number];
type Kind = 'post' | 'porch' | 'window';
interface Mount {
    id: string;
    kind: Kind;
    offset: Point;
}
function mount(id: string, kind: Kind, offset: Point): Mount { return { id, kind, offset }; }

// Offsets in game metres from the mesh's local bounds center to the glass or opening.
// Several lanterns share a single built mesh; its center is not any one of the flames.
const mounts = new Map<string, Mount[]>([
    ['SQ_dressing_glow', [
        mount('nw', 'post', [-13.63446, 0, -11.66287]), mount('ne', 'post', [13.63994, 0, -11.70437]),
        mount('sw', 'post', [-13.63996, 0, 11.67843]), mount('se', 'post', [13.62724, 0, 11.70433])
    ]],
    ['house.01_AW_WindowGlow_lantern', [mount('01', 'porch', [3.06433, -1.41998, 2.78937])]],
    ['house.04_AW_WindowGlow_lantern', [mount('04', 'porch', [-1.52210, -0.18810, 2.15739])]],
    ['house.x03_room_wall', [mount('x03', 'window', [1.09232, 1.79138, 3.35779])]],
    ['house.x06_AW_WindowGlow_lantern', [mount('x06', 'porch', [0.02910, -0.98573, 1.96972])]],
    // The stand-in has four separate bare posts and two of the houses, with glowing window panes.
    ['square.lamp.nw', [mount('nw', 'post', [0.3870, 0.935, 0.3317])]],
    ['square.lamp.ne', [mount('ne', 'post', [-0.3386, 0.935, 0.2902])]],
    ['square.lamp.sw', [mount('sw', 'post', [0.3815, 0.935, -0.3270])]],
    ['square.lamp.se', [mount('se', 'post', [-0.3513, 0.935, -0.3011])]],
    ['house.01.window.left', [mount('01', 'porch', [0, 0, 0.22])]],
    ['house.04.window.left', [mount('04', 'porch', [0.22, 0, 0])]]
]);

const bulbs = {
    post: { watts: 200, range: 5.5 }, porch: { watts: 100, range: 3.8 }, window: { watts: 60, range: 3.2 }
};
// A point source of P watts illuminating a Lambertian surface in Blender produces P / (4π²d²).
// Match at 2 m: the engine's windowed falloff is 16 / (1 + d²).
const wattsToIntensity = 1.25 / (64 * Math.PI * Math.PI);
const bulbColor = new Color(1, 0.54, 0.22).gamma();

interface Source {
    anchor: Entity;
    mount: Mount;
    position: Point;
    light?: Entity;
}

interface Group { sources: Source[]; removed: EventHandle; }

/** Each spill follows a real emitter, including packed meshes with several disjoint lanterns. */
export class PracticalLights {
    private readonly groups = new Map<RenderComponent, Group>();
    private glow = 0;

    add(render: RenderComponent): void {
        if (this.groups.has(render) || !render.enabled) return;
        const sources: Source[] = [];
        const anchor = render.entity;
        for (const instance of render.meshInstances) {
            for (const fixture of builtMounts(instance)) {
                sources.push({ anchor, mount: fixture, position: fixture.offset });
            }
        }
        // The old stand-ins and original unbatched Blender objects have measured mount offsets.
        const legacy = mounts.get(anchor.name);
        if (legacy && !sources.length) {
            const meshes = render.meshInstances.flatMap(instance => instance.mesh ? [instance.mesh] : []);
            if (!meshes.length) return;
            const bounds = meshes[0]!.aabb.clone();
            for (const mesh of meshes.slice(1)) bounds.add(mesh.aabb);
            for (const fixture of legacy) {
                const c = bounds.center, [dx, dy, dz] = fixture.offset;
                sources.push({ anchor, mount: fixture, position: [c.x + dx, c.y + dy, c.z + dz] });
            }
        }
        if (!sources.length) return;
        const removed = anchor.once('destroy', () => this.groups.delete(render));
        this.groups.set(render, { sources, removed });
        if (this.glow > 0) for (const source of sources) this.update(source);
    }

    set(glow: number): void {
        if (this.glow === glow) return;
        this.glow = glow;
        for (const group of this.groups.values()) for (const source of group.sources) this.update(source);
    }

    destroy(): void {
        this.set(0);
        for (const group of this.groups.values()) group.removed.off();
        this.groups.clear();
    }

    private update(source: Source): void {
        if (this.glow <= 0) {
            source.light?.destroy();
            source.light = undefined;
            return;
        }
        const { watts, range } = bulbs[source.mount.kind];
        if (!source.light) {
            const light = new Entity('evening-light.' + source.mount.id);
            light.addComponent('light', { type: 'omni', color: bulbColor, range, castShadows: false,
                falloffMode: LIGHTFALLOFF_INVERSESQUARED });
            source.anchor.addChild(light);
            light.setLocalPosition(...source.position);
            source.light = light;
        }
        source.light.light!.intensity = engineIntensity(watts * wattsToIntensity * this.glow);
    }
}

// v24 packs both room bulbs and 22 cm exterior glass with the surrounding joinery.
export const houseEmitter = (name: string): boolean =>
    /^AW22_(?:house|outbuilding)\.[^.]+_surface_emitting(?:_\d+_originalUV)?$/.test(name);

function builtMounts(instance: MeshInstance): Mount[] {
    const material = instance.material?.name;
    if (!instance.mesh || !material || (!houseEmitter(material) && !['AWH_game_lamp', 'AW_WindowGlow_Lamp_bakery',
        'AWB_glass', 'AW_WindowGlow_Lantern_square', 'AW_Flame_Lantern_wayin'].includes(material))) return [];
    const scale = instance.node.getWorldTransform().getScale();
    const parts = glassBounds(instance.mesh);
    return parts.flatMap((box, index) => {
        const height = 2 * box.halfExtents.y * scale.y;
        // The houses' exterior bracket lantern is 22 cm tall. The 12 cm hanging room bulbs
        // keep their lit glass but a shadow-free exterior spill there would shine through walls.
        if (material === 'AWH_game_lamp' && height < 0.18) return [];
        if (houseEmitter(material)) {
            const width = 2 * box.halfExtents.x * scale.x, depth = 2 * box.halfExtents.z * scale.z;
            // Ten low-tier lanterns have simplified glass, 108 mm deep instead of 144 mm.
            if (Math.abs(height - 0.22) > 0.002 || Math.abs(width - 0.125) > 0.002 ||
                Math.min(Math.abs(depth - 0.144), Math.abs(depth - 0.108)) > 0.002) return [];
        }
        if (material === 'AWB_glass' && !bakeryPorch(box, scale.y)) return [];
        const p = box.center;
        return [mount(material + '.' + index,
            material === 'AW_WindowGlow_Lantern_square' ? 'post' : 'porch', [p.x, p.y, p.z])];
    });
}

/** The bakery porch lamp is a 16 × 22 × 16 cm brass-framed glass fixture. */
function bakeryPorch(box: BoundingBox, scale: number): boolean {
    const h = 2 * box.halfExtents.y * scale;
    return h > 0.20 && h < 0.24;
}
