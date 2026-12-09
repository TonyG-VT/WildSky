import type { ContainerResource, Entity } from 'playcanvas';

type Coordinates = [number, number, number];
type Placement = { id: string; part: string; position: Coordinates; rotation_y?: number };
type Span = { nominal_m: number; start_nodes: string[]; end_nodes: string[] };
type Slat = { nominal_m: number; gate_nodes: string[]; slat: string };

interface ScenePropManifest {
    schema: string;
    job: string;
    props: { id: string; files: { web_glb: string }; extras?: { geometry_id?: string } }[];
    overrides?: { id: string; job: string }[];
}

interface WindmillManifest extends ScenePropManifest {
    version: number;
    placements: Placement[];
    bolt_spans: Record<string, Span>;
    flume_slots: Record<string, Slat>;
    rack: { teaching_stone: string };
}

/** Each file is relative to its own manifest. A declared override wins in either reading order. */
export function indexSceneProps(sources: { url: URL; manifest: ScenePropManifest }[]) {
    const index = new Map<string, { url: URL; geometryId: string; manifest: ScenePropManifest }>();
    for (const { manifest, url } of sources) {
        if (manifest.schema !== 'aetherwild-props-manifest/1') throw new Error('Unknown prop schema ' + manifest.schema);
        for (const prop of manifest.props) {
            const present = index.get(prop.id);
            if (present) {
                const replaces = (owner: ScenePropManifest, job: string) =>
                    owner.overrides?.some(override => override.id === prop.id && override.job === job) ?? false;
                const incomingWins = replaces(manifest, present.manifest.job);
                const presentWins = replaces(present.manifest, manifest.job);
                if (incomingWins === presentWins) throw new Error('Conflicting prop owners for ' + prop.id);
                if (presentWins) continue;
            }
            index.set(prop.id, { url: new URL(prop.files.web_glb, url), geometryId: prop.extras?.geometry_id ?? prop.id, manifest });
        }
    }
    return index;
}

/** Fetch the fixture manifest relative to the morning workshop's existing asset base. */
export async function installWindmillParts(parent: Entity, base: string, containerFor: (url: string) => Promise<ContainerResource>) {
    const url = new URL('windmill-parts/manifest.json', new URL(base, document.baseURI));
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Windmill parts manifest: HTTP ${response.status}`);
    const m: WindmillManifest = await response.json();
    if (m.version !== 1) throw new Error(`Unknown windmill parts manifest version ${m.version}`);

    const sources = new Map<string, ContainerResource>();
    const installed = new Map<string, Entity>();
    try {
        for (const part of indexSceneProps([{ manifest: m, url }]).values()) {
            sources.set(part.geometryId, await containerFor(part.url.href));
        }
        for (const placement of m.placements) {
            const model = sources.get(placement.part);
            if (!model) throw new Error(`Missing windmill part ${placement.part}`);
            const instance = model.instantiateRenderEntity();
            instance.name = placement.id;
            parent.addChild(instance);
            instance.setPosition(...placement.position);
            if (placement.rotation_y) instance.setEulerAngles(0, placement.rotation_y, 0);
            installed.set(placement.id, instance);
        }
    } catch (error) {
        for (const instance of installed.values()) instance.destroy();
        throw error;
    }

    // Store authored positions. Redrawing one round or restoring a save must never accumulate shifts.
    function movable(instance: string, names: string[]) {
        return names.map(name => {
            const node = installed.get(instance)?.findByName(name);
            if (!node) throw new Error(`Missing ${name} in ${instance}`);
            return { node, origin: node.getLocalPosition().clone() };
        });
    }
    const bolts = Object.fromEntries(Object.entries(m.bolt_spans).map(([id, span]) => [id, {
        nominal: span.nominal_m, start: movable(id, span.start_nodes), end: movable(id, span.end_nodes),
    }]));
    const slots = Object.fromEntries(Object.entries(m.flume_slots).map(([id, slot]) => [id, {
        nominal: slot.nominal_m, gates: movable('flume-slots', slot.gate_nodes), slat: installed.get(slot.slat)!,
    }]));
    const stone = installed.get('mara-rack')!.findByName(m.rack.teaching_stone)! as Entity;
    installed.get('sorting-rail')!.findByName(m.rack.teaching_stone)!.enabled = false;
    return {
        get: (placement: string) => installed.get(placement),
        stowStone() {
            stone.enabled = true;
        },
        standStone(holder: Entity, x: number, y: number, z: number, height: number) {
            const stood = stone.clone();
            holder.addChild(stood);
            stood.setLocalPosition(x, y, z);
            stood.setLocalEulerAngles(0, 0, 0);
            stood.setLocalScale(1, height / .60, 1);
            stood.enabled = true;
            stone.enabled = false;
        },
        /** The rules give the distance between bolts in metres. Rafi measures centred spaces. */
        setBoltSpan(id: string, width: number) {
            const bolt = bolts[id];
            const half = (width - bolt.nominal) / 2;
            for (const { node, origin: p } of bolt.start) node.setLocalPosition(p.x - half, p.y, p.z);
            for (const { node, origin: p } of bolt.end) node.setLocalPosition(p.x + half, p.y, p.z);
        },
        /** Visit two can show the empty cutout and then seat a measured slat on its fixed left end. */
        setSlat(id: string, span: number, slatLength: number, fitted: boolean) {
            const slot = slots[id];
            for (const { node, origin: p } of slot.gates) node.setLocalPosition(p.x + span - slot.nominal, p.y, p.z);
            slot.slat.setLocalScale(slatLength / slot.nominal, 1, 1);
            slot.slat.enabled = fitted;
        },
    };
}
