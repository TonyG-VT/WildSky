/** Copy the round-one exports and describe their interaction points in PlayCanvas metres. */
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getBounds, NodeIO } from '@gltf-transform/core';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(homedir(), 'ai-runs/aetherwild-world/windmill/game/visit-parts-r1');
const output = path.resolve(here, '../../public/morning-assets/windmill-parts');
const poses = JSON.parse(await readFile(path.join(here, 'placements.json'), 'utf8'));
const io = new NodeIO();
const parts = {};
const props = [];
const nodes = new Map();
const round = n => Number(n.toFixed(6));
const fixtures = {
    'mara-rack': ['Mara’s rack', 'A level rail for comparing three braces, with a loose stone on its lower shelf.'],
    'stone-pier': ['Stone pier', 'A stepped masonry repair pier with two adjustable brace bolts.'],
    'spring-mound': ['Spring mound spots', 'Two brace bolts on the spring bank, with footholds beside each end.'],
    'flume-brace-seat': ['Under-flume brace seat', 'The lower trestle with two bolts for the first visit’s brace.'],
    'flume-slots': ['The flume’s slat slots', 'Three channel openings with separate heel seats, adjustable gates, a projecting bolt and a rolled lip.'],
};

function markerUse(name) {
    if (name.startsWith('rack_spare_')) return 'Foot of a spare at the stock rack.';
    if (name.startsWith('rack_compare_')) return 'Foot of a brace placed on the sorting rail.';
    if (name === 'rack_trick_stone') return 'Teaching stone, stored on its side before being stood under a brace.';
    if (name.includes('-bolt-left') || name.includes('-bolt-right')) return 'Brace measuring bolt and adjustable receiver.';
    if (/^slat_[abc]_seat$/.test(name)) return 'Fixed heel where the matching slat seats and block measurement begins.';
    if (/^slot-[abc]-gate$/.test(name)) return 'Movable toe stop setting the end of the measured opening.';
    if (name === 'flume_bolt_obstruction') return 'Optional bolt over the second slot.';
    if (name === 'flume_rolled_lip') return 'Optional overhanging lip at the third slot.';
    if (name.startsWith('grip_slat_')) return 'Rafi’s handhold at the middle of this carrying slat.';
    return null;
}

function sharedProp(id, root, entry) {
    const slat = id.startsWith('flume-slat-');
    const [name, what] = fixtures[id] ?? [
        'Flume slat ' + id.at(-1).toUpperCase(),
        'A removable timber slat with a fixed measuring end and a grip at its midpoint.',
    ];
    const markers = root.listNodes().flatMap(node => {
        const what = markerUse(node.getName());
        return what ? [{
            name: node.getName(), position_m: node.getWorldTranslation().map(round),
            local_translation_m: node.getTranslation().map(round), parent: node.getParentNode()?.getName(), what,
        }] : [];
    });
    const markerNames = markers.map(m => m.name);
    const optional = markerNames.filter(n => n === 'flume_bolt_obstruction' || n === 'flume_rolled_lip');
    const movable = markerNames.filter(n => n === 'rack_trick_stone' || n.includes('-bolt-') || n.endsWith('-gate'));
    let triangles = 0;
    for (const node of root.listNodes()) for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
        if (primitive.getMode() !== 4) throw new Error('Expected triangles in ' + id);
        const positions = primitive.getIndices() ?? primitive.getAttribute('POSITION');
        triangles += positions.getCount() / 3;
    }
    const floor = entry.bounds_m[0][1] === 0;
    return {
        id: id === 'flume-slots' ? 'flume-slat-slots' : id, name, what,
        scene: slat || id === 'flume-slots' ? 'windmill-visit-2' : 'windmill-visit-1',
        files: { web_glb: entry.file, web_bytes: entry.bytes, web_sha256: entry.sha256 },
        axes: 'glTF 2.0 metres: +Y up, fixture front +Z',
        pivot: { kind: floor ? 'floor' : 'as-built', at_base: floor, origin_m: [0, 0, 0],
            note: slat ? 'Left measuring end, on the underside. Length runs along +X.' :
                floor ? 'Ground center of the mounting base.' :
                'Mounting elevation in the world. The footing extends below this origin into the ground.' },
        size_m: entry.size_m, bbox_m: { min: entry.bounds_m[0], max: entry.bounds_m[1] },
        hand_holds: markers.filter(m => m.name.startsWith('grip_slat_')), markers, movable_nodes: movable,
        optional_nodes: optional, collision_nodes: [], triangles: { visible: triangles, collision: 0 },
        extras: { geometry_id: id, ...(slat ? { unit_block_m: .20, length_axis: '+X' } : {}) },
    };
}
await mkdir(output, { recursive: true });
for (const id of new Set(poses.map(p => p.asset))) {
    const file = id + '.glb';
    const binary = await readFile(path.join(source, file));
    const doc = await io.readBinary(binary);
    const root = doc.getRoot();
    nodes.set(id, new Set(root.listNodes().map(node => node.getName())));
    const bounds = getBounds(root.listScenes()[0]);
    const [width, height, depth] = bounds.max.map((n, i) => round(n - bounds.min[i]));
    parts[id] = {
        file, size_m: { width, height, depth }, bounds_m: [bounds.min.map(round), bounds.max.map(round)],
        pivot: id.startsWith('flume-slat-') ? 'Left end, underside; length along +X' : 'Local mounting base',
        bytes: binary.byteLength, sha256: createHash('sha256').update(binary).digest('hex'),
    };
    props.push(sharedProp(id, root, parts[id]));
    await copyFile(path.join(source, file), path.join(output, file), constants.COPYFILE_FICLONE);
}
const placements = poses.map(({ asset, instance, xyz: [x, y, z], yaw }) => ({
    id: instance ? 'sorting-rail' : asset, part: asset, position: [x, z, -y], ...(yaw ? { rotation_y: yaw } : {}),
}));
function requireNode(part, name) {
    if (!nodes.get(part).has(name)) throw new Error(`Missing ${name} in ${part}`);
    return name;
}
const bolt_spans = {};
for (const id of ['stone-pier', 'spring-mound', 'flume-brace-seat']) {
    const stem = id + '-bolt-';
    bolt_spans[id] = {
        nominal_m: 1, start_nodes: [requireNode(id, stem + 'left')], end_nodes: [requireNode(id, stem + 'right')],
    };
}
const flume_slots = {};
for (const [letter, nominal_m] of [['a', 1], ['b', 1.2], ['c', .8]]) {
    flume_slots[letter] = {
        nominal_m, gate_nodes: [requireNode('flume-slots', 'slot-' + letter + '-gate')], slat: 'flume-slat-' + letter,
        seat_node: requireNode('flume-slots', 'slat_' + letter + '_seat'),
    };
}
const sizing = JSON.parse(await readFile(path.join(source, '../../visit-parts-r1/earthwork-fit.json'), 'utf8'));
const toGame = ([x, y, z]) => [x, z, -y];
const approach = {};
for (const [id, part] of Object.entries(sizing.parts)) {
    approach[id] = part.seatedSpans.map(({ span, reachableApproach }) => ({
        width_m: span, left_foot_position: toGame(reachableApproach[0].xyz), right_foot_position: toGame(reachableApproach[1].xyz),
    }));
}
const manifest = { schema: 'aetherwild-props-manifest/1', job: 'windmill-parts', version: 1,
    conventions: { units: 'metres', up: '+Y (glTF)', front: '+Z (glTF)', pivot: 'Mounting origin of each fixture, or measuring end of a removable slat.',
        reference_character: { id: 'aw-rafi', height_m: 1.1 } },
    overrides: [{ id: 'flume-slat-slots', job: 'props-windmill-bea' }], props,
    units: 'metres', axes: 'glTF / PlayCanvas: +Y up, fixture front +Z',
    parts, placements, bolt_spans, flume_slots,
    reach: { frame: 'Part-local feet midpoint for reaching one bolt; left and right refer to the target bolt.',
        avatar: 'aw-rafi 1.10 m', shoulder_to_pinch_m: sizing.upperArmToPinch, approach },
    rack: { stock: [1, 2, 3].map(n => requireNode('mara-rack', 'rack_spare_' + n)),
        compare: [1, 2, 3].map(n => requireNode('mara-rack', 'rack_compare_' + n)),
        teaching_stone: requireNode('mara-rack', 'rack_trick_stone') },
    obstructions: { bolt: requireNode('flume-slots', 'flume_bolt_obstruction'),
        lip: requireNode('flume-slots', 'flume_rolled_lip') },
};
const encoded = JSON.stringify(manifest, null, 2) + '\n';
await Promise.all([source, output].map(directory => writeFile(path.join(directory, 'manifest.json'), encoded)));
